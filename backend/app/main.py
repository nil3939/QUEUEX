from __future__ import annotations

import csv
import io
import os
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .auth import AuthUser, get_current_user, get_registered_user, issue_guest_token
from .authorization import (
    assert_lab_session_manager,
    assert_simulation_control_access,
    assert_simulation_read_access,
    require_roles,
)
from .benchmark import run_ablation_study, run_benchmark_suite
from .disk import run_disk_lab
from .engine_manager import EngineManager
from .models import (
    AdminRoleChangeRequest,
    AdminStatusChangeRequest,
    BenchmarkRequest,
    CreateLabSessionRequest,
    CreateSimulationRequest,
    DiskLabRequest,
    EmergencyTestRequest,
    EmergencyWalkthroughRequest,
    FeedbackRequest,
    JoinLabSessionRequest,
    LaunchTemplateRequest,
    LeaderboardModerateRequest,
    LeaderboardPublishRequest,
    PlatformSettingsRequest,
    ProtectionDemoCheckRequest,
    ProtectionRevokeRequest,
    RecommendationRequest,
    SimConfig,
    StartRunRequest,
)
from .pager import run_page_replacement
from .pdf_report import generate_simulation_pdf_report
from .protection import ProtectionMatrix
from .rate_limits import SlidingWindowRateLimiter
from .recommender import run_recommendation
from .store import PlatformStore
from .templates import get_template_by_id, list_templates
from .websocket import ws_router

load_dotenv()

APP_VERSION = "3.0.0"


def _parse_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    return [o.strip() for o in raw.split(",") if o.strip() and o.strip() != "*"]


def create_app() -> FastAPI:
    app = FastAPI(
        title="QueueX V3 Simulation Engine API",
        version=APP_VERSION,
        description=(
            "Adaptive Packet Scheduling and Starvation Prevention Simulator — "
            "Multi-user FastAPI OS simulation backend with Supabase Auth & PostgreSQL persistence."
        ),
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_parse_cors_origins(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    store = PlatformStore()
    manager = EngineManager(store)
    protection = ProtectionMatrix()
    limiter = SlidingWindowRateLimiter()

    app.state.store = store
    app.state.manager = manager
    app.state.protection = protection
    app.state.limiter = limiter

    app.include_router(ws_router)

    def _resolve_engine_or_404(simulation_id: str):
        eng = manager.get_engine(simulation_id)
        if eng is None:
            raise HTTPException(status_code=404, detail="Simulation not found.")
        return eng

    def _resolve_engine_by_run_or_404(run_id: str):
        eng = manager.get_engine_by_run(run_id)
        if eng is None:
            raise HTTPException(status_code=404, detail="Simulation run not found.")
        return eng

    def _check_read(user: AuthUser, eng) -> None:
        sess_id = eng.shared_lab_session_id
        sess_members = store.get_session_member_ids(sess_id)
        sess_op = store.shared_lab_sessions.get(sess_id, {}).get("operator_id") if sess_id else None
        assert_simulation_read_access(user, eng.owner_id, sess_id, sess_members, sess_op)

    def _check_control(user: AuthUser, eng) -> None:
        sess_id = eng.shared_lab_session_id
        sess_op = store.shared_lab_sessions.get(sess_id, {}).get("operator_id") if sess_id else None
        assert_simulation_control_access(user, eng.owner_id, sess_id, sess_op)

    # ================================================================
    # PUBLIC / HEALTH / GUEST DEMO / FEEDBACK
    # ================================================================

    @app.get("/api/health")
    async def health_check() -> dict[str, Any]:
        db_health = await store.check_db_health()
        return {
            "status": "ok",
            "service": "queuex-simulation-engine",
            "version": APP_VERSION,
            "environment": os.getenv("APP_ENV", "development"),
            "database": db_health,
            "active_runs": manager.count_total_active_runs(),
            "active_simulations": len(manager.engines),
            "ws_connections": manager.total_ws_connections(),
        }

    @app.post("/api/demo/session")
    async def create_guest_demo_session(request: Request) -> dict[str, Any]:
        if not store.platform_settings.get("allow_guest_demo", True):
            raise HTTPException(status_code=403, detail="Guest demo is currently disabled.")
        client_ip = request.client.host if request.client else "unknown"
        limiter.check(f"guest-demo:{client_ip}", max_requests=15, window_seconds=300)

        token, guest_id, exp = issue_guest_token(ttl_seconds=3600)
        cfg = SimConfig(users=10, bandwidth_mbps=50, workers=2, workload_size=40, seed=42, policy="ASPS", mode="replay", speed="guided")
        engine = manager.create_simulation(owner_id=guest_id, title="QueueX Simulation Session", config=cfg)
        return {
            "token": token,
            "guest_id": guest_id,
            "expires_at": exp,
            "simulation_id": engine.simulation_id,
            "run_id": engine.run_id,
            "snapshot": engine.build_snapshot().model_dump(),
            "limits": {
                "max_workload_size": 50,
                "persistent_history": False,
                "note": "Isolated anonymous visitor session — saved in this browser session.",
            },
        }

    @app.post("/api/feedback", status_code=201)
    async def submit_feedback(body: FeedbackRequest, request: Request) -> dict[str, Any]:
        client_ip = request.client.host if request.client else "unknown"
        limiter.check(f"feedback:{client_ip}", max_requests=5, window_seconds=300)
        return await store.save_feedback(
            submitter_id=None,
            name=body.name,
            email=body.email,
            topic=body.topic,
            message=body.message,
        )

    @app.get("/api/me")
    async def get_me(user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        return {
            "user_id": user.user_id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "account_status": user.account_status,
            "is_guest": user.is_guest,
        }

    # ================================================================
    # SIMULATIONS & RUNS (ISOLATED PER-USER)
    # ================================================================

    @app.post("/api/simulations", status_code=201)
    async def create_simulation(
        body: CreateSimulationRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        limiter.check(f"create-sim:{user.user_id}", max_requests=20, window_seconds=60)
        cfg = body.config or SimConfig()
        if user.is_guest and cfg.workload_size > 40:
            cfg = cfg.model_copy(update={"workload_size": 40})

        if body.shared_lab_session_id:
            sess = store.shared_lab_sessions.get(body.shared_lab_session_id)
            if not sess:
                raise HTTPException(status_code=404, detail="Shared lab session not found.")
            assert_lab_session_manager(user, sess["operator_id"])

        engine = manager.create_simulation(
            owner_id=user.user_id,
            title=body.title or "Personal Simulation",
            config=cfg,
            shared_lab_session_id=body.shared_lab_session_id,
        )
        await store.save_simulation(
            simulation_id=engine.simulation_id,
            owner_id=user.user_id,
            title=body.title or "Personal Simulation",
            config=engine.config,
            status=engine.status,
            shared_lab_session_id=body.shared_lab_session_id,
            access_token=user.access_token,
            is_guest=user.is_guest,
        )
        return {
            "simulation_id": engine.simulation_id,
            "run_id": engine.run_id,
            "snapshot": engine.build_snapshot().model_dump(),
        }

    @app.get("/api/simulations")
    async def list_simulations(user: AuthUser = Depends(get_registered_user)) -> dict[str, Any]:
        sims = await store.list_simulations_for_user(user.user_id, user.role)
        return {"items": sims, "total": len(sims)}

    @app.get("/api/simulations/{simulation_id}")
    async def get_simulation(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        return {
            "simulation_id": eng.simulation_id,
            "run_id": eng.run_id,
            "snapshot": eng.build_snapshot().model_dump(),
            "results": [r.model_dump() for r in eng.get_results()],
            "autorun": (
                manager.get_autorun_status(simulation_id).model_dump()
                if manager.get_autorun_status(simulation_id)
                else None
            ),
        }

    @app.post("/api/simulations/{simulation_id}/config")
    async def update_simulation_config(
        simulation_id: str,
        body: SimConfig,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_control(user, eng)

        role_label = {"admin": "Admin", "operator": "Operator"}.get(user.role, "User")
        allowed, reason = protection.is_allowed(role_label, "Change config")
        if not allowed and user.role != "admin":
            eng.record_deny_event(role_label, "Change config", reason)
            raise HTTPException(status_code=403, detail=reason)

        cfg, layout, workload_changed = eng.update_config(body)
        manager.run_to_sim[eng.run_id] = eng.simulation_id
        snap = eng.build_snapshot()
        await manager.broadcast(eng.simulation_id, snap.model_dump())
        return {
            "config": cfg.model_dump(),
            "slot_layout": layout.model_dump(),
            "workload_regenerated": workload_changed,
            "snapshot": snap.model_dump(),
        }

    @app.post("/api/simulations/{simulation_id}/runs/start")
    async def start_simulation_run(
        simulation_id: str,
        body: StartRunRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_control(user, eng)
        limiter.check(f"start-run:{user.user_id}", max_requests=30, window_seconds=60)

        role_label = {"admin": "Admin", "operator": "Operator"}.get(user.role, "User")
        allowed, reason = protection.is_allowed(role_label, "Run simulation")
        if not allowed and user.role != "admin":
            eng.record_deny_event(role_label, "Run simulation", reason)
            raise HTTPException(status_code=403, detail=reason)

        try:
            snap = await manager.start_run(
                eng,
                policy=body.policy,
                mode=body.mode,
                speed=body.speed,
                preset=body.preset,
                access_token=user.access_token,
                is_guest=user.is_guest,
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc))

        return {"run_id": eng.run_id, "snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/pause")
    async def pause_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        if eng.status != "running":
            raise HTTPException(status_code=409, detail="Cannot pause a run that is not running.")
        snap = await manager.pause_run(eng)
        return {"snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/resume")
    async def resume_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        try:
            snap = await manager.resume_run(eng, access_token=user.access_token, is_guest=user.is_guest)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        return {"snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/reset")
    async def reset_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        snap = await manager.reset_run(eng)
        return {"run_id": eng.run_id, "snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/cancel")
    async def cancel_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        snap = await manager.cancel_run(eng)
        return {"snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/step")
    async def step_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        snap = await manager.step_single_tick(eng, access_token=user.access_token, is_guest=user.is_guest)
        return {"run_id": eng.run_id, "snapshot": snap.model_dump()}

    @app.post("/api/runs/{run_id}/add-result")
    async def add_run_result(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_control(user, eng)
        try:
            row = eng.add_current_result()
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        await store.save_result(
            owner_id=eng.owner_id,
            result=row,
            access_token=user.access_token,
            is_guest=user.is_guest,
        )
        # Also record completed backend-verified run into private Benchmark Leaderboard (deduplicated)
        snap = eng.build_snapshot()
        arrived = max(1, snap.metrics.total_arrived)
        completed = snap.metrics.completed
        await store.submit_leaderboard_entry(
            owner_id=eng.owner_id,
            simulation_id=eng.simulation_id,
            run_id=eng.run_id,
            policy=eng.config.policy,
            workload_type=eng.config.preset or "custom",
            packet_count=eng.config.workload_size,
            worker_count=eng.config.workers,
            buffer_capacity=eng.slot_layout.total_slots,
            seed=eng.config.seed,
            metrics={
                "avg_wait": snap.metrics.avg_wait,
                "avg_turnaround": snap.metrics.avg_turnaround,
                "throughput": completed / max(1, snap.tick),
                "drop_rate": (snap.metrics.dropped / arrived) * 100.0,
                "deadline_miss_rate": (snap.metrics.deadline_miss / max(1, completed)) * 100.0,
                "jains_fairness": snap.asps_v3_telemetry.get("jains_fairness_index", 1.0),
                "worker_utilization": min(100.0, (eng._busy_worker_ticks / max(1, snap.tick * eng.config.workers)) * 100.0),
                "combined_score": snap.metrics.combined_score,
            },
            access_token=user.access_token,
            is_guest=user.is_guest,
        )
        return {
            "result": row.model_dump(),
            "results": [r.model_dump() for r in eng.get_results()],
            "snapshot": snap.model_dump(),
        }

    @app.post("/api/simulations/{simulation_id}/autorun")
    async def launch_autorun(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_control(user, eng)
        limiter.check(f"autorun:{user.user_id}", max_requests=5, window_seconds=120)
        try:
            prog = await manager.start_autorun(eng, access_token=user.access_token, is_guest=user.is_guest)
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        return prog.model_dump()

    @app.get("/api/simulations/{simulation_id}/autorun")
    async def get_autorun(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        prog = manager.get_autorun_status(simulation_id)
        if prog is None:
            return {"status": "idle", "results": [r.model_dump() for r in eng.get_results()]}
        return prog.model_dump()

    @app.get("/api/runs/{run_id}")
    async def get_run(run_id: str, user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_read(user, eng)
        return {"snapshot": eng.build_snapshot().model_dump()}

    @app.get("/api/runs/{run_id}/events")
    async def get_run_events(
        run_id: str,
        after_seq: int = Query(default=0, ge=0),
        limit: int = Query(default=200, ge=1, le=1000),
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_by_run_or_404(run_id)
        _check_read(user, eng)
        events = eng.get_events_after(last_seq=after_seq, limit=limit)
        return {"run_id": eng.run_id, "events": [e.model_dump() for e in events]}

    @app.get("/api/simulations/{simulation_id}/results")
    async def get_simulation_results(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        return {"items": [r.model_dump() for r in eng.get_results()]}

    @app.get("/api/simulations/{simulation_id}/audit")
    async def get_simulation_audit(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        return {"items": [e.model_dump() for e in eng.get_all_events()]}

    @app.get("/api/simulations/{simulation_id}/export.csv")
    async def export_simulation_csv(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> StreamingResponse:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["seq", "tick", "kind", "packet_id", "worker_id", "message", "created_at"])
        for ev in eng.get_all_events():
            writer.writerow([ev.seq, ev.tick, ev.kind, ev.packet_id or "", ev.worker_id or "", ev.message, ev.created_at])

        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="queuex-{simulation_id[:8]}-audit.csv"'},
        )

    # ================================================================
    # SIX ADVANCED FEATURES: INSPECTOR, TRACES, PDF, RECOMMENDER, TEMPLATES, LEADERBOARD
    # ================================================================

    @app.get("/api/simulations/{simulation_id}/decisions")
    async def get_simulation_decisions(
        simulation_id: str,
        packet_id: Optional[str] = Query(default=None),
        limit: int = Query(default=150, ge=1, le=500),
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        return {
            "simulation_id": simulation_id,
            "policy": eng.config.policy,
            "items": eng.get_decisions(packet_id=packet_id, limit=limit),
        }

    @app.get("/api/simulations/{simulation_id}/traces")
    async def get_simulation_traces(
        simulation_id: str,
        search: str = Query(default=""),
        priority: Optional[int] = Query(default=None, ge=1, le=5),
        status_filter: Optional[str] = Query(default=None, alias="status"),
        worker_id: Optional[str] = Query(default=None),
        emergency_only: bool = Query(default=False),
        dropped_only: bool = Query(default=False),
        missed_only: bool = Query(default=False),
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        traces = eng.get_packet_traces(
            search=search,
            priority=priority,
            status_filter=status_filter,
            worker_id=worker_id,
            emergency_only=emergency_only,
            dropped_only=dropped_only,
            missed_only=missed_only,
        )
        return {"simulation_id": simulation_id, "total": len(traces), "items": traces}

    @app.get("/api/simulations/{simulation_id}/report.pdf")
    async def download_simulation_pdf(
        simulation_id: str,
        user: AuthUser = Depends(get_current_user),
    ) -> StreamingResponse:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        sim_title = store.simulations.get(simulation_id, {}).get("title", "QueueX Scheduling Experiment")
        pdf_bytes, report_id = generate_simulation_pdf_report(eng, title=sim_title)
        return StreamingResponse(
            iter([pdf_bytes]),
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="queuex-report-{report_id}.pdf"',
                "X-QueueX-Report-Id": report_id,
            },
        )

    @app.post("/api/recommendations/run")
    async def run_algorithm_recommendation(
        body: RecommendationRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        limiter.check(f"recommend:{user.user_id}", max_requests=12, window_seconds=120)
        source_wl = None
        cfg = body.config
        if body.simulation_id:
            eng = _resolve_engine_or_404(body.simulation_id)
            _check_read(user, eng)
            cfg = eng.config
            source_wl = eng.source_workload
        if cfg is None:
            cfg = SimConfig()
        return run_recommendation(
            config=cfg,
            objective=body.objective,
            source_workload=source_wl,
            include_asps_v3=body.include_asps_v3,
        )

    @app.get("/api/templates")
    async def get_experiment_templates() -> dict[str, Any]:
        items = list_templates()
        return {"total": len(items), "items": items}

    @app.post("/api/templates/{template_id}/launch", status_code=201)
    async def launch_experiment_template(
        template_id: str,
        body: LaunchTemplateRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        tpl = get_template_by_id(template_id)
        if tpl is None:
            raise HTTPException(status_code=404, detail="Experiment template not found.")

        if body.shared_lab_session_id:
            sess = store.shared_lab_sessions.get(body.shared_lab_session_id)
            if not sess:
                raise HTTPException(status_code=404, detail="Shared lab session not found.")
            assert_lab_session_manager(user, sess["operator_id"])

        cfg = SimConfig(**tpl["config"])

        title = body.custom_title or f"Exp {tpl['code']}: {tpl['name']}"
        eng = manager.create_simulation(
            owner_id=user.user_id,
            title=title,
            config=cfg,
            shared_lab_session_id=body.shared_lab_session_id,
        )
        await store.save_simulation(
            simulation_id=eng.simulation_id,
            owner_id=user.user_id,
            title=title,
            config=eng.config,
            status=eng.status,
            shared_lab_session_id=body.shared_lab_session_id,
            access_token=user.access_token,
            is_guest=user.is_guest,
        )
        return {
            "template": tpl,
            "simulation_id": eng.simulation_id,
            "run_id": eng.run_id,
            "snapshot": eng.build_snapshot().model_dump(),
        }

    @app.get("/api/leaderboard")
    async def get_leaderboard(
        scope: str = Query(default="mine", pattern="^(mine|public|all)$"),
        policy: Optional[str] = Query(default=None),
        workload_type: Optional[str] = Query(default=None),
        packet_count: Optional[int] = Query(default=None),
        worker_count: Optional[int] = Query(default=None),
        buffer_capacity: Optional[int] = Query(default=None),
        benchmark_version: Optional[str] = Query(default=None),
        sort_by: str = Query(
            default="combined_score",
            pattern="^(combined_score|avg_wait|avg_turnaround|throughput|drop_rate|deadline_miss_rate|jains_fairness|worker_utilization)$",
        ),
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        items = store.list_leaderboard(
            caller_id=user.user_id,
            caller_role=user.role,
            scope=scope,
            policy=policy,
            workload_type=workload_type,
            packet_count=packet_count,
            worker_count=worker_count,
            buffer_capacity=buffer_capacity,
            benchmark_version=benchmark_version,
            sort_by=sort_by,
        )
        return {"scope": scope, "sample_size": len(items), "items": items}

    @app.post("/api/leaderboard/{entry_id}/visibility")
    async def toggle_leaderboard_visibility(
        entry_id: str,
        body: LeaderboardPublishRequest,
        user: AuthUser = Depends(get_registered_user),
    ) -> dict[str, Any]:
        try:
            updated = await store.set_leaderboard_visibility(
                entry_id=entry_id,
                owner_id=user.user_id,
                is_public=body.is_public,
                is_admin=(user.role == "admin"),
            )
        except KeyError:
            raise HTTPException(status_code=404, detail="Leaderboard entry not found.")
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        return {"entry": updated}

    @app.post("/api/admin/leaderboard/{entry_id}/moderate")
    async def admin_moderate_leaderboard(
        entry_id: str,
        body: LeaderboardModerateRequest,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        try:
            updated = await store.moderate_leaderboard_entry(
                entry_id=entry_id,
                actor_id=user.user_id,
                hidden=body.moderated_hidden,
                reason=body.reason,
            )
        except KeyError:
            raise HTTPException(status_code=404, detail="Leaderboard entry not found.")
        return {"entry": updated}

    # ================================================================
    # EMERGENCY OVERRIDE, PAGER, DISK LAB, PROTECTION MATRIX
    # ================================================================

    @app.post("/api/simulations/{simulation_id}/emergency/test")
    async def emergency_manual_test(
        simulation_id: str,
        body: EmergencyTestRequest,
        user: AuthUser = Depends(get_registered_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        if user.role != "admin":
            eng.record_deny_event(user.role, "Trigger emergency manually", "Admin-only manual emergency override")
            await store.record_audit(
                actor_id=user.user_id,
                action="EMERGENCY_OVERRIDE_DENIED",
                target_type="simulation",
                target_id=simulation_id,
                reason="Non-Admin attempted manual emergency override",
            )
            raise HTTPException(status_code=403, detail="Manual emergency override is Admin-only.")

        ok = eng.trigger_manual_emergency(body.token, actor_label=user.full_name)
        if not ok:
            await store.record_audit(
                actor_id=user.user_id,
                action="EMERGENCY_OVERRIDE_BAD_TOKEN",
                target_type="simulation",
                target_id=simulation_id,
                reason="Invalid manual emergency token submitted",
            )
            raise HTTPException(status_code=403, detail="Invalid emergency override token.")

        await store.record_audit(
            actor_id=user.user_id,
            action="EMERGENCY_OVERRIDE_ACTIVATED",
            target_type="simulation",
            target_id=simulation_id,
            reason="Admin activated manual emergency lane",
        )
        snap = eng.build_snapshot()
        await manager.broadcast(eng.simulation_id, snap.model_dump())
        return {"activated": True, "snapshot": snap.model_dump()}

    @app.post("/api/simulations/{simulation_id}/emergency/revoke")
    async def emergency_revoke_early(
        simulation_id: str,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        revoked = eng.revoke_emergency_early(actor_label=user.full_name)
        snap = eng.build_snapshot()
        await manager.broadcast(eng.simulation_id, snap.model_dump())
        return {"revoked": revoked, "snapshot": snap.model_dump()}

    @app.post("/api/simulations/{simulation_id}/emergency/walkthrough")
    async def emergency_walkthrough(
        simulation_id: str,
        body: EmergencyWalkthroughRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_control(user, eng)
        limiter.check(f"emg-walk:{user.user_id}", max_requests=20, window_seconds=120)
        result = eng.run_emergency_walkthrough(
            scenario=body.scenario,
            bandwidth_mbps=body.bandwidth_mbps,
        )
        manager.run_to_sim[eng.run_id] = eng.simulation_id
        await manager.broadcast(eng.simulation_id, eng.build_snapshot().model_dump())
        return result

    @app.post("/api/protection/demo-check")
    async def protection_demo_check(
        body: ProtectionDemoCheckRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        allowed, reason = protection.is_allowed(body.demo_role, body.action)
        return {
            "demo_role": body.demo_role,
            "action": body.action,
            "allowed": allowed,
            "reason": reason,
            "note": "Educational OS Protection Matrix simulation only — not production authentication.",
        }

    @app.get("/api/simulations/{simulation_id}/pager")
    async def get_pager(
        simulation_id: str,
        frames: int = Query(default=3, ge=1, le=16),
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        eng = _resolve_engine_or_404(simulation_id)
        _check_read(user, eng)
        trace = eng.get_admitted_trace()
        if not trace:
            return {
                "frames": frames,
                "trace_length": 0,
                "trace": [],
                "algorithms": {},
                "note": "Start a simulation first so admitted packets generate a page trace.",
            }
        return run_page_replacement(trace, frames=frames)

    @app.post("/api/lab/disk")
    async def run_disk_scheduling(
        body: DiskLabRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        limiter.check(f"disk-lab:{user.user_id}", max_requests=40, window_seconds=60)
        return run_disk_lab(body.queue, body.head, body.direction)

    @app.post("/api/benchmarks/run")
    async def run_asps_benchmark(
        body: BenchmarkRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        limiter.check(f"bench:{user.user_id}", max_requests=10, window_seconds=120)
        seeds = body.seeds[:10] if user.is_guest else body.seeds
        return run_benchmark_suite(
            workload=body.workload,
            seeds=seeds,
            workload_size=body.workload_size,
            bandwidth_mbps=body.bandwidth_mbps,
            workers=body.workers,
        )

    @app.post("/api/benchmarks/ablation")
    async def run_asps_ablation(
        body: BenchmarkRequest,
        user: AuthUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        limiter.check(f"ablation:{user.user_id}", max_requests=10, window_seconds=120)
        seeds = body.seeds[:10] if user.is_guest else body.seeds
        return run_ablation_study(
            workload=body.workload,
            seeds=seeds,
            workload_size=body.workload_size,
            bandwidth_mbps=body.bandwidth_mbps,
            workers=body.workers,
        )

    @app.get("/api/protection")
    async def get_protection_matrix(user: AuthUser = Depends(get_current_user)) -> dict[str, Any]:
        return {**protection.get_matrix(), "caller_role": user.role}

    @app.post("/api/protection/revoke")
    async def update_protection_matrix(
        body: ProtectionRevokeRequest,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        try:
            updated = protection.set_permission(body.role, body.action, body.allowed)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        await store.record_audit(
            actor_id=user.user_id,
            action="PROTECTION_MATRIX_UPDATE",
            target_type="protection_matrix",
            target_id=f"{body.role}:{body.action}",
            reason=f"Set allowed={body.allowed}",
        )
        return updated

    # ================================================================
    # OPERATOR SHARED LAB SESSIONS
    # ================================================================

    @app.post("/api/lab-sessions", status_code=201)
    async def create_lab_session(
        body: CreateLabSessionRequest,
        user: AuthUser = Depends(require_roles("operator", "admin")),
    ) -> dict[str, Any]:
        session, raw_code = await store.create_lab_session(
            operator_id=user.user_id,
            title=body.title,
            description=body.description,
            allowed_policies=body.allowed_policies,
            expires_hours=body.expires_hours,
            allow_guest_observers=body.allow_guest_observers,
        )
        # Create an attached simulation for this shared lab session
        eng = manager.create_simulation(
            owner_id=user.user_id,
            title=body.title,
            shared_lab_session_id=session["id"],
        )
        await store.save_simulation(
            simulation_id=eng.simulation_id,
            owner_id=user.user_id,
            title=body.title,
            config=eng.config,
            status=eng.status,
            shared_lab_session_id=session["id"],
            access_token=user.access_token,
        )
        return {
            "session": session,
            "join_code": raw_code,
            "simulation_id": eng.simulation_id,
            "notice": "Save or share this join code securely; only its hash is stored.",
        }

    @app.get("/api/lab-sessions")
    async def list_lab_sessions(user: AuthUser = Depends(get_registered_user)) -> dict[str, Any]:
        items = []
        for sid, sess in store.shared_lab_sessions.items():
            members = store.get_session_member_ids(sid)
            if user.role == "admin" or sess["operator_id"] == user.user_id or user.user_id in members:
                items.append(store._sanitize_lab_session(sess))
        return {"items": items, "total": len(items)}

    @app.post("/api/lab-sessions/join")
    async def join_lab_session(
        body: JoinLabSessionRequest,
        user: AuthUser = Depends(get_registered_user),
    ) -> dict[str, Any]:
        limiter.check(f"lab-join:{user.user_id}", max_requests=8, window_seconds=300)
        session = await store.join_lab_session(user.user_id, body.join_code)
        if session is None:
            raise HTTPException(status_code=404, detail="Invalid, expired, or revoked lab join code.")
        return {"session": session}

    @app.post("/api/lab-sessions/{session_id}/rotate-code")
    async def rotate_lab_code(
        session_id: str,
        user: AuthUser = Depends(require_roles("operator", "admin")),
    ) -> dict[str, Any]:
        sess = store.shared_lab_sessions.get(session_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Shared lab session not found.")
        assert_lab_session_manager(user, sess["operator_id"])
        raw_code = await store.rotate_lab_code(session_id, actor_id=user.user_id)
        return {"session_id": session_id, "join_code": raw_code}

    @app.post("/api/lab-sessions/{session_id}/revoke-code")
    async def revoke_lab_code(
        session_id: str,
        user: AuthUser = Depends(require_roles("operator", "admin")),
    ) -> dict[str, Any]:
        sess = store.shared_lab_sessions.get(session_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Shared lab session not found.")
        assert_lab_session_manager(user, sess["operator_id"])
        await store.revoke_lab_code(session_id, actor_id=user.user_id)
        return {"session_id": session_id, "code_revoked": True}

    @app.post("/api/lab-sessions/{session_id}/end")
    async def end_lab_session(
        session_id: str,
        user: AuthUser = Depends(require_roles("operator", "admin")),
    ) -> dict[str, Any]:
        sess = store.shared_lab_sessions.get(session_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Shared lab session not found.")
        assert_lab_session_manager(user, sess["operator_id"])
        ended = await store.end_lab_session(session_id, actor_id=user.user_id)
        return {"session": ended}

    @app.get("/api/lab-sessions/{session_id}/members")
    async def get_lab_members(
        session_id: str,
        user: AuthUser = Depends(require_roles("operator", "admin")),
    ) -> dict[str, Any]:
        sess = store.shared_lab_sessions.get(session_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Shared lab session not found.")
        assert_lab_session_manager(user, sess["operator_id"])
        members = [
            {
                "user_id": m["user_id"],
                "full_name": store.profiles.get(m["user_id"], {}).get("full_name", "Participant"),
                "membership_role": m["membership_role"],
                "joined_at": m["joined_at"],
            }
            for m in store.shared_lab_members.get(session_id, [])
            if m.get("removed_at") is None
        ]
        return {"session_id": session_id, "members": members}

    # ================================================================
    # ADMIN ENDPOINTS (SERVER-VERIFIED ADMIN ONLY + AUDITED)
    # ================================================================

    @app.get("/api/admin/overview")
    async def admin_overview(user: AuthUser = Depends(require_roles("admin"))) -> dict[str, Any]:
        all_users = (await store.list_users(page=1, page_size=1000))["items"]
        roles_count = {"user": 0, "operator": 0, "admin": 0}
        active_accounts = 0
        suspended_accounts = 0
        for u in all_users:
            r = u.get("role", "user")
            if r in roles_count:
                roles_count[r] += 1
            if u.get("account_status") == "suspended":
                suspended_accounts += 1
            else:
                active_accounts += 1

        active_labs = sum(1 for s in store.shared_lab_sessions.values() if s["status"] == "active")
        return {
            "total_accounts": len(all_users),
            "roles": roles_count,
            "active_accounts": active_accounts,
            "suspended_accounts": suspended_accounts,
            "total_simulations": len(store.simulations),
            "active_runs": manager.count_total_active_runs(),
            "active_lab_sessions": active_labs,
            "recent_audit_logs": store.audit_logs[:10],
            "db_health": await store.check_db_health(),
            "ws_connections": manager.total_ws_connections(),
        }

    @app.get("/api/admin/users")
    async def admin_list_users(
        search: str = Query(default=""),
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=20, ge=1, le=100),
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        return await store.list_users(search=search, page=page, page_size=page_size)

    @app.post("/api/admin/users/{target_user_id}/role")
    async def admin_change_role(
        target_user_id: str,
        body: AdminRoleChangeRequest,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        try:
            updated = await store.update_user_role(
                actor_id=user.user_id,
                target_user_id=target_user_id,
                new_role=body.role,
                reason=body.reason,
            )
        except KeyError:
            raise HTTPException(status_code=404, detail="User not found.")
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        return {"user": updated}

    @app.post("/api/admin/users/{target_user_id}/status")
    async def admin_change_status(
        target_user_id: str,
        body: AdminStatusChangeRequest,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        try:
            updated = await store.update_user_status(
                actor_id=user.user_id,
                target_user_id=target_user_id,
                new_status=body.account_status,
                reason=body.reason,
            )
        except KeyError:
            raise HTTPException(status_code=404, detail="User not found.")
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        return {"user": updated}

    @app.get("/api/admin/audit-logs")
    async def admin_audit_logs(
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=25, ge=1, le=100),
        action: str = Query(default=""),
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        logs = store.audit_logs
        if action:
            logs = [l for l in logs if action.lower() in l["action"].lower()]
        start = (page - 1) * page_size
        return {"items": logs[start : start + page_size], "total": len(logs), "page": page, "page_size": page_size}

    @app.get("/api/admin/system-health")
    async def admin_system_health(user: AuthUser = Depends(require_roles("admin"))) -> dict[str, Any]:
        return {
            "api_status": "healthy",
            "version": APP_VERSION,
            "database": await store.check_db_health(),
            "ws_connections": manager.total_ws_connections(),
            "active_runs": manager.count_total_active_runs(),
            "total_engines": len(manager.engines),
            "platform_settings": store.platform_settings,
        }

    @app.post("/api/admin/settings")
    async def admin_update_settings(
        body: PlatformSettingsRequest,
        user: AuthUser = Depends(require_roles("admin")),
    ) -> dict[str, Any]:
        store.platform_settings = body.model_dump()
        await store.record_audit(
            actor_id=user.user_id,
            action="PLATFORM_SETTINGS_UPDATE",
            target_type="platform_settings",
            target_id="global",
            reason="Updated platform configuration",
            metadata=store.platform_settings,
        )
        return {"settings": store.platform_settings}

    return app


app = create_app()
