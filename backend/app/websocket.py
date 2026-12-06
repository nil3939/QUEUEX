from __future__ import annotations

import asyncio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .auth import authenticate_token
from .authorization import assert_simulation_read_access

ws_router = APIRouter()


async def _handle_ws_session(websocket: WebSocket, target_id: str, lookup_by_run: bool) -> None:
    """Authenticate via initial WebSocket handshake message (NEVER long-lived JWT in URL query).
    Supports resync: {"type":"resync","last_seq":127} replaying all persisted events > last_seq
    without duplicating journal rows, then sends full latest snapshot."""
    await websocket.accept()
    manager = websocket.app.state.manager
    store = websocket.app.state.store

    # Step 1: Wait for auth handshake message
    try:
        raw = await asyncio.wait_for(websocket.receive_json(), timeout=10.0)
    except Exception:
        await websocket.close(code=4401, reason="Authentication handshake required")
        return

    if not isinstance(raw, dict) or raw.get("type") != "auth" or not raw.get("token"):
        await websocket.close(code=4401, reason="First message must be {type:'auth', token:'...'}")
        return

    try:
        user = await authenticate_token(str(raw["token"]), store)
    except Exception:
        await websocket.close(code=4401, reason="Invalid or expired authentication token")
        return

    engine = manager.get_engine_by_run(target_id) if lookup_by_run else manager.get_engine(target_id)
    if engine is None:
        await websocket.close(code=4404, reason="Simulation or run not found")
        return

    sess_id = engine.shared_lab_session_id
    sess_members = store.get_session_member_ids(sess_id)
    sess_op = store.shared_lab_sessions.get(sess_id, {}).get("operator_id") if sess_id else None

    try:
        assert_simulation_read_access(user, engine.owner_id, sess_id, sess_members, sess_op)
    except Exception:
        await websocket.close(code=4403, reason="Forbidden")
        return

    manager.register_ws(engine.simulation_id, websocket)
    await websocket.send_json(
        {
            "type": "auth_ok",
            "simulation_id": engine.simulation_id,
            "run_id": engine.run_id,
            "role": user.role,
        }
    )

    # Send initial snapshot immediately after auth
    await websocket.send_json(engine.build_snapshot().model_dump())

    try:
        while True:
            msg = await websocket.receive_json()
            if not isinstance(msg, dict):
                continue
            msg_type = msg.get("type")
            if msg_type == "resync":
                try:
                    last_seq = int(msg.get("last_seq", 0))
                except (TypeError, ValueError):
                    last_seq = 0
                if last_seq < 0:
                    last_seq = 0
                missed_events = engine.get_events_after(last_seq=last_seq, limit=1000)
                await websocket.send_json(
                    {
                        "type": "resync_events",
                        "run_id": engine.run_id,
                        "simulation_id": engine.simulation_id,
                        "last_seq": last_seq,
                        "events": [e.model_dump() for e in missed_events],
                    }
                )
                await websocket.send_json(engine.build_snapshot().model_dump())
            elif msg_type == "ping":
                await websocket.send_json({"type": "pong", "seq": engine.seq})
    except WebSocketDisconnect:
        pass
    finally:
        manager.unregister_ws(engine.simulation_id, websocket)


@ws_router.websocket("/ws/runs/{run_id}")
async def ws_run_stream(websocket: WebSocket, run_id: str) -> None:
    await _handle_ws_session(websocket, run_id, lookup_by_run=True)


@ws_router.websocket("/ws/simulations/{simulation_id}")
async def ws_simulation_stream(websocket: WebSocket, simulation_id: str) -> None:
    await _handle_ws_session(websocket, simulation_id, lookup_by_run=False)
