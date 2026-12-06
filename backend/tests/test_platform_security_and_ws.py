from __future__ import annotations

import time
from tests.conftest import make_jwt


def _auth(user_id: str, email: str, name: str = "Test") -> dict[str, str]:
    return {"Authorization": f"Bearer {make_jwt(user_id, email, name)}"}


def test_health_endpoint(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["version"] == "3.0.0"


def test_suspended_user_denied(client):
    resp = client.get("/api/me", headers=_auth("suspended-u", "susp@test.edu"))
    assert resp.status_code == 403


def test_rbac_user_cannot_access_admin_or_operator(client):
    h_user = _auth("user-a", "alpha@test.edu")
    assert client.get("/api/admin/overview", headers=h_user).status_code == 403
    assert client.get("/api/admin/audit-logs", headers=h_user).status_code == 403
    assert client.post("/api/lab-sessions", json={"title": "Unauthorized Lab"}, headers=h_user).status_code == 403

    h_op = _auth("op-a", "op1@test.edu")
    assert client.get("/api/admin/overview", headers=h_op).status_code == 403
    assert client.post(
        "/api/admin/users/user-a/role",
        json={"role": "operator", "reason": "Unauthorized escalation"},
        headers=h_op,
    ).status_code == 403


def test_admin_role_promotion_audit_and_last_admin_protection(client):
    h_admin = _auth("admin-1", "admin@test.edu")
    # Promote user-a to operator
    r = client.post(
        "/api/admin/users/user-a/role",
        json={"role": "operator", "reason": "Appointed OS lab TA"},
        headers=h_admin,
    )
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "operator"

    # Audit log recorded
    logs = client.get("/api/admin/audit-logs", headers=h_admin).json()["items"]
    assert any(l["action"] == "ROLE_CHANGE" and l["target_id"] == "user-a" for l in logs)

    # Cannot demote last active admin
    r_last = client.post(
        "/api/admin/users/admin-1/role",
        json={"role": "user", "reason": "Accidental self-demotion"},
        headers=h_admin,
    )
    assert r_last.status_code == 409


def test_multitenant_simulation_isolation(client):
    h_a = _auth("user-a", "alpha@test.edu")
    h_b = _auth("user-b", "beta@test.edu")

    sim_a = client.post("/api/simulations", json={"title": "A Sim"}, headers=h_a)
    assert sim_a.status_code == 201
    sim_a_id = sim_a.json()["simulation_id"]
    run_a_id = sim_a.json()["run_id"]

    sim_b = client.post("/api/simulations", json={"title": "B Sim"}, headers=h_b)
    assert sim_b.status_code == 201
    sim_b_id = sim_b.json()["simulation_id"]

    assert sim_a_id != sim_b_id

    # User B cannot read, reset, or export User A's simulation
    assert client.get(f"/api/simulations/{sim_a_id}", headers=h_b).status_code == 403
    assert client.post(f"/api/runs/{run_a_id}/reset", headers=h_b).status_code == 403
    assert client.get(f"/api/simulations/{sim_a_id}/export.csv", headers=h_b).status_code == 403


def test_emergency_manual_override_admin_only_and_bad_token(client):
    h_user = _auth("user-a", "alpha@test.edu")
    h_admin = _auth("admin-1", "admin@test.edu")

    sim = client.post("/api/simulations", json={"title": "Emg Test"}, headers=h_user).json()
    sim_id = sim["simulation_id"]

    # Non-admin denied
    assert client.post(
        f"/api/simulations/{sim_id}/emergency/test",
        json={"token": "EMG-2026"},
        headers=h_user,
    ).status_code == 403

    # Admin with wrong token -> 403 + DENY logged
    assert client.post(
        f"/api/simulations/{sim_id}/emergency/test",
        json={"token": "WRONG-TOKEN"},
        headers=h_admin,
    ).status_code == 403

    # Admin with valid token -> 200 + active lane
    ok = client.post(
        f"/api/simulations/{sim_id}/emergency/test",
        json={"token": "EMG-2026"},
        headers=h_admin,
    )
    assert ok.status_code == 200
    assert ok.json()["snapshot"]["emergency"]["active"] is True


def test_shared_lab_lifecycle_and_isolation(client):
    h_op_a = _auth("op-a", "op1@test.edu")
    h_op_b = _auth("op-b", "op2@test.edu")
    h_user = _auth("user-a", "alpha@test.edu")

    created = client.post("/api/lab-sessions", json={"title": "CSE 3632 Section A"}, headers=h_op_a)
    assert created.status_code == 201
    sess_id = created.json()["session"]["id"]
    join_code = created.json()["join_code"]

    # Operator B cannot rotate or end Operator A's session
    assert client.post(f"/api/lab-sessions/{sess_id}/rotate-code", headers=h_op_b).status_code == 403
    assert client.post(f"/api/lab-sessions/{sess_id}/end", headers=h_op_b).status_code == 403

    # Invalid code rejected
    assert client.post("/api/lab-sessions/join", json={"join_code": "INVALID-999"}, headers=h_user).status_code == 404

    # Valid code adds user-a as member (does NOT grant global operator role)
    joined = client.post("/api/lab-sessions/join", json={"join_code": join_code}, headers=h_user)
    assert joined.status_code == 200
    assert client.get("/api/me", headers=h_user).json()["role"] == "user"

    # Revoked code cannot be used
    assert client.post(f"/api/lab-sessions/{sess_id}/revoke-code", headers=h_op_a).status_code == 200
    assert client.post("/api/lab-sessions/join", json={"join_code": join_code}, headers=_auth("user-b", "beta@test.edu")).status_code == 404


def test_websocket_auth_and_resync_without_duplicates(client):
    h_a = _auth("user-a", "alpha@test.edu")
    token_a = make_jwt("user-a", "alpha@test.edu")
    token_b = make_jwt("user-b", "beta@test.edu")

    sim = client.post("/api/simulations", json={"title": "WS Sim"}, headers=h_a).json()
    sim_id = sim["simulation_id"]
    run_id = sim["run_id"]

    # Step engine manually a few ticks so events exist
    eng = client.app.state.manager.get_engine(sim_id)
    for _ in range(5):
        eng.step_tick()
    total_seq = eng.seq
    assert total_seq > 0

    # User B must be rejected on WebSocket
    with client.websocket_connect(f"/ws/runs/{run_id}") as ws_b:
        ws_b.send_json({"type": "auth", "token": token_b})
        try:
            ws_b.receive_json()
            assert False, "User B should have been disconnected"
        except Exception:
            pass

    # User A authenticates and resyncs from seq=2
    with client.websocket_connect(f"/ws/runs/{run_id}") as ws_a:
        ws_a.send_json({"type": "auth", "token": token_a})
        auth_ok = ws_a.receive_json()
        assert auth_ok["type"] == "auth_ok"
        snap = ws_a.receive_json()
        assert snap["type"] == "snapshot"

        ws_a.send_json({"type": "resync", "last_seq": 2})
        resync = ws_a.receive_json()
        assert resync["type"] == "resync_events"
        seqs = [e["seq"] for e in resync["events"]]
        assert seqs == sorted(seqs)
        assert all(s > 2 for s in seqs)
        assert len(seqs) == len(set(seqs))
        post_snap = ws_a.receive_json()
        assert post_snap["type"] == "snapshot"
        # No duplicate events created in engine journal
        assert eng.seq == total_seq


def test_autorun_five_policies_fifty_reps(client):
    h_a = _auth("user-a", "alpha@test.edu")
    sim = client.post("/api/simulations", json={"title": "AutoRun Sim"}, headers=h_a).json()
    sim_id = sim["simulation_id"]

    launch = client.post(f"/api/simulations/{sim_id}/autorun", headers=h_a)
    assert launch.status_code == 200

    # Poll until complete (usually < 2s for 5x50 instant runs)
    deadline = time.time() + 15.0
    status_data = {}
    while time.time() < deadline:
        status_data = client.get(f"/api/simulations/{sim_id}/autorun", headers=h_a).json()
        if status_data.get("status") == "completed":
            break
        time.sleep(0.1)

    assert status_data.get("status") == "completed"
    rows = status_data["results"]
    assert len(rows) == 5
    assert [r["policy"] for r in rows] == ["FCFS", "SJF", "RR", "PRIORITY", "ASPS"]
    assert all(r["repetitions"] == 50 for r in rows)
