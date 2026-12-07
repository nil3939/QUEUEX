from __future__ import annotations

import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx

from .auth import hash_join_code, is_supabase_configured
from .models import (
    AccountStatus,
    PlatformRole,
    RunResultSummary,
    SimConfig,
    SimulationEvent,
    utc_now_iso,
)


class PlatformStore:
    """Persistence adapter for QueueX V3.
    - When SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY are configured, user-scoped operations
      communicate with Supabase PostgREST carrying the caller's verified JWT so PostgreSQL RLS
      evaluates the caller directly.
    - Admin-only operations use SUPABASE_SECRET_KEY server-side ONLY after server-side role verification.
    - In local-dev / pytest environments without Supabase credentials, an isolated in-memory store
      maintains full multi-tenant ownership, audit logs, shared lab sessions, and results.
    """

    def __init__(self) -> None:
        self.supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        self.publishable_key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
        self.secret_key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
        self.use_supabase = is_supabase_configured()

        # In-memory tables (used in local dev / tests, and as fast local cache for active runs)
        self.profiles: dict[str, dict[str, Any]] = {}
        self.user_roles: dict[str, dict[str, Any]] = {}
        self.simulations: dict[str, dict[str, Any]] = {}
        self.simulation_runs: dict[str, dict[str, Any]] = {}
        self.simulation_events: dict[str, list[dict[str, Any]]] = {}
        self.simulation_results: dict[str, list[dict[str, Any]]] = {}
        self.shared_lab_sessions: dict[str, dict[str, Any]] = {}
        self.shared_lab_members: dict[str, list[dict[str, Any]]] = {}
        self.audit_logs: list[dict[str, Any]] = []
        self.feedback_items: list[dict[str, Any]] = []
        self.leaderboard_entries: dict[str, dict[str, Any]] = {}
        self.platform_settings: dict[str, Any] = {
            "allow_guest_demo": os.getenv("QUEUEX_ALLOW_GUEST_DEMO", "true").lower() == "true",
            "max_active_runs_per_user": int(os.getenv("QUEUEX_MAX_ACTIVE_RUNS_PER_USER", "3")),
            "maintenance_banner": "",
        }

    def _postgrest_headers(self, access_token: Optional[str] = None, use_service: bool = False) -> dict[str, str]:
        if use_service and self.secret_key:
            return {
                "apikey": self.secret_key,
                "Authorization": f"Bearer {self.secret_key}",
                "Content-Type": "application/json",
                "Prefer": "return=representation",
            }
        headers = {
            "apikey": self.publishable_key,
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"
        return headers

    async def _sb_request(
        self,
        method: str,
        table: str,
        params: Optional[dict[str, str]] = None,
        json_body: Any = None,
        access_token: Optional[str] = None,
        use_service: bool = False,
    ) -> Any:
        if not self.use_supabase:
            return None
        url = f"{self.supabase_url}/rest/v1/{table}"
        headers = self._postgrest_headers(access_token=access_token, use_service=use_service)
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.request(method, url, params=params, json=json_body, headers=headers)
            if resp.status_code >= 400:
                return None
            if not resp.text:
                return []
            return resp.json()

    async def check_db_health(self) -> dict[str, Any]:
        if not self.use_supabase:
            return {
                "mode": "local_memory_fallback",
                "supabase_configured": False,
                "reachable": True,
                "note": "Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for PostgreSQL persistence.",
            }
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                resp = await client.get(
                    f"{self.supabase_url}/rest/v1/",
                    headers={"apikey": self.publishable_key},
                )
            return {
                "mode": "supabase_postgresql",
                "supabase_configured": True,
                "reachable": resp.status_code < 500,
                "status_code": resp.status_code,
            }
        except Exception:
            return {
                "mode": "supabase_postgresql",
                "supabase_configured": True,
                "reachable": False,
            }

    # ---- Accounts & Roles ----

    async def ensure_profile(
        self,
        user_id: str,
        full_name: str,
        email: Optional[str] = None,
        role: PlatformRole = "user",
        account_status: AccountStatus = "active",
    ) -> dict[str, Any]:
        if user_id not in self.profiles:
            now = utc_now_iso()
            self.profiles[user_id] = {
                "id": user_id,
                "full_name": full_name,
                "email": email,
                "avatar_url": None,
                "account_status": account_status,
                "created_at": now,
                "updated_at": now,
            }
        if user_id not in self.user_roles:
            self.user_roles[user_id] = {
                "user_id": user_id,
                "role": role,
                "assigned_by": None,
                "assigned_at": utc_now_iso(),
                "reason": "Initial registration",
            }
        return {**self.profiles[user_id], "role": self.user_roles[user_id]["role"]}

    async def get_user_account(self, user_id: str, access_token: Optional[str] = None) -> Optional[dict[str, Any]]:
        if self.use_supabase:
            prof_rows = await self._sb_request(
                "GET",
                "profiles",
                params={"id": f"eq.{user_id}", "select": "id,full_name,avatar_url,account_status,created_at"},
                access_token=access_token,
                use_service=bool(self.secret_key and not access_token),
            )
            role_rows = await self._sb_request(
                "GET",
                "user_roles",
                params={"user_id": f"eq.{user_id}", "select": "role"},
                access_token=access_token,
                use_service=bool(self.secret_key and not access_token),
            )
            if prof_rows:
                p = prof_rows[0]
                role = role_rows[0]["role"] if role_rows else "user"
                return {**p, "role": role}

        if user_id in self.profiles:
            role = self.user_roles.get(user_id, {}).get("role", "user")
            return {**self.profiles[user_id], "role": role}
        return None

    async def list_users(self, search: str = "", page: int = 1, page_size: int = 20) -> dict[str, Any]:
        if self.use_supabase and self.secret_key:
            prof_rows = await self._sb_request(
                "GET",
                "profiles",
                params={"select": "id,full_name,account_status,created_at", "order": "created_at.desc"},
                use_service=True,
            ) or []
            role_rows = await self._sb_request(
                "GET",
                "user_roles",
                params={"select": "user_id,role"},
                use_service=True,
            ) or []
            role_map = {r["user_id"]: r["role"] for r in role_rows}
            items = [{**p, "role": role_map.get(p["id"], "user")} for p in prof_rows]
        else:
            items = [
                {**p, "role": self.user_roles.get(uid, {}).get("role", "user")}
                for uid, p in self.profiles.items()
            ]

        if search:
            q = search.lower()
            items = [
                it for it in items
                if q in (it.get("full_name") or "").lower()
                or q in (it.get("email") or "").lower()
                or q in it["id"].lower()
                or q in it["role"].lower()
            ]

        total = len(items)
        start = (page - 1) * page_size
        return {"items": items[start : start + page_size], "total": total, "page": page, "page_size": page_size}

    async def count_active_admins(self) -> int:
        if self.use_supabase and self.secret_key:
            users = (await self.list_users(page=1, page_size=500))["items"]
            return sum(1 for u in users if u["role"] == "admin" and u.get("account_status") == "active")
        return sum(
            1
            for uid, r in self.user_roles.items()
            if r["role"] == "admin" and self.profiles.get(uid, {}).get("account_status") == "active"
        )

    async def update_user_role(
        self,
        actor_id: str,
        target_user_id: str,
        new_role: PlatformRole,
        reason: str,
    ) -> dict[str, Any]:
        target = await self.get_user_account(target_user_id)
        if target is None:
            raise KeyError("Target user not found")

        old_role = target["role"]
        if old_role == "admin" and new_role != "admin":
            if (await self.count_active_admins()) <= 1:
                raise ValueError("Cannot demote the last active Admin account.")

        now = utc_now_iso()
        if self.use_supabase and self.secret_key:
            await self._sb_request(
                "PATCH",
                "user_roles",
                params={"user_id": f"eq.{target_user_id}"},
                json_body={"role": new_role, "assigned_by": actor_id, "assigned_at": now, "reason": reason},
                use_service=True,
            )

        if target_user_id in self.user_roles:
            self.user_roles[target_user_id].update(
                {"role": new_role, "assigned_by": actor_id, "assigned_at": now, "reason": reason}
            )
        else:
            self.user_roles[target_user_id] = {
                "user_id": target_user_id,
                "role": new_role,
                "assigned_by": actor_id,
                "assigned_at": now,
                "reason": reason,
            }

        await self.record_audit(
            actor_id=actor_id,
            action="ROLE_CHANGE",
            target_type="user",
            target_id=target_user_id,
            reason=reason,
            metadata={"old_role": old_role, "new_role": new_role},
        )
        return {**target, "role": new_role}

    async def update_user_status(
        self,
        actor_id: str,
        target_user_id: str,
        new_status: AccountStatus,
        reason: str,
    ) -> dict[str, Any]:
        target = await self.get_user_account(target_user_id)
        if target is None:
            raise KeyError("Target user not found")

        if target["role"] == "admin" and new_status == "suspended":
            if (await self.count_active_admins()) <= 1:
                raise ValueError("Cannot suspend the last active Admin account.")

        now = utc_now_iso()
        if self.use_supabase and self.secret_key:
            await self._sb_request(
                "PATCH",
                "profiles",
                params={"id": f"eq.{target_user_id}"},
                json_body={"account_status": new_status, "updated_at": now},
                use_service=True,
            )

        if target_user_id in self.profiles:
            self.profiles[target_user_id]["account_status"] = new_status
            self.profiles[target_user_id]["updated_at"] = now

        await self.record_audit(
            actor_id=actor_id,
            action="ACCOUNT_STATUS_CHANGE",
            target_type="user",
            target_id=target_user_id,
            reason=reason,
            metadata={"old_status": target["account_status"], "new_status": new_status},
        )
        return {**target, "account_status": new_status}

    # ---- Simulations, Events, Results ----

    async def save_simulation(
        self,
        simulation_id: str,
        owner_id: str,
        title: str,
        config: SimConfig,
        status: str,
        shared_lab_session_id: Optional[str] = None,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        record = {
            "id": simulation_id,
            "owner_id": owner_id,
            "shared_lab_session_id": shared_lab_session_id,
            "title": title,
            "mode": config.mode,
            "status": status,
            "seed": config.seed,
            "config": config.model_dump(),
            "created_at": self.simulations.get(simulation_id, {}).get("created_at", now),
            "updated_at": now,
        }
        self.simulations[simulation_id] = record
        if self.use_supabase and not is_guest and access_token:
            await self._sb_request(
                "POST",
                "simulations",
                json_body=record,
                access_token=access_token,
            )
        return record

    async def save_events(
        self,
        run_id: str,
        simulation_id: str,
        events: list[SimulationEvent],
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> None:
        if not events:
            return
        bucket = self.simulation_events.setdefault(run_id, [])
        existing_seqs = {e["seq"] for e in bucket}
        new_rows = []
        for ev in events:
            if ev.seq in existing_seqs:
                continue
            row = {
                "run_id": run_id,
                "simulation_id": simulation_id,
                "seq": ev.seq,
                "tick": ev.tick,
                "kind": ev.kind,
                "packet_id": ev.packet_id,
                "worker_id": ev.worker_id,
                "message": ev.message,
                "payload": ev.payload,
                "created_at": ev.created_at,
            }
            bucket.append(row)
            new_rows.append(row)
        if self.use_supabase and not is_guest and access_token and new_rows:
            await self._sb_request("POST", "simulation_events", json_body=new_rows, access_token=access_token)

    async def save_result(
        self,
        owner_id: str,
        result: RunResultSummary,
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> dict[str, Any]:
        row = {
            "id": result.id,
            "run_id": result.run_id,
            "simulation_id": result.simulation_id,
            "owner_id": owner_id,
            "policy": result.policy,
            "completed": result.completed,
            "avg_wait": result.avg_wait,
            "deadline_miss": result.deadline_miss,
            "dropped": result.dropped,
            "combined_score": result.combined_score,
            "repetitions": result.repetitions,
            "created_at": result.created_at,
        }
        self.simulation_results.setdefault(result.simulation_id, []).append(row)
        if self.use_supabase and not is_guest and access_token:
            await self._sb_request("POST", "simulation_results", json_body=row, access_token=access_token)
        return row

    async def list_simulations_for_user(self, user_id: str, role: PlatformRole) -> list[dict[str, Any]]:
        if role == "admin":
            return sorted(self.simulations.values(), key=lambda x: x["updated_at"], reverse=True)
        # Personal simulations + shared lab sessions user belongs to or operates
        allowed_sessions = {
            sid
            for sid, s in self.shared_lab_sessions.items()
            if s["operator_id"] == user_id
            or any(m["user_id"] == user_id and m.get("removed_at") is None for m in self.shared_lab_members.get(sid, []))
        }
        return sorted(
            [
                sim
                for sim in self.simulations.values()
                if sim["owner_id"] == user_id
                or (sim.get("shared_lab_session_id") in allowed_sessions)
            ],
            key=lambda x: x["updated_at"],
            reverse=True,
        )

    # ---- Shared Lab Sessions ----

    async def create_lab_session(
        self,
        operator_id: str,
        title: str,
        description: str,
        allowed_policies: list[str],
        expires_hours: int,
        allow_guest_observers: bool,
    ) -> tuple[dict[str, Any], str]:
        session_id = str(uuid.uuid4())
        raw_code = f"QX-{secrets.token_hex(3).upper()}"
        code_hash = hash_join_code(raw_code)
        now = datetime.now(timezone.utc)
        expires_at = (now + timedelta(hours=expires_hours)).isoformat()

        record = {
            "id": session_id,
            "operator_id": operator_id,
            "title": title,
            "description": description,
            "status": "active",
            "join_code_hash": code_hash,
            "code_revoked": False,
            "allowed_policies": allowed_policies,
            "allow_guest_observers": allow_guest_observers,
            "expires_at": expires_at,
            "created_at": now.isoformat(),
            "updated_at": now.isoformat(),
        }
        self.shared_lab_sessions[session_id] = record
        self.shared_lab_members[session_id] = [
            {
                "session_id": session_id,
                "user_id": operator_id,
                "membership_role": "host",
                "joined_at": now.isoformat(),
                "removed_at": None,
            }
        ]
        await self.record_audit(
            actor_id=operator_id,
            action="LAB_SESSION_CREATED",
            target_type="shared_lab_session",
            target_id=session_id,
            reason=f"Created shared lab session '{title}'",
            metadata={"expires_at": expires_at},
        )
        return self._sanitize_lab_session(record), raw_code

    def _sanitize_lab_session(self, record: dict[str, Any]) -> dict[str, Any]:
        members = [m for m in self.shared_lab_members.get(record["id"], []) if m.get("removed_at") is None]
        return {
            "id": record["id"],
            "operator_id": record["operator_id"],
            "title": record["title"],
            "description": record["description"],
            "status": record["status"],
            "code_revoked": record["code_revoked"],
            "allowed_policies": record["allowed_policies"],
            "allow_guest_observers": record["allow_guest_observers"],
            "expires_at": record["expires_at"],
            "participant_count": len(members),
            "created_at": record["created_at"],
            "updated_at": record["updated_at"],
        }

    async def rotate_lab_code(self, session_id: str, actor_id: str) -> str:
        sess = self.shared_lab_sessions[session_id]
        raw_code = f"QX-{secrets.token_hex(3).upper()}"
        sess["join_code_hash"] = hash_join_code(raw_code)
        sess["code_revoked"] = False
        sess["updated_at"] = utc_now_iso()
        await self.record_audit(
            actor_id=actor_id,
            action="LAB_CODE_ROTATED",
            target_type="shared_lab_session",
            target_id=session_id,
            reason="Rotated shared lab join code",
            metadata={},
        )
        return raw_code

    async def revoke_lab_code(self, session_id: str, actor_id: str) -> None:
        sess = self.shared_lab_sessions[session_id]
        sess["code_revoked"] = True
        sess["updated_at"] = utc_now_iso()
        await self.record_audit(
            actor_id=actor_id,
            action="LAB_CODE_REVOKED",
            target_type="shared_lab_session",
            target_id=session_id,
            reason="Revoked shared lab join code",
            metadata={},
        )

    async def end_lab_session(self, session_id: str, actor_id: str) -> dict[str, Any]:
        sess = self.shared_lab_sessions[session_id]
        sess["status"] = "ended"
        sess["code_revoked"] = True
        sess["updated_at"] = utc_now_iso()
        await self.record_audit(
            actor_id=actor_id,
            action="LAB_SESSION_ENDED",
            target_type="shared_lab_session",
            target_id=session_id,
            reason="Ended shared lab session",
            metadata={},
        )
        return self._sanitize_lab_session(sess)

    async def join_lab_session(self, user_id: str, join_code: str) -> Optional[dict[str, Any]]:
        code_hash = hash_join_code(join_code)
        now = datetime.now(timezone.utc)
        for sid, sess in self.shared_lab_sessions.items():
            if sess["status"] != "active" or sess["code_revoked"]:
                continue
            if datetime.fromisoformat(sess["expires_at"]) < now:
                sess["status"] = "expired"
                continue
            if secrets.compare_digest(sess["join_code_hash"], code_hash):
                members = self.shared_lab_members.setdefault(sid, [])
                existing = next((m for m in members if m["user_id"] == user_id and m.get("removed_at") is None), None)
                if existing is None:
                    members.append(
                        {
                            "session_id": sid,
                            "user_id": user_id,
                            "membership_role": "participant",
                            "joined_at": now.isoformat(),
                            "removed_at": None,
                        }
                    )
                return self._sanitize_lab_session(sess)
        return None

    def get_session_member_ids(self, session_id: Optional[str]) -> set[str]:
        if not session_id:
            return set()
        return {
            m["user_id"]
            for m in self.shared_lab_members.get(session_id, [])
            if m.get("removed_at") is None
        }

    # ---- Audit & Feedback ----

    async def record_audit(
        self,
        actor_id: str,
        action: str,
        target_type: str,
        target_id: str,
        reason: str = "",
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "actor_id": actor_id,
            "action": action,
            "target_type": target_type,
            "target_id": target_id,
            "reason": reason,
            "metadata": metadata or {},
            "created_at": utc_now_iso(),
        }
        self.audit_logs.insert(0, entry)
        if self.use_supabase and self.secret_key:
            await self._sb_request("POST", "audit_logs", json_body=entry, use_service=True)
        return entry

    async def save_feedback(
        self,
        submitter_id: Optional[str],
        name: str,
        email: str,
        topic: str,
        message: str,
    ) -> dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "submitter_id": submitter_id,
            "name": name,
            "email": email,
            "topic": topic,
            "message": message,
            "status": "received",
            "created_at": utc_now_iso(),
        }
        self.feedback_items.insert(0, entry)
        if self.use_supabase and self.secret_key:
            await self._sb_request("POST", "feedback", json_body=entry, use_service=True)
        return {"id": entry["id"], "status": "received", "created_at": entry["created_at"]}

    # ---- Benchmark Leaderboard (Private by default, opt-in anonymized public) ----

    async def submit_leaderboard_entry(
        self,
        owner_id: str,
        simulation_id: str,
        run_id: str,
        policy: str,
        workload_type: str,
        packet_count: int,
        worker_count: int,
        buffer_capacity: int,
        seed: int,
        metrics: dict[str, float],
        access_token: Optional[str] = None,
        is_guest: bool = False,
    ) -> dict[str, Any]:
        # Deduplicate by (simulation_id, run_id, policy) so rankings cannot be inflated
        for existing in self.leaderboard_entries.values():
            if (
                existing["simulation_id"] == simulation_id
                and existing["run_id"] == run_id
                and existing["policy"] == policy
            ):
                return existing

        entry_id = str(uuid.uuid4())
        anon_tag = f"Student-{owner_id[:6].upper()}"
        entry = {
            "id": entry_id,
            "owner_id": owner_id,
            "simulation_id": simulation_id,
            "run_id": run_id,
            "benchmark_version": "v3.2",
            "policy": policy,
            "workload_type": workload_type,
            "packet_count": packet_count,
            "worker_count": worker_count,
            "buffer_capacity": buffer_capacity,
            "seed": seed,
            "avg_wait": round(float(metrics.get("avg_wait", 0.0)), 2),
            "avg_turnaround": round(float(metrics.get("avg_turnaround", 0.0)), 2),
            "throughput": round(float(metrics.get("throughput", 0.0)), 4),
            "drop_rate": round(float(metrics.get("drop_rate", 0.0)), 2),
            "deadline_miss_rate": round(float(metrics.get("deadline_miss_rate", 0.0)), 2),
            "jains_fairness": round(float(metrics.get("jains_fairness", 1.0)), 3),
            "worker_utilization": round(float(metrics.get("worker_utilization", 0.0)), 1),
            "combined_score": round(float(metrics.get("combined_score", 0.0)), 2),
            "is_public": False,
            "moderated_hidden": False,
            "anonymous_label": anon_tag,
            "created_at": utc_now_iso(),
        }
        self.leaderboard_entries[entry_id] = entry
        if self.use_supabase and not is_guest and access_token:
            await self._sb_request("POST", "leaderboard_entries", json_body=entry, access_token=access_token)
        return entry

    def list_leaderboard(
        self,
        caller_id: str,
        caller_role: PlatformRole,
        scope: str = "mine",
        policy: Optional[str] = None,
        workload_type: Optional[str] = None,
        packet_count: Optional[int] = None,
        worker_count: Optional[int] = None,
        buffer_capacity: Optional[int] = None,
        benchmark_version: Optional[str] = None,
        sort_by: str = "combined_score",
    ) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for e in self.leaderboard_entries.values():
            if scope == "mine":
                if e["owner_id"] != caller_id:
                    continue
            elif scope == "public":
                if not e["is_public"] or e["moderated_hidden"]:
                    continue
            elif scope == "all":
                if caller_role != "admin" and e["owner_id"] != caller_id and not (e["is_public"] and not e["moderated_hidden"]):
                    continue

            if policy and e["policy"] != policy:
                continue
            if workload_type and e["workload_type"] != workload_type:
                continue
            if packet_count is not None and e["packet_count"] != packet_count:
                continue
            if worker_count is not None and e["worker_count"] != worker_count:
                continue
            if buffer_capacity is not None and e["buffer_capacity"] != buffer_capacity:
                continue
            if benchmark_version and e["benchmark_version"] != benchmark_version:
                continue

            # Anonymize other users' public entries
            safe = dict(e)
            if e["owner_id"] != caller_id and caller_role != "admin":
                safe["owner_id"] = "anonymized"
                safe["is_owner"] = False
            else:
                safe["is_owner"] = (e["owner_id"] == caller_id)
            rows.append(safe)

        reverse = sort_by in ("throughput", "jains_fairness", "worker_utilization")
        rows.sort(key=lambda r: r.get(sort_by, r["combined_score"]), reverse=reverse)
        for idx, r in enumerate(rows, start=1):
            r["rank"] = idx
        return rows

    async def set_leaderboard_visibility(self, entry_id: str, owner_id: str, is_public: bool, is_admin: bool = False) -> dict[str, Any]:
        entry = self.leaderboard_entries.get(entry_id)
        if not entry:
            raise KeyError("Leaderboard entry not found")
        if entry["owner_id"] != owner_id and not is_admin:
            raise PermissionError("Only the owner may publish or unpublish this entry.")
        entry["is_public"] = is_public
        return entry

    async def moderate_leaderboard_entry(self, entry_id: str, actor_id: str, hidden: bool, reason: str) -> dict[str, Any]:
        entry = self.leaderboard_entries.get(entry_id)
        if not entry:
            raise KeyError("Leaderboard entry not found")
        entry["moderated_hidden"] = hidden
        await self.record_audit(
            actor_id=actor_id,
            action="LEADERBOARD_MODERATE",
            target_type="leaderboard_entry",
            target_id=entry_id,
            reason=reason,
            metadata={"moderated_hidden": hidden},
        )
        return entry
