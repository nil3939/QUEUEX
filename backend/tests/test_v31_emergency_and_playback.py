from __future__ import annotations

from fastapi.testclient import TestClient

from app.engine import SimulationEngine
from app.engine_manager import SPEED_DELAYS
from app.main import app
from app.models import SimConfig


def test_speed_defaults_and_guided_timings():
    assert SPEED_DELAYS["guided"] == 1.2
    assert SPEED_DELAYS["normal"] == 0.8
    assert SPEED_DELAYS["fast"] == 0.4
    assert SPEED_DELAYS["instant"] == 0.0

    with TestClient(app) as client:
        res = client.post("/api/demo/session")
        assert res.status_code == 200
        data = res.json()
        assert data["snapshot"]["config"]["speed"] == "guided"


def test_step_endpoint_advances_single_tick_deterministically():
    with TestClient(app) as client:
        sess = client.post("/api/demo/session").json()
        token = sess["token"]
        run_id = sess["run_id"]
        headers = {"Authorization": f"Bearer {token}"}

        step1 = client.post(f"/api/runs/{run_id}/step", headers=headers)
        assert step1.status_code == 200
        snap1 = step1.json()["snapshot"]
        assert snap1["tick"] == 1
        assert snap1["status"] == "paused"

        step2 = client.post(f"/api/runs/{run_id}/step", headers=headers)
        assert step2.status_code == 200
        snap2 = step2.json()["snapshot"]
        assert snap2["tick"] == 2
        assert snap2["status"] == "paused"


def test_bandwidth_recalculation_and_slot_mbps_math():
    with TestClient(app) as client:
        sess = client.post("/api/demo/session").json()
        token = sess["token"]
        sim_id = sess["simulation_id"]
        headers = {"Authorization": f"Bearer {token}"}
        cfg = sess["snapshot"]["config"]

        for bw, exp_total, exp_normal, exp_reserved in [
            (10, 2, 1, 1),
            (25, 5, 4, 1),
            (50, 10, 8, 2),
            (100, 20, 16, 4),
        ]:
            resp = client.post(
                f"/api/simulations/{sim_id}/config",
                headers=headers,
                json={**cfg, "bandwidth_mbps": bw},
            )
            assert resp.status_code == 200
            layout = resp.json()["snapshot"]["slot_layout"]
            assert layout["total_slots"] == exp_total
            assert layout["normal_slots"] == exp_normal
            assert layout["reserved_slots"] == exp_reserved
            assert layout["normal_mbps"] == exp_normal * 5
            assert layout["reserved_mbps"] == exp_reserved * 5


def test_emergency_walkthrough_reserved_access_and_all_busy_fallback():
    with TestClient(app) as client:
        sess = client.post("/api/demo/session").json()
        token = sess["token"]
        sim_id = sess["simulation_id"]
        headers = {"Authorization": f"Bearer {token}"}

        # 1. Reserved Emergency Access at 50 Mbps
        r1 = client.post(
            f"/api/simulations/{sim_id}/emergency/walkthrough",
            headers=headers,
            json={"scenario": "reserved_access", "bandwidth_mbps": 50},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert len(d1["stages"]) == 5
        assert d1["stages"][0]["pipeline_step"] == "buffer_full_normal"
        admitted_stage = d1["stages"][2]
        assert admitted_stage["pipeline_step"] == "reserved_slot"
        reserved_slots = [s for s in admitted_stage["snapshot"]["buffer_slots"] if s["reserved"] and s["occupied"]]
        assert len(reserved_slots) == 1
        assert reserved_slots[0]["packet_id"] == "P-EMG-01"

        # 2. All Slots Busy Fallback — evicts lowest-priority WAITING normal packet
        r2 = client.post(
            f"/api/simulations/{sim_id}/emergency/walkthrough",
            headers=headers,
            json={"scenario": "all_busy_fallback", "bandwidth_mbps": 50},
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert len(d2["stages"]) == 3
        final_snap = d2["stages"][-1]["snapshot"]
        assert final_snap["metrics"]["dropped"] >= 1


def test_no_victim_capacity_does_not_evict_emergency_or_invent_slots():
    cfg = SimConfig(bandwidth_mbps=25, workers=2, workload_size=40, seed=42)
    eng = SimulationEngine("sim-novictim", "owner-novictim", cfg)
    # 25 Mbps => 5 total slots: 4 normal, 1 reserved
    assert eng.slot_layout.normal_slots == 4
    assert eng.slot_layout.reserved_slots == 1

    # Fill all 5 slots directly with emergency packets (simulating extreme all-emergency saturation)
    from app.models import Packet

    for idx, slot in enumerate(eng._slots):
        p = Packet(
            id=f"P-EMG-{idx+1}",
            arrival=0,
            burst=4,
            remaining=4,
            priority=5,
            size_kb=256,
            deadline=20,
            type="hospital",
            owner="Unit-1",
            is_emergency=True,
            slot_id=slot.slot_id,
        )
        slot.occupied = True
        slot.packet_id = p.id
        slot.packet_priority = 5
        slot.packet_type = "hospital"
        slot.is_emergency = True
        eng._waiting_queue.append(p)
        eng._all_packets.append(p)

    # 6th emergency packet arrives when ALL slots already hold emergencies (no normal victim exists)
    p6 = Packet(
        id="P-EMG-6",
        arrival=0,
        burst=3,
        remaining=3,
        priority=5,
        size_kb=256,
        deadline=20,
        type="fire",
        owner="Unit-2",
        is_emergency=True,
    )
    events6 = []
    admitted6 = eng._admit_packet(p6, events6)
    assert admitted6 is False
    assert p6.status == "dropped"
    # Slot count stays strictly 5 (never invents extra slots)
    assert len(eng._slots) == 5
