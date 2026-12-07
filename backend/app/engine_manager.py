from __future__ import annotations

import asyncio
import uuid
from typing import Any, Optional

from fastapi import WebSocket

from .engine import SimulationEngine
from .models import (
    POLICIES_ORDER,
    AutoRunProgress,
    PolicyType,
    PresetType,
    RunMode,
    RunResultSummary,
    SimConfig,
    SimulationSnapshot,
    SpeedType,
)
from .store import PlatformStore

SPEED_DELAYS: dict[SpeedType, float] = {
    "guided": 1.2,
    "normal": 0.8,
    "fast": 0.4,
    "instant": 0.0,
    "1x": 0.8,
    "2x": 0.4,
    "4x": 0.2,
}


class EngineManager:
    """Multi-user isolated simulation manager.
    Each simulation/run owns an isolated SimulationEngine, lock/semaphore set,
    tick task, Auto Run task, and WebSocket subscriber set.
    Single-instance topology: active tick loops live in this FastAPI process while
    snapshots/events/results persist via PlatformStore."""

    def __init__(self, store: PlatformStore) -> None:
        self.store = store
        self.engines: dict[str, SimulationEngine] = {}
        self.run_to_sim: dict[str, str] = {}
        self._tick_tasks: dict[str, asyncio.Task] = {}
        self._autorun_tasks: dict[str, asyncio.Task] = {}
        self._autorun_state: dict[str, AutoRunProgress] = {}
        self._ws_subscribers: dict[str, set[WebSocket]] = {}

    def create_simulation(
        self,
        owner_id: str,
        title: str = "Personal Simulation",
        config: Optional[SimConfig] = None,
        shared_lab_session_id: Optional[str] = None,
    ) -> SimulationEngine:
        sim_id = str(uuid.uuid4())
        engine = SimulationEngine(
            simulation_id=sim_id,
            owner_id=owner_id,
            config=config,
            shared_lab_session_id=shared_lab_session_id,
        )
        self.engines[sim_id] = engine
        self.run_to_sim[engine.run_id] = sim_id
        return engine

    def get_engine(self, simulation_id: str) -> Optional[SimulationEngine]:
        return self.engines.get(simulation_id)

    def get_engine_by_run(self, run_id: str) -> Optional[SimulationEngine]:
        sim_id = self.run_to_sim.get(run_id)
        if not sim_id:
            return None
        return self.engines.get(sim_id)

    def count_active_runs_for_user(self, owner_id: str) -> int:
        return sum(
            1
            for eng in self.engines.values()
            if eng.owner_id == owner_id and eng.status == "running"
        )

    def count_total_active_runs(self) -> int:
        return sum(1 for eng in self.engines.values() if eng.status == "running")

    def register_ws(self, simulation_id: str, ws: WebSocket) -> None:
        self._ws_subscribers.setdefault(simulation_id, set()).add(ws)

    def unregister_ws(self, simulation_id: str, ws: WebSocket) -> None:
        subs = self._ws_subscribers.get(simulation_id)
        if subs:
            subs.discard(ws)

    def total_ws_connections(self) -> int:
        return sum(len(s) for s in self._ws_subscribers.values())

    async def broadcast(self, simulation_id: str, payload: dict[str, Any]) -> None:
        subs = list(self._ws_subscribers.get(simulation_id, set()))
        dead: list[WebSocket] = []
        for ws in subs:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.unregister_ws(simulation_id, ws)

    def _cancel_tick_task(self, simulation_id: str) -> None:
        task = self._tick_tasks.pop(simulation_id, None)
        if task and not task.done():
            task.cancel()

    async def start_run(
        self,
        engine: SimulationEngine,
        policy: Optional[PolicyType] = None,
        mode: Optional[RunMode] = None,
        speed: Optional[SpeedType] = None,
        preset: Optional[PresetType] = None,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> SimulationSnapshot:
        max_runs = int(self.store.platform_settings.get("max_active_runs_per_user", 3))
        if engine.status != "running" and self.count_active_runs_for_user(engine.owner_id) >= max_runs:
            raise RuntimeError(f"Maximum concurrent active runs ({max_runs}) reached for this account.")

        self._cancel_tick_task(engine.simulation_id)
        if preset is not None:
            engine.apply_preset(preset)
        if speed is not None:
            engine.config = engine.config.model_copy(update={"speed": speed})

        engine.start(policy=policy, mode=mode)
        self.run_to_sim[engine.run_id] = engine.simulation_id

        snap = engine.build_snapshot()
        await self.store.save_simulation(
            simulation_id=engine.simulation_id,
            owner_id=engine.owner_id,
            title=self.store.simulations.get(engine.simulation_id, {}).get("title", "Personal Simulation"),
            config=engine.config,
            status=engine.status,
            shared_lab_session_id=engine.shared_lab_session_id,
            access_token=access_token,
            is_guest=is_guest,
        )
        await self.broadcast(engine.simulation_id, snap.model_dump())

        task = asyncio.create_task(
            self._run_loop(engine, access_token=access_token, is_guest=is_guest)
        )
        self._tick_tasks[engine.simulation_id] = task
        return snap

    async def _run_loop(
        self,
        engine: SimulationEngine,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> None:
        try:
            max_live_ticks = 200 if is_guest else 10000
            while engine.status == "running":
                snap = engine.step_tick()
                await self.store.save_events(
                    run_id=engine.run_id,
                    simulation_id=engine.simulation_id,
                    events=snap.events,
                    access_token=access_token,
                    is_guest=is_guest,
                )
                await self.broadcast(engine.simulation_id, snap.model_dump())

                if engine.config.mode == "live" and engine.tick >= max_live_ticks:
                    engine.pause()
                    break

                delay = SPEED_DELAYS.get(engine.config.speed, 1.2)
                if delay > 0:
                    await asyncio.sleep(delay)
                else:
                    await asyncio.sleep(0)

            # Persist final status
            await self.store.save_simulation(
                simulation_id=engine.simulation_id,
                owner_id=engine.owner_id,
                title=self.store.simulations.get(engine.simulation_id, {}).get("title", "Personal Simulation"),
                config=engine.config,
                status=engine.status,
                shared_lab_session_id=engine.shared_lab_session_id,
                access_token=access_token,
                is_guest=is_guest,
            )
        except asyncio.CancelledError:
            pass
        except Exception:
            engine.status = "failed"
            await self.broadcast(engine.simulation_id, engine.build_snapshot().model_dump())

    async def pause_run(self, engine: SimulationEngine) -> SimulationSnapshot:
        engine.pause()
        self._cancel_tick_task(engine.simulation_id)
        snap = engine.build_snapshot()
        await self.broadcast(engine.simulation_id, snap.model_dump())
        return snap

    async def resume_run(
        self,
        engine: SimulationEngine,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> SimulationSnapshot:
        if engine.status != "paused":
            raise ValueError("Only a paused run can be resumed.")
        engine.resume()
        snap = engine.build_snapshot()
        await self.broadcast(engine.simulation_id, snap.model_dump())
        task = asyncio.create_task(
            self._run_loop(engine, access_token=access_token, is_guest=is_guest)
        )
        self._tick_tasks[engine.simulation_id] = task
        return snap

    async def reset_run(self, engine: SimulationEngine) -> SimulationSnapshot:
        self._cancel_tick_task(engine.simulation_id)
        engine.reset()
        self.run_to_sim[engine.run_id] = engine.simulation_id
        snap = engine.build_snapshot()
        await self.broadcast(engine.simulation_id, snap.model_dump())
        return snap

    async def cancel_run(self, engine: SimulationEngine) -> SimulationSnapshot:
        self._cancel_tick_task(engine.simulation_id)
        engine.cancel()
        snap = engine.build_snapshot()
        await self.broadcast(engine.simulation_id, snap.model_dump())
        return snap

    async def step_single_tick(
        self,
        engine: SimulationEngine,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> SimulationSnapshot:
        """Advance exactly 1 tick and pause so the user can inspect the step before continuing."""
        self._cancel_tick_task(engine.simulation_id)
        if engine.status == "completed":
            return engine.build_snapshot()
        snap = engine.step_tick(emit_snapshot=True)
        if engine.status == "running":
            engine.pause()
            snap = engine.build_snapshot(tick_events=snap.events if snap else None)
        await self.store.save_events(
            run_id=engine.run_id,
            simulation_id=engine.simulation_id,
            events=snap.events,
            access_token=access_token,
            is_guest=is_guest,
        )
        await self.broadcast(engine.simulation_id, snap.model_dump())
        return snap

    async def start_autorun(
        self,
        engine: SimulationEngine,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> AutoRunProgress:
        """Launch 5 policies × 50 repetitions in exact order FCFS, SJF, RR, PRIORITY, ASPS
        as a non-blocking background task using the exact same source workload."""
        existing = self._autorun_tasks.get(engine.simulation_id)
        if existing and not existing.done():
            raise RuntimeError("An Auto Run is already in progress for this simulation.")

        self._cancel_tick_task(engine.simulation_id)
        task_id = str(uuid.uuid4())
        progress = AutoRunProgress(
            task_id=task_id,
            simulation_id=engine.simulation_id,
            status="running",
            current_policy=POLICIES_ORDER[0],
            current_policy_index=0,
            total_policies=5,
            current_rep=0,
            total_reps=50,
            percent=0.0,
        )
        self._autorun_state[engine.simulation_id] = progress

        task = asyncio.create_task(
            self._autorun_worker(engine, progress, access_token=access_token, is_guest=is_guest)
        )
        self._autorun_tasks[engine.simulation_id] = task
        return progress

    async def _autorun_worker(
        self,
        engine: SimulationEngine,
        progress: AutoRunProgress,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> None:
        source_copy = engine.source_workload
        reps = 50
        final_rows: list[RunResultSummary] = []

        try:
            for p_idx, pol in enumerate(POLICIES_ORDER):
                progress.current_policy = pol
                progress.current_policy_index = p_idx

                sum_completed = 0
                sum_wait = 0.0
                sum_miss = 0
                sum_dropped = 0
                sum_score = 0.0

                for rep in range(1, reps + 1):
                    # Isolated ephemeral engine with exact deep-copied source workload
                    sub_cfg = engine.config.model_copy(
                        update={"policy": pol, "mode": "replay", "speed": "instant"}
                    )
                    sub_eng = SimulationEngine(
                        simulation_id=engine.simulation_id,
                        owner_id=engine.owner_id,
                        config=sub_cfg,
                    )
                    sub_eng._source_workload = [p.model_copy(deep=True) for p in source_copy]
                    sub_eng.reset()
                    snap = sub_eng.run_to_completion_instant()

                    sum_completed += snap.metrics.completed
                    sum_wait += snap.metrics.avg_wait
                    sum_miss += snap.metrics.deadline_miss
                    sum_dropped += snap.metrics.dropped
                    sum_score += snap.metrics.combined_score

                    progress.current_rep = rep
                    done_steps = p_idx * reps + rep
                    progress.percent = round((done_steps / (len(POLICIES_ORDER) * reps)) * 100.0, 1)

                    if rep % 10 == 0 or rep == reps:
                        await self.broadcast(
                            engine.simulation_id,
                            {"type": "autorun_progress", **progress.model_dump()},
                        )
                        await asyncio.sleep(0)

                avg_completed = round(sum_completed / reps)
                avg_wait = round(sum_wait / reps, 1)
                avg_miss = round(sum_miss / reps)
                avg_dropped = round(sum_dropped / reps)
                avg_score = round(sum_score / reps, 2)

                final_rows.append(
                    RunResultSummary(
                        id=str(uuid.uuid4()),
                        run_id=f"autorun-{progress.task_id}-{pol}",
                        simulation_id=engine.simulation_id,
                        policy=pol,
                        mode="replay",
                        completed=avg_completed,
                        avg_wait=avg_wait,
                        deadline_miss=avg_miss,
                        dropped=avg_dropped,
                        combined_score=avg_score,
                        repetitions=reps,
                    )
                )

            # Persist 5 final rows ONLY after successful completion
            engine.set_autorun_results(final_rows)
            for row in final_rows:
                await self.store.save_result(
                    owner_id=engine.owner_id,
                    result=row,
                    access_token=access_token,
                    is_guest=is_guest,
                )

            progress.status = "completed"
            progress.percent = 100.0
            progress.results = final_rows
            await self.broadcast(
                engine.simulation_id,
                {"type": "autorun_complete", **progress.model_dump()},
            )
        except asyncio.CancelledError:
            progress.status = "cancelled"
            await self.broadcast(
                engine.simulation_id,
                {"type": "autorun_cancelled", **progress.model_dump()},
            )
        except Exception as exc:
            progress.status = "failed"
            progress.error = str(exc)
            await self.broadcast(
                engine.simulation_id,
                {"type": "autorun_failed", **progress.model_dump()},
            )

    def get_autorun_status(self, simulation_id: str) -> Optional[AutoRunProgress]:
        return self._autorun_state.get(simulation_id)
