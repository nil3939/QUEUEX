from __future__ import annotations

from app.asps_v3 import AspsV3Config, AspsV3Controller, compute_jains_fairness_index
from app.benchmark import run_ablation_study, run_benchmark_suite
from app.engine import SimulationEngine
from app.models import Packet, SimConfig
from app.policies import compute_asps_score
from tests.conftest import make_jwt


def test_asps_v2_baseline_preserved_untouched():
    pkt = Packet(id="P1", arrival=0, burst=1, remaining=1, priority=5, size_kb=100, deadline=6, type="normal", owner="U1")
    score, bd = compute_asps_score(pkt, now=0)
    assert score == 60.0
    assert bd == {"P": 100.0, "U": 0.0, "A": 0.0, "B": 100.0, "score": 60.0}


def test_asps_v3_weights_invariants_and_logging():
    ctrl = AspsV3Controller()
    pkts = [
        Packet(id="P1", arrival=0, burst=4, remaining=4, priority=1, size_kb=300, deadline=15, type="normal", owner="U1"),
        Packet(id="P2", arrival=14, burst=2, remaining=2, priority=5, size_kb=200, deadline=17, type="normal", owner="U2"),
    ]
    weights = ctrl.adapt_weights(pkts, now=15, buffer_occupancy_ratio=0.8, emergency_active=False)
    assert all(v >= 0.0 for v in weights.values())
    assert abs(sum(weights.values()) - 1.0) <= 1e-3
    assert weights["A"] >= 0.12
    assert ctrl.regime == "starvation_prone"
    assert len(ctrl.weight_history) >= 1


def test_asps_v3_feasibility_gated_urgency_saves_feasible_packet():
    ctrl = AspsV3Controller()
    # P1 is already mathematically infeasible (deadline 5 < now 6 + rem 2)
    # P2 is feasible with slack=0 (deadline 8 == now 6 + rem 2)
    p_doomed = Packet(id="P1", arrival=0, burst=2, remaining=2, priority=3, size_kb=200, deadline=5, type="normal", owner="U1")
    p_saveable = Packet(id="P2", arrival=2, burst=2, remaining=2, priority=3, size_kb=200, deadline=8, type="normal", owner="U2")
    chosen, reason = ctrl.select_packet([p_doomed, p_saveable], now=6, buffer_occupancy_ratio=0.4, emergency_active=False)
    assert chosen is not None
    assert chosen.id == "P2"
    assert "ASPS v3" in reason


def test_asps_v3_engine_deterministic_and_telemetry():
    cfg = SimConfig(users=14, bandwidth_mbps=50, workers=2, workload_size=40, seed=42, policy="ASPS_V3", preset="deadline_stress")
    eng1 = SimulationEngine("sim-v3-1", "user-a", cfg)
    eng2 = SimulationEngine("sim-v3-2", "user-a", cfg)
    s1 = eng1.run_to_completion_instant()
    s2 = eng2.run_to_completion_instant()

    assert s1.metrics.model_dump() == s2.metrics.model_dump()
    assert "weights" in s1.asps_v3_telemetry
    assert abs(sum(s1.asps_v3_telemetry["weights"].values()) - 1.0) <= 1e-3
    assert 0.0 <= s1.asps_v3_telemetry["jains_fairness_index"] <= 1.0


def test_jains_fairness_index_bounds():
    assert compute_jains_fairness_index([10.0, 10.0, 10.0]) == 1.0
    assert 0.0 < compute_jains_fairness_index([1.0, 100.0]) < 0.6


def test_benchmark_and_ablation_endpoints(client):
    headers = {"Authorization": f"Bearer {make_jwt('user-a', 'alpha@test.edu')}"}

    r_bench = client.post(
        "/api/benchmarks/run",
        json={"workload": "deadline_stress", "seeds": [1, 2, 3]},
        headers=headers,
    )
    assert r_bench.status_code == 200
    data = r_bench.json()
    assert len(data["rows"]) == 6
    assert [r["policy"] for r in data["rows"]] == ["FCFS", "SJF", "RR", "PRIORITY", "ASPS", "ASPS_V3"]

    r_ab = client.post(
        "/api/benchmarks/ablation",
        json={"workload": "mixed", "seeds": [1, 2]},
        headers=headers,
    )
    assert r_ab.status_code == 200
    ab = r_ab.json()
    assert len(ab["variants"]) == 6
    assert ab["variants"][0]["variant"] == "Full ASPS v3"
