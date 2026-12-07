from __future__ import annotations

import copy
import random
from typing import Optional

from .models import Packet, PacketType, PresetType, SlotLayout

EMERGENCY_POOL: list[PacketType] = ["hospital", "fire", "police", "emergency_search"]


def derive_slot_layout(bandwidth_mbps: int) -> SlotLayout:
    total_slots = bandwidth_mbps // 5
    reserved_slots = max(1, round(0.20 * total_slots))
    normal_slots = total_slots - reserved_slots
    reserved_percent = round((reserved_slots / total_slots) * 100) if total_slots else 0
    normal_mbps = normal_slots * 5
    reserved_mbps = reserved_slots * 5
    formula_text = (
        f"{bandwidth_mbps} Mbps ÷ 5 = {total_slots} slots "
        f"({normal_slots} Normal = {normal_mbps} Mbps, {reserved_slots} EMG = {reserved_mbps} Mbps)"
    )
    return SlotLayout(
        bandwidth_mbps=bandwidth_mbps,
        total_slots=total_slots,
        reserved_slots=reserved_slots,
        normal_slots=normal_slots,
        reserved_percent=reserved_percent,
        normal_mbps=normal_mbps,
        reserved_mbps=reserved_mbps,
        mbps_per_slot=5,
        formula_text=formula_text,
    )


def _generate_starvation_workload(seed: int, size: int, users: int) -> list[Packet]:
    """Deterministic workload engineered to demonstrate starvation under PRIORITY
    and aging rescue under ASPS on the exact same source workload."""
    rng = random.Random(seed)
    packets: list[Packet] = []
    # Early low-priority longer-burst packets (burst=4)
    for i in range(1, 5):
        arrival = i - 1
        burst = 4
        deadline = arrival + burst + 10
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=arrival,
                burst=burst,
                remaining=burst,
                priority=1,
                size_kb=rng.randint(600, 1400),
                deadline=deadline,
                type="normal",
                owner=f"U{((i - 1) % users) + 1}",
                is_emergency=False,
            )
        )

    # Sustained stream of priority-5 packets arriving frequently
    now = 1
    for i in range(5, size + 1):
        gap = rng.choices([1, 2], weights=[65, 35])[0]
        now += gap
        burst = rng.randint(4, 5)
        priority = 5 if i <= min(size, 32) else rng.randint(4, 5)
        slack = rng.randint(6, 12)
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=rng.randint(128, 1200),
                deadline=now + burst + slack,
                type="normal",
                owner=f"U{rng.randint(1, users)}",
                is_emergency=False,
            )
        )
    return packets


def _generate_emergency_drill_workload(seed: int, size: int, users: int) -> list[Packet]:
    """Deterministic workload with hospital/fire/police packets whose slack at arrival
    satisfies (deadline - arrival <= 5) so automatic DETECT triggers the emergency lane.
    Note: is_emergency is ALWAYS False in the generator."""
    rng = random.Random(seed)
    packets: list[Packet] = []
    now = 0
    for i in range(1, size + 1):
        if i > 1:
            now += rng.choices([0, 1, 2], weights=[35, 45, 20])[0]
        is_emg_candidate = (i in {3, 7, 12, 18, 25, 31}) or (rng.random() < 0.18)
        if is_emg_candidate:
            ptype: PacketType = rng.choice(["hospital", "fire", "police", "emergency_search"])
            burst = rng.randint(1, 3)
            # Ensure deadline - arrival <= 5 so DETECT triggers at arrival
            slack = rng.randint(1, max(1, 5 - burst))
            priority = rng.randint(4, 5)
        else:
            ptype = "normal"
            burst = rng.randint(1, 5)
            slack = rng.randint(3, 10)
            priority = rng.randint(1, 5)
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=rng.randint(64, 1500),
                deadline=now + burst + slack,
                type=ptype,
                owner=f"U{rng.randint(1, users)}",
                is_emergency=False,
            )
        )
    return packets


def _generate_mixed_workload(seed: int, size: int, users: int) -> list[Packet]:
    """Mixed realistic traffic: varied bursts (1-5), priorities (1-5), tight & loose deadlines,
    and ~15% emergency-type candidates."""
    rng = random.Random(seed)
    packets: list[Packet] = []
    now = 0
    for i in range(1, size + 1):
        if i > 1:
            now += rng.choices([0, 1, 2], weights=[42, 43, 15])[0]
        r = rng.random()
        if r < 0.14:
            ptype: PacketType = rng.choice(EMERGENCY_POOL)
            burst = rng.randint(1, 3)
            slack = rng.randint(1, 3)
            priority = rng.randint(4, 5)
        elif r < 0.45:
            ptype = "normal"
            burst = rng.randint(1, 3)
            slack = rng.randint(2, 5)
            priority = rng.randint(2, 5)
        else:
            ptype = "normal"
            burst = rng.randint(3, 5)
            slack = rng.randint(4, 10)
            priority = rng.randint(1, 4)
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=rng.randint(64, 1500),
                deadline=now + burst + slack,
                type=ptype,
                owner=f"U{rng.randint(1, users)}",
                is_emergency=False,
            )
        )
    return packets


def _generate_deadline_stress_workload(seed: int, size: int, users: int) -> list[Packet]:
    """Tight deadline-sensitive workload with varied slack (1-5 ticks) and moderate congestion."""
    rng = random.Random(seed)
    packets: list[Packet] = []
    now = 0
    for i in range(1, size + 1):
        if i > 1:
            now += rng.choices([0, 1, 2], weights=[48, 42, 10])[0]
        burst = rng.randint(1, 4)
        priority = rng.randint(1, 5)
        ptype: PacketType = rng.choice(EMERGENCY_POOL) if rng.random() < 0.10 else "normal"
        slack = rng.randint(1, 4)
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=rng.randint(128, 1400),
                deadline=now + burst + slack,
                type=ptype,
                owner=f"U{rng.randint(1, users)}",
                is_emergency=False,
            )
        )
    return packets


def _generate_long_burst_workload(seed: int, size: int, users: int) -> list[Packet]:
    """Long-burst heavy workload (mostly burst 4-5 interspersed with short burst 1-2 packets)."""
    rng = random.Random(seed)
    packets: list[Packet] = []
    now = 0
    for i in range(1, size + 1):
        if i > 1:
            now += rng.choices([0, 1, 2], weights=[30, 50, 20])[0]
        burst = rng.choices([1, 2, 4, 5], weights=[15, 15, 35, 35])[0]
        priority = rng.randint(1, 5)
        slack = rng.randint(4, 10)
        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=rng.randint(512, 1500),
                deadline=now + burst + slack,
                type="normal",
                owner=f"U{rng.randint(1, users)}",
                is_emergency=False,
            )
        )
    return packets


def generate_workload(
    seed: int,
    size: int,
    users: int,
    preset: Optional[PresetType] = None,
) -> list[Packet]:
    """Deterministically generate a packet workload using random.Random(seed).
    is_emergency is NEVER set here; the engine's DETECT stage evaluates emergency rules."""
    if preset == "starvation":
        return _generate_starvation_workload(seed, size, users)
    if preset == "emergency_drill":
        return _generate_emergency_drill_workload(seed, size, users)
    if preset == "mixed":
        return _generate_mixed_workload(seed, size, users)
    if preset == "deadline_stress":
        return _generate_deadline_stress_workload(seed, size, users)
    if preset == "long_burst":
        return _generate_long_burst_workload(seed, size, users)

    rng = random.Random(seed)
    packets: list[Packet] = []
    now = 0

    for i in range(1, size + 1):
        if i > 1:
            if users >= 20:
                gap = rng.choices([0, 1, 2], weights=[58, 37, 5])[0]
            elif users >= 12:
                gap = rng.choices([0, 1, 2], weights=[40, 40, 20])[0]
            else:
                gap = rng.randint(0, 2)
            now += gap

        burst = rng.randint(1, 5)
        priority = rng.randint(1, 5)
        size_kb = rng.randint(64, 1500)

        if rng.random() < 0.85:
            ptype: PacketType = "normal"
            slack = rng.randint(3, 10)
        else:
            ptype = rng.choice(EMERGENCY_POOL)
            slack = rng.randint(1, 3)

        deadline = now + burst + slack
        owner = f"U{rng.randint(1, users)}"

        packets.append(
            Packet(
                id=f"P{i}",
                arrival=now,
                burst=burst,
                remaining=burst,
                priority=priority,
                size_kb=size_kb,
                deadline=deadline,
                type=ptype,
                owner=owner,
                is_emergency=False,
            )
        )

    return packets


def generate_live_packet(rng: random.Random, packet_num: int, now: int, users: int) -> Packet:
    burst = rng.randint(1, 5)
    priority = rng.randint(1, 5)
    size_kb = rng.randint(64, 1500)
    if rng.random() < 0.85:
        ptype: PacketType = "normal"
        slack = rng.randint(3, 10)
    else:
        ptype = rng.choice(EMERGENCY_POOL)
        slack = rng.randint(1, 3)
    return Packet(
        id=f"P{packet_num}",
        arrival=now,
        burst=burst,
        remaining=burst,
        priority=priority,
        size_kb=size_kb,
        deadline=now + burst + slack,
        type=ptype,
        owner=f"U{rng.randint(1, users)}",
        is_emergency=False,
    )


def clone_workload(source: list[Packet]) -> list[Packet]:
    return [copy.deepcopy(p) for p in source]


def generate_emergency_walkthrough_workload(
    scenario: str,
    bandwidth_mbps: int = 50,
    workers: int = 2,
) -> list[Packet]:
    """Deterministic teaching workloads executed by the real SimulationEngine for the
    Emergency Lane — Priority Network Allocation walkthrough.
    Note: is_emergency is ALWAYS False here; the backend DETECT stage sets it."""
    layout = derive_slot_layout(bandwidth_mbps)
    n_norm = layout.normal_slots
    n_res = layout.reserved_slots
    pkts: list[Packet] = []

    # Tick 0: keep all normal workers busy for 5 ticks so arriving Tick 1 packets queue in buffer slots
    for i in range(1, workers + 1):
        pkts.append(
            Packet(
                id=f"P{i}",
                arrival=0,
                burst=5,
                remaining=5,
                priority=3,
                size_kb=900,
                deadline=18,
                type="normal",
                owner=f"U{i}",
                is_emergency=False,
            )
        )

    # Tick 1: fill ALL normal slots (n_norm/n_norm occupied)
    for j in range(1, n_norm + 1):
        idx = workers + j
        prio = 1 if j == 1 else ((j % 3) + 2)
        pkts.append(
            Packet(
                id=f"P{idx}",
                arrival=1,
                burst=4,
                remaining=4,
                priority=prio,
                size_kb=750,
                deadline=20,
                type="normal",
                owner=f"U{(j % 8) + 1}",
                is_emergency=False,
            )
        )

    if scenario == "reserved_access":
        # Tick 2: eligible emergency packet arrives while all normal slots are 100% occupied
        pkts.append(
            Packet(
                id="P-EMG-01",
                arrival=2,
                burst=2,
                remaining=2,
                priority=5,
                size_kb=420,
                deadline=6,  # deadline - now at t=2 is 4 <= 5
                type="hospital",
                owner="Ambulance-1",
                is_emergency=False,
            )
        )
        return pkts

    # Scenario 2: all_busy_fallback — fill reserved slots too, then trigger lowest-priority normal eviction
    # Tick 1: one emergency packet activates RW1 for 5 ticks
    pkts.append(
        Packet(
            id="P-EMG-01",
            arrival=1,
            burst=5,
            remaining=5,
            priority=5,
            size_kb=450,
            deadline=6,
            type="hospital",
            owner="Ambulance-1",
            is_emergency=False,
        )
    )
    # Tick 2: fill all n_res reserved emergency slots while RW1 and normal workers remain busy
    emg_types: list[PacketType] = ["fire", "police", "emergency_search", "hospital"]
    for r in range(1, n_res + 1):
        pkts.append(
            Packet(
                id=f"P-EMG-{r + 1:02d}",
                arrival=2,
                burst=3,
                remaining=3,
                priority=5,
                size_kb=500,
                deadline=7,  # deadline - now at t=2 is 5 <= 5
                type=emg_types[(r - 1) % len(emg_types)],
                owner=f"Dispatch-{r}",
                is_emergency=False,
            )
        )
    # Tick 3: another emergency arrives when BOTH normal (n_norm/n_norm) and reserved (n_res/n_res) are full!
    pkts.append(
        Packet(
            id=f"P-EMG-{n_res + 2:02d}",
            arrival=3,
            burst=2,
            remaining=2,
            priority=5,
            size_kb=380,
            deadline=7,  # deadline - now at t=3 is 4 <= 5
            type="emergency_search",
            owner="Rescue-Unit",
            is_emergency=False,
        )
    )
    return pkts
