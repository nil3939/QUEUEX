from __future__ import annotations

import pytest

from app.disk import run_disk_lab
from app.engine import SimulationEngine
from app.models import POLICIES_ORDER, Packet, SimConfig, WaitForEdge
from app.pager import run_page_replacement
from app.policies import compute_asps_score
from app.workload import derive_slot_layout, generate_workload


def test_acceptance_1_seed_reproducibility():
    w1 = generate_workload(seed=42, size=40, users=10)
    w2 = generate_workload(seed=42, size=40, users=10)
    assert len(w1) == 40
    assert [p.model_dump() for p in w1] == [p.model_dump() for p in w2]
    # Generator must NEVER set is_emergency=True
    assert all(p.is_emergency is False for p in w1)


def test_slot_derivation_exact_table():
    assert derive_slot_layout(100).model_dump(include={"total_slots", "reserved_slots", "normal_slots"}) == {
        "total_slots": 20, "reserved_slots": 4, "normal_slots": 16
    }
    assert derive_slot_layout(50).model_dump(include={"total_slots", "reserved_slots", "normal_slots"}) == {
        "total_slots": 10, "reserved_slots": 2, "normal_slots": 8
    }
    assert derive_slot_layout(25).model_dump(include={"total_slots", "reserved_slots", "normal_slots"}) == {
        "total_slots": 5, "reserved_slots": 1, "normal_slots": 4
    }
    assert derive_slot_layout(10).model_dump(include={"total_slots", "reserved_slots", "normal_slots"}) == {
        "total_slots": 2, "reserved_slots": 1, "normal_slots": 1
    }


def test_acceptance_2_full_buffer_immediate_drop():
    # 10 Mbps -> 1 reserved + 1 normal slot; 1 worker.
    # Send 3 normal packets at tick 0 -> 1 admitted, 2 dropped immediately (never wait).
    cfg = SimConfig(users=5, bandwidth_mbps=10, workers=1, workload_size=40, seed=1, policy="FCFS")
    eng = SimulationEngine("sim-drop", "user-a", cfg)
    eng._source_workload = [
        Packet(id="P1", arrival=0, burst=4, remaining=4, priority=3, size_kb=256, deadline=10, type="normal", owner="U1"),
        Packet(id="P2", arrival=0, burst=4, remaining=4, priority=3, size_kb=256, deadline=10, type="normal", owner="U2"),
        Packet(id="P3", arrival=0, burst=4, remaining=4, priority=3, size_kb=256, deadline=10, type="normal", owner="U3"),
    ]
    eng.reset()
    snap = eng.step_tick()
    drop_events = [e for e in snap.events if e.kind == "DROP"]
    assert len(drop_events) == 2
    assert snap.metrics.dropped == 2


def test_acceptance_3_five_policy_replay_same_source():
    cfg = SimConfig(users=10, bandwidth_mbps=50, workers=2, workload_size=40, seed=42, policy="FCFS")
    eng = SimulationEngine("sim-5pol", "user-a", cfg)
    original = [p.model_dump() for p in eng.source_workload]

    results = []
    for pol in POLICIES_ORDER:
        eng.start(policy=pol, mode="replay")
        snap = eng.run_to_completion_instant()
        assert snap.status == "completed"
        row = eng.add_current_result()
        results.append(row)
        # Source workload must remain unmutated
        assert [p.model_dump() for p in eng.source_workload] == original

    assert len(results) == 5
    assert [r.policy for r in results] == POLICIES_ORDER
    # Duplicate Add Result must fail
    with pytest.raises(ValueError):
        eng.add_current_result()


def test_acceptance_4_starvation_priority_vs_asps_aging():
    cfg = SimConfig(users=15, bandwidth_mbps=50, workers=2, workload_size=40, seed=42, policy="PRIORITY", preset="starvation")
    eng = SimulationEngine("sim-starv", "user-a", cfg)

    # Run under PRIORITY
    eng.start(policy="PRIORITY", mode="replay")
    snap_prio = eng.run_to_completion_instant()
    assert snap_prio.metrics.starved_count >= 1

    # Switch to ASPS without regenerating source workload
    eng.start(policy="ASPS", mode="replay")
    snap_asps = eng.run_to_completion_instant()
    assert snap_asps.metrics.starved_count < snap_prio.metrics.starved_count


def test_acceptance_5_automatic_emergency_and_60_tick_expiry():
    cfg = SimConfig(users=5, bandwidth_mbps=50, workers=1, workload_size=40, seed=7, policy="FCFS")
    eng = SimulationEngine("sim-emg", "user-a", cfg)
    # Hospital packet at tick 0 with deadline 4 (deadline - now = 4 <= 5) -> MUST activate automatically
    # Plus a normal packet at tick 70 so simulation runs past tick 60
    eng._source_workload = [
        Packet(id="P1", arrival=0, burst=2, remaining=2, priority=5, size_kb=200, deadline=4, type="hospital", owner="U_viewer"),
        Packet(id="P2", arrival=65, burst=1, remaining=1, priority=3, size_kb=200, deadline=75, type="normal", owner="U1"),
    ]
    eng.reset()
    snap0 = eng.step_tick()
    assert snap0.emergency.active is True
    assert any(e.kind == "EMERGENCY_ON" for e in snap0.events)
    assert snap0.emergency.trigger_packet_id == "P1"

    # Run through tick 60 -> auto revoke
    snap_final = eng.run_to_completion_instant()
    all_ev = eng.get_all_events()
    assert any(e.kind == "EMERGENCY_OFF" and e.tick == 60 for e in all_ev)
    assert snap_final.emergency.active is False


def test_asps_formula_exact_weights():
    pkt = Packet(id="P1", arrival=0, burst=1, remaining=1, priority=5, size_kb=100, deadline=6, type="normal", owner="U1")
    # At now=0: P=100, slack=6-0-1=5, slack_span=5 -> U=0, A=0, B=100 => 0.1*100 + 0 + 0 + 0.5*100 = 60.0
    score, bd = compute_asps_score(pkt, now=0)
    assert score == 60.0
    assert bd["P"] == 100.0 and bd["U"] == 0.0 and bd["A"] == 0.0 and bd["B"] == 100.0


def test_acceptance_7_banker_and_deadlock_recovery():
    cfg = SimConfig(users=10, bandwidth_mbps=50, workers=2, workload_size=40, seed=42, policy="ASPS")
    eng = SimulationEngine("sim-banker", "user-a", cfg)
    eng.step_tick()

    # Request exceeding Need must be denied/held
    granted, msg = eng.banker.request_resources("W1", {"worker_slot": 5, "buffer_slot": 0})
    assert granted is False
    assert "exceeds Need" in msg

    # Inject synthetic wait-for cycle via backend test interface
    edges = [
        WaitForEdge(source="W1", target="W2", resource="buffer_slot"),
        WaitForEdge(source="W2", target="W1", resource="worker_slot"),
    ]
    cycle, recovery = eng.inject_synthetic_wait_cycle_for_test(edges)
    assert len(cycle) >= 3
    assert "W1" in cycle and "W2" in cycle
    assert "safe sequence restored" in recovery
    assert any(e.kind == "DEADLOCK" for e in eng.get_all_events())


def test_acceptance_11_pager_and_disk_lab():
    trace = ["P1", "P2", "P3", "P4", "P1", "P2", "P5", "P1", "P2", "P3", "P4", "P5"]
    res = run_page_replacement(trace, frames=3)
    algs = res["algorithms"]
    assert set(algs.keys()) == {"FIFO", "LRU", "Clock", "Optimal"}
    # Optimal must have <= faults than FIFO, LRU, Clock
    opt_faults = algs["Optimal"]["faults"]
    assert opt_faults <= algs["FIFO"]["faults"]
    assert opt_faults <= algs["LRU"]["faults"]
    assert opt_faults <= algs["Clock"]["faults"]
    # Clock records reference bits
    assert "ref_bits" in algs["Clock"]["steps"][0]

    disk = run_disk_lab([82, 170, 43, 140, 24, 16, 190], head=50, direction="right")
    assert set(disk["algorithms"].keys()) == {"FCFS", "SSTF", "SCAN", "C-SCAN"}
    assert disk["algorithms"]["FCFS"]["total_head_movement"] > 0
    assert disk["algorithms"]["SSTF"]["total_head_movement"] <= disk["algorithms"]["FCFS"]["total_head_movement"]

    with pytest.raises(ValueError):
        run_disk_lab([250], head=50, direction="right")
