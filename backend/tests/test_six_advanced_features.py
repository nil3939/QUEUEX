from __future__ import annotations

from tests.conftest import make_jwt


def _auth(user_id: str, email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_jwt(user_id, email)}"}


def test_feature_1_decision_inspector_exact_asps_v2_and_all_policies(client):
    h = _auth("user-a", "alpha@test.edu")
    sim = client.post("/api/simulations", json={"title": "Inspector Test"}, headers=h).json()
    sim_id = sim["simulation_id"]
    eng = client.app.state.manager.get_engine(sim_id)

    # Run ASPS v2 to completion and inspect structured decisions
    eng.start(policy="ASPS", mode="replay")
    eng.run_to_completion_instant()

    resp = client.get(f"/api/simulations/{sim_id}/decisions", headers=h)
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert len(items) > 0
    first = items[0]
    assert first["policy"] == "ASPS"
    assert first["selected_packet_id"]
    assert first["selected_components"]["wP"] == 0.10
    assert first["selected_components"]["wU"] == 0.30
    assert first["selected_components"]["wA"] == 0.10
    assert first["selected_components"]["wB"] == 0.50
    assert len(first["candidates"]) >= 1

    # Verify cross-user isolation on decisions
    assert client.get(f"/api/simulations/{sim_id}/decisions", headers=_auth("user-b", "beta@test.edu")).status_code == 403


def test_feature_2_pdf_research_report_generation_and_auth(client):
    h_a = _auth("user-a", "alpha@test.edu")
    h_b = _auth("user-b", "beta@test.edu")
    sim = client.post("/api/simulations", json={"title": "PDF Lab Report"}, headers=h_a).json()
    sim_id = sim["simulation_id"]
    eng = client.app.state.manager.get_engine(sim_id)
    eng.start(policy="ASPS", mode="replay")
    client.app.state.manager.run_to_sim[eng.run_id] = sim_id
    eng.run_to_completion_instant()

    # Unauthorized user denied
    assert client.get(f"/api/simulations/{sim_id}/report.pdf", headers=h_b).status_code == 403

    # Owner receives valid A4 PDF bytes
    resp = client.get(f"/api/simulations/{sim_id}/report.pdf", headers=h_a)
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "application/pdf"
    assert resp.content.startswith(b"%PDF-")
    assert len(resp.content) > 2000


def test_feature_3_packet_trace_explorer_lifecycle_and_filters(client):
    h = _auth("user-a", "alpha@test.edu")
    sim = client.post("/api/simulations", json={"title": "Trace Test"}, headers=h).json()
    sim_id = sim["simulation_id"]
    eng = client.app.state.manager.get_engine(sim_id)
    eng.start(policy="RR", mode="replay")
    eng.run_to_completion_instant()

    all_traces = client.get(f"/api/simulations/{sim_id}/traces", headers=h)
    assert all_traces.status_code == 200
    items = all_traces.json()["items"]
    assert len(items) == 40
    # Verify chronological ordering and no duplicate seqs per packet
    p1 = next(t for t in items if t["packet_id"] == "P1")
    assert p1["timeline"][0]["kind"] == "GENERATED"
    seqs = [e["seq"] for e in p1["timeline"] if e["seq"] > 0]
    assert seqs == sorted(seqs)
    assert len(seqs) == len(set(seqs))

    # Filter by Packet ID
    f_resp = client.get(f"/api/simulations/{sim_id}/traces?search=P1", headers=h)
    assert any(t["packet_id"] == "P1" for t in f_resp.json()["items"])


def test_feature_4_algorithm_recommendation_engine(client):
    h = _auth("user-a", "alpha@test.edu")
    resp = client.post(
        "/api/recommendations/run",
        json={"objective": "minimize_misses", "include_asps_v3": True},
        headers=h,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["recommended_policy"] in {"FCFS", "SJF", "RR", "PRIORITY", "ASPS", "ASPS_V3"}
    assert len(data["comparison"]) == 6
    assert data["why_recommended"]
    # Winner must genuinely have the lowest deadline_miss_rate
    winner_miss = data["winner_metrics"]["deadline_miss_rate"]
    assert all(winner_miss <= r["deadline_miss_rate"] for r in data["comparison"])


def test_feature_5_benchmark_leaderboard_privacy_and_moderation(client):
    h_a = _auth("user-a", "alpha@test.edu")
    h_b = _auth("user-b", "beta@test.edu")
    h_admin = _auth("admin-1", "admin@test.edu")

    sim = client.post("/api/simulations", json={"title": "Leaderboard Sim"}, headers=h_a).json()
    sim_id = sim["simulation_id"]
    eng = client.app.state.manager.get_engine(sim_id)
    eng.start(policy="ASPS", mode="replay")
    client.app.state.manager.run_to_sim[eng.run_id] = sim_id
    eng.run_to_completion_instant()

    # Add completed result -> automatically creates private leaderboard entry
    add = client.post(f"/api/runs/{eng.run_id}/add-result", headers=h_a)
    assert add.status_code == 200

    # Visible in User A's private leaderboard, NOT in public leaderboard yet
    mine_a = client.get("/api/leaderboard?scope=mine", headers=h_a).json()["items"]
    assert len(mine_a) == 1
    entry_id = mine_a[0]["id"]
    assert mine_a[0]["is_public"] is False

    pub_b = client.get("/api/leaderboard?scope=public", headers=h_b).json()["items"]
    assert len(pub_b) == 0

    # User B cannot publish User A's entry
    assert client.post(f"/api/leaderboard/{entry_id}/visibility", json={"is_public": True}, headers=h_b).status_code == 403

    # User A publishes -> User B sees anonymized entry
    assert client.post(f"/api/leaderboard/{entry_id}/visibility", json={"is_public": True}, headers=h_a).status_code == 200
    pub_b2 = client.get("/api/leaderboard?scope=public", headers=h_b).json()["items"]
    assert len(pub_b2) == 1
    assert pub_b2[0]["owner_id"] == "anonymized"

    # Admin moderates (hides) -> hidden from public leaderboard
    assert client.post(
        f"/api/admin/leaderboard/{entry_id}/moderate",
        json={"moderated_hidden": True, "reason": "Duplicate test entry"},
        headers=h_admin,
    ).status_code == 200
    assert len(client.get("/api/leaderboard?scope=public", headers=h_b).json()["items"]) == 0


def test_feature_6_twelve_os_experiment_templates(client):
    h_a = _auth("user-a", "alpha@test.edu")
    tpls = client.get("/api/templates")
    assert tpls.status_code == 200
    items = tpls.json()["items"]
    assert len(items) == 12
    assert items[0]["code"] == "01"
    assert items[-1]["code"] == "12"

    # Launching a template creates a new isolated user-owned simulation
    launched = client.post(
        f"/api/templates/{items[4]['id']}/launch",
        json={},
        headers=h_a,
    )
    assert launched.status_code == 201
    sim_id = launched.json()["simulation_id"]
    assert launched.json()["snapshot"]["config"]["policy"] == "ASPS"
    assert launched.json()["snapshot"]["config"]["preset"] == "starvation"
    assert client.get(f"/api/simulations/{sim_id}", headers=h_a).status_code == 200
