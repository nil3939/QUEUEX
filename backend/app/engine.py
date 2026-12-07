from __future__ import annotations

import copy
import random
import threading
import uuid
from typing import Optional

from .asps_v3 import AspsV3Config, AspsV3Controller
from .banker import BankerController
from .emergency import EmergencyController
from .metrics import compute_fairness, compute_metrics
from .models import (
    BufferSlotState,
    GanttSegment,
    Packet,
    PolicyType,
    PresetType,
    RunMode,
    RunResultSummary,
    RunStatus,
    SimConfig,
    SimulationEvent,
    SimulationSnapshot,
    SlotLayout,
    WaitChartPoint,
    WaitForEdge,
    WorkerState,
)
from .policies import annotate_asps_scores, build_decision_explanation, select_packet, sort_queue_for_display
from .workload import clone_workload, derive_slot_layout, generate_emergency_walkthrough_workload, generate_live_packet, generate_workload


def _banglish_narration(events: list[SimulationEvent], policy: PolicyType) -> str:
    """Derive a concise one-line Banglish narration strictly from actual tick events."""
    if not events:
        return "System steady ache — next tick e packet arrival wait kortese."
    for ev in reversed(events):
        if ev.kind == "DEADLOCK":
            return f"Wait-for cycle dhora porse — system automatic recovery kore {ev.message}"
        if ev.kind == "EMERGENCY_ON":
            return f"Emergency packet {ev.packet_id or ''} ashche, system auto lane khule dise."
        if ev.kind == "EMERGENCY_OFF":
            return "Emergency lane 60 tick sesh hoye auto revoke hoye gese."
        if ev.kind == "BANKER":
            return "Banker check unsafe request ta hold kore dise."
        if ev.kind == "QUANTUM":
            return f"RR quantum sesh — packet {ev.packet_id or ''} queue-r tail e fire gese."
        if ev.kind == "DROP":
            return f"Buffer full hoye gese — packet {ev.packet_id or ''} ekhon drop hocche."
        if ev.kind == "MISS":
            return f"Packet {ev.packet_id or ''} deadline miss korse (tick {ev.tick})."
        if ev.kind == "PICK" and policy == "ASPS":
            if ev.payload.get("waited_ticks", 0) >= 15:
                return f"Low-priority packet {ev.packet_id or ''} onekkhon wait korlo, ASPS aging diye oke tule nilo."
            return f"ASPS score onujayi {ev.worker_id or 'worker'} packet {ev.packet_id or ''} pick korse."
        if ev.kind == "COMPLETE":
            return f"Packet {ev.packet_id or ''} safely complete hoyeche (tick {ev.tick})."
    return f"Tick {events[-1].tick}: {events[-1].message}"


class SimulationEngine:
    """Isolated per-simulation Operating Systems scheduling & synchronization engine.
    Uses real threading.Lock and threading.Semaphore for bounded buffer protection."""

    def __init__(
        self,
        simulation_id: str,
        owner_id: str,
        config: Optional[SimConfig] = None,
        shared_lab_session_id: Optional[str] = None,
        asps_v3_config: Optional[AspsV3Config] = None,
    ) -> None:
        self.simulation_id = simulation_id
        self.owner_id = owner_id
        self.shared_lab_session_id = shared_lab_session_id
        self.config: SimConfig = config or SimConfig()
        self.slot_layout: SlotLayout = derive_slot_layout(self.config.bandwidth_mbps)
        self.asps_v3 = AspsV3Controller(asps_v3_config)
        self._busy_worker_ticks: int = 0

        # Immutable source workload for deterministic replay
        self._source_workload: list[Packet] = generate_workload(
            self.config.seed,
            self.config.workload_size,
            self.config.users,
            self.config.preset,
        )

        # Real synchronization primitives
        self._buffer_lock = threading.Lock()
        self._free_slots_sem = threading.Semaphore(self.slot_layout.total_slots)
        self._ready_packets_sem = threading.Semaphore(0)

        # Run state
        self.run_id: str = str(uuid.uuid4())
        self.status: RunStatus = "idle"
        self.tick: int = 0
        self.seq: int = 0
        self.result_added: bool = False

        # Live collections
        self._pending_arrivals: list[Packet] = []
        self._all_packets: list[Packet] = []
        self._waiting_queue: list[Packet] = []
        self._slots: list[BufferSlotState] = []
        self._slot_packets: dict[str, Optional[Packet]] = {}
        self._workers: list[WorkerState] = []
        self._worker_packets: dict[str, Optional[Packet]] = {}
        self._gantt: list[GanttSegment] = []
        self._events: list[SimulationEvent] = []
        self._downside_events: list[SimulationEvent] = []
        self._wait_history: list[WaitChartPoint] = []
        self._admitted_trace: list[str] = []
        self._comparison_results: list[RunResultSummary] = []
        self._decisions: list[dict] = []

        # Live mode generator state
        self._live_rng = random.Random(self.config.seed)
        self._live_counter = 0

        # Sub-controllers
        self.emergency = EmergencyController(self.slot_layout.reserved_slots)
        self.banker = BankerController(
            total_worker_slots=self.config.workers + 1,
            total_buffer_slots=self.slot_layout.total_slots,
            worker_ids=self._build_worker_ids(self.config.workers),
        )

        self._reset_run_state(new_run_id=False)

    @staticmethod
    def _build_worker_ids(normal_workers: int) -> list[str]:
        return [f"W{i}" for i in range(1, normal_workers + 1)] + ["RW1"]

    @property
    def source_workload(self) -> list[Packet]:
        return clone_workload(self._source_workload)

    def _emit(
        self,
        kind: str,
        message: str,
        packet_id: Optional[str] = None,
        worker_id: Optional[str] = None,
        payload: Optional[dict] = None,
        tick_events: Optional[list[SimulationEvent]] = None,
    ) -> SimulationEvent:
        self.seq += 1
        ev = SimulationEvent(
            seq=self.seq,
            tick=self.tick,
            kind=kind,
            packet_id=packet_id,
            worker_id=worker_id,
            message=message,
            payload=payload or {},
        )
        self._events.append(ev)
        if kind in ("MISS", "DROP"):
            self._downside_events.insert(0, ev)
        if tick_events is not None:
            tick_events.append(ev)
        return ev

    def _init_slots_and_workers(self) -> None:
        self.slot_layout = derive_slot_layout(self.config.bandwidth_mbps)
        self._slots = []
        self._slot_packets = {}
        for i in range(self.slot_layout.total_slots):
            is_res = i < self.slot_layout.reserved_slots
            sid = f"S{i + 1}"
            self._slots.append(
                BufferSlotState(
                    slot_id=sid,
                    index=i,
                    reserved=is_res,
                    occupied=False,
                )
            )
            self._slot_packets[sid] = None

        self._workers = [
            WorkerState(worker_id=f"W{i}", is_reserved=False, state="Idle")
            for i in range(1, self.config.workers + 1)
        ]
        self._workers.append(
            WorkerState(worker_id="RW1", is_reserved=True, state="Standby")
        )
        self._worker_packets = {w.worker_id: None for w in self._workers}

        self._free_slots_sem = threading.Semaphore(self.slot_layout.total_slots)
        self._ready_packets_sem = threading.Semaphore(0)

    def _reset_run_state(self, new_run_id: bool = True) -> None:
        if new_run_id:
            self.run_id = str(uuid.uuid4())
        self.status = "idle"
        self.tick = 0
        self.result_added = False
        self._init_slots_and_workers()

        self._pending_arrivals = clone_workload(self._source_workload)
        self._all_packets = []
        self._waiting_queue = []
        self._gantt = []
        self._downside_events = []
        self._wait_history = []
        self._admitted_trace = []
        self._decisions = []
        self._live_rng = random.Random(self.config.seed + 101)
        self._live_counter = 0

        self.emergency.reset(self.slot_layout.reserved_slots)
        self.asps_v3.reset()
        self._busy_worker_ticks = 0
        self.banker.reset(
            total_worker_slots=self.config.workers + 1,
            total_buffer_slots=self.slot_layout.total_slots,
            worker_ids=self._build_worker_ids(self.config.workers),
        )

    def update_config(self, new_config: SimConfig) -> tuple[SimConfig, SlotLayout, bool]:
        """Update config. Regenerates workload and clears comparison rows ONLY if
        seed, users, workload_size, or preset changes. Changing policy alone preserves
        source workload and comparison rows."""
        workload_changed = (
            new_config.seed != self.config.seed
            or new_config.users != self.config.users
            or new_config.workload_size != self.config.workload_size
            or new_config.preset != self.config.preset
        )
        self.config = new_config
        self.slot_layout = derive_slot_layout(self.config.bandwidth_mbps)

        if workload_changed:
            self._source_workload = generate_workload(
                self.config.seed,
                self.config.workload_size,
                self.config.users,
                self.config.preset,
            )
            self._comparison_results = []

        self._reset_run_state(new_run_id=True)
        return self.config, self.slot_layout, workload_changed

    def apply_preset(self, preset: PresetType) -> SimConfig:
        base = self.config.model_copy()
        base.preset = preset
        base.mode = "replay"
        if preset == "normal":
            base.users = 10
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 40
            base.policy = "ASPS"
        elif preset == "heavy_flood":
            base.users = 25
            base.bandwidth_mbps = 25
            base.workers = 2
            base.workload_size = 50
        elif preset == "starvation":
            base.users = 15
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 40
            base.policy = "PRIORITY"
        elif preset == "emergency_drill":
            base.users = 12
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 40
            base.policy = "ASPS"
        elif preset == "mixed":
            base.users = 14
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 50
            base.policy = "ASPS_V3"
        elif preset == "deadline_stress":
            base.users = 16
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 50
            base.policy = "ASPS_V3"
        elif preset == "long_burst":
            base.users = 12
            base.bandwidth_mbps = 50
            base.workers = 2
            base.workload_size = 50
            base.policy = "ASPS_V3"
        self.update_config(base)
        return self.config

    def start(self, policy: Optional[PolicyType] = None, mode: Optional[RunMode] = None) -> None:
        if policy is not None and policy != self.config.policy:
            self.config = self.config.model_copy(update={"policy": policy})
        if mode is not None and mode != self.config.mode:
            self.config = self.config.model_copy(update={"mode": mode})
        self._reset_run_state(new_run_id=True)
        self.status = "running"

    def pause(self) -> None:
        if self.status == "running":
            self.status = "paused"

    def resume(self) -> None:
        if self.status == "paused":
            self.status = "running"

    def cancel(self) -> None:
        if self.status in ("running", "paused"):
            self.status = "cancelled"

    def reset(self) -> None:
        """Reset current run to tick zero using a fresh deep copy of the SAME source workload."""
        self._reset_run_state(new_run_id=True)

    def _find_free_slot(self, reserved: bool) -> Optional[BufferSlotState]:
        for slot in self._slots:
            if slot.reserved == reserved and not slot.occupied:
                return slot
        return None

    def _occupy_slot(self, slot: BufferSlotState, pkt: Packet) -> None:
        slot.occupied = True
        slot.packet_id = pkt.id
        slot.packet_priority = pkt.priority
        slot.packet_type = pkt.type
        slot.is_emergency = pkt.is_emergency
        slot.size_kb = pkt.size_kb
        self._slot_packets[slot.slot_id] = pkt
        pkt.slot_id = slot.slot_id
        self._free_slots_sem.acquire(blocking=False)

    def _release_slot(self, slot_id: Optional[str]) -> None:
        if not slot_id:
            return
        for slot in self._slots:
            if slot.slot_id == slot_id and slot.occupied:
                slot.occupied = False
                slot.packet_id = None
                slot.packet_priority = None
                slot.packet_type = None
                slot.is_emergency = False
                slot.size_kb = None
                self._slot_packets[slot.slot_id] = None
                self._free_slots_sem.release()
                return

    def _evict_lowest_priority_normal(self, emergency_pkt: Packet, tick_events: list[SimulationEvent]) -> Optional[BufferSlotState]:
        normal_waiting = [p for p in self._waiting_queue if not p.is_emergency and p.slot_id is not None]
        if not normal_waiting:
            return None
        # Evict lowest-priority normal WAITING packet (tie-break: latest arrival / highest remaining)
        victim = min(normal_waiting, key=lambda p: (p.priority, -p.arrival, p.id))
        victim_slot_id = victim.slot_id
        self._waiting_queue.remove(victim)
        self._ready_packets_sem.acquire(blocking=False)
        self._release_slot(victim_slot_id)
        victim.slot_id = None
        victim.status = "dropped"
        victim.drop_reason = f"Evicted for emergency packet {emergency_pkt.id}"
        self._emit(
            "DROP",
            f"Packet {victim.id} (P{victim.priority}) evicted to admit emergency {emergency_pkt.id}",
            packet_id=victim.id,
            payload={"reason": victim.drop_reason, "evicted_by": emergency_pkt.id},
            tick_events=tick_events,
        )
        for s in self._slots:
            if s.slot_id == victim_slot_id:
                return s
        return None

    def _admit_packet(self, pkt: Packet, tick_events: list[SimulationEvent]) -> bool:
        """Bounded buffer admission under real Lock + Semaphore."""
        with self._buffer_lock:
            is_emg = EmergencyController.is_eligible_emergency(pkt, self.tick)
            if is_emg:
                pkt.is_emergency = True
                slot = self._find_free_slot(reserved=True) or self._find_free_slot(reserved=False)
                if slot is None:
                    slot = self._evict_lowest_priority_normal(pkt, tick_events)
                if slot is None:
                    pkt.status = "dropped"
                    pkt.drop_reason = "All reserved and normal slots occupied by emergency packets"
                    self._emit(
                        "DROP",
                        f"Emergency packet {pkt.id} dropped — all slots occupied by emergency traffic",
                        packet_id=pkt.id,
                        payload={"reason": pkt.drop_reason},
                        tick_events=tick_events,
                    )
                    return False
                self._occupy_slot(slot, pkt)
                pkt.status = "waiting"
                self._waiting_queue.append(pkt)
                self._ready_packets_sem.release()
                self._admitted_trace.append(pkt.id)
                self._emit(
                    "ARRIVE",
                    f"Emergency packet {pkt.id} ({pkt.type}) admitted to {slot.slot_id}",
                    packet_id=pkt.id,
                    payload={"slot_id": slot.slot_id, "emergency": True, "type": pkt.type},
                    tick_events=tick_events,
                )
                return True

            # Normal packet: normal slots ONLY. Never waits if full.
            slot = self._find_free_slot(reserved=False)
            if slot is None:
                pkt.status = "dropped"
                pkt.drop_reason = "Normal buffer full"
                self._emit(
                    "DROP",
                    f"Packet {pkt.id} dropped immediately — normal buffer full ({self.slot_layout.normal_slots} normal slots)",
                    packet_id=pkt.id,
                    payload={"reason": pkt.drop_reason},
                    tick_events=tick_events,
                )
                return False

            self._occupy_slot(slot, pkt)
            pkt.status = "waiting"
            self._waiting_queue.append(pkt)
            self._ready_packets_sem.release()
            self._admitted_trace.append(pkt.id)
            self._emit(
                "ARRIVE",
                f"Packet {pkt.id} (P{pkt.priority}, burst={pkt.burst}) admitted to {slot.slot_id}",
                packet_id=pkt.id,
                payload={"slot_id": slot.slot_id, "priority": pkt.priority, "burst": pkt.burst},
                tick_events=tick_events,
            )
            return True

    def _record_gantt(self, worker: WorkerState, pkt: Packet) -> None:
        if (
            self._gantt
            and self._gantt[-1].worker_id == worker.worker_id
            and self._gantt[-1].packet_id == pkt.id
            and self._gantt[-1].end_tick == self.tick
        ):
            self._gantt[-1].end_tick = self.tick + 1
        else:
            # Check last segment for this specific worker
            for seg in reversed(self._gantt):
                if seg.worker_id == worker.worker_id:
                    if seg.packet_id == pkt.id and seg.end_tick == self.tick:
                        seg.end_tick = self.tick + 1
                        return
                    break
            self._gantt.append(
                GanttSegment(
                    worker_id=worker.worker_id,
                    packet_id=pkt.id,
                    start_tick=self.tick,
                    end_tick=self.tick + 1,
                    policy=self.config.policy,
                    is_emergency=pkt.is_emergency,
                    priority=pkt.priority,
                )
            )

    def inject_synthetic_wait_cycle_for_test(self, edges: list[WaitForEdge]) -> tuple[list[str], str]:
        """Backend test interface for Acceptance Test #7 (deadlock cycle detection & recovery).
        Never exposed as a UI trigger button."""
        tick_events: list[SimulationEvent] = []
        cycle = self.banker.build_wait_for_graph(explicit_edges=edges)
        if not cycle:
            return [], "No cycle detected"

        # Preempt lowest-priority running packet belonging to a cycle worker if any
        preempted_id: Optional[str] = None
        cycle_set = set(cycle)
        running_candidates: list[tuple[WorkerState, Packet]] = []
        for w in self._workers:
            pkt = self._worker_packets.get(w.worker_id)
            if w.worker_id in cycle_set and pkt is not None:
                running_candidates.append((w, pkt))

        if running_candidates:
            w_victim, pkt_victim = min(running_candidates, key=lambda pair: pair[1].priority)
            preempted_id = pkt_victim.id
            self._worker_packets[w_victim.worker_id] = None
            w_victim.state = "Standby" if w_victim.is_reserved else "Idle"
            w_victim.packet_id = None
            w_victim.remaining_ticks = 0
            w_victim.quantum_used = 0
            pkt_victim.status = "waiting"
            with self._buffer_lock:
                slot = self._find_free_slot(reserved=pkt_victim.is_emergency) or self._find_free_slot(reserved=False)
                if slot is not None:
                    self._occupy_slot(slot, pkt_victim)
                self._waiting_queue.append(pkt_victim)
                self._ready_packets_sem.release()

        recovery_msg = self.banker.recover_from_cycle(cycle, preempted_packet_id=preempted_id)
        self._emit(
            "DEADLOCK",
            recovery_msg,
            packet_id=preempted_id,
            payload={"cycle": cycle, "preempted_packet_id": preempted_id},
            tick_events=tick_events,
        )
        return cycle, recovery_msg

    def _step_arrivals_detect_expire(self, tick_events: list[SimulationEvent]) -> list[Packet]:
        """Stages 1-3 of tick order: ARRIVALS -> DETECT -> EXPIRE."""
        if self.status == "idle":
            self.status = "running"

        # 1. ARRIVALS
        arriving_now: list[Packet] = []
        if self.config.mode == "replay":
            still_pending: list[Packet] = []
            for p in self._pending_arrivals:
                if p.arrival <= self.tick:
                    arriving_now.append(p)
                else:
                    still_pending.append(p)
            self._pending_arrivals = still_pending
        else:
            pressure = min(0.95, 0.25 + (self.config.users / 30.0) * 0.70)
            count = 0
            if self._live_rng.random() < pressure:
                count += 1
            if self.config.users >= 18 and self._live_rng.random() < 0.45:
                count += 1
            for _ in range(count):
                self._live_counter += 1
                arriving_now.append(
                    generate_live_packet(self._live_rng, self._live_counter, self.tick, self.config.users)
                )

        for pkt in arriving_now:
            self._all_packets.append(pkt)
            self._admit_packet(pkt, tick_events)

        # 2. DETECT (automatic emergency lane activation)
        emg_events = self.emergency.detect_and_activate(arriving_now, self.tick)
        for kind, pkt in emg_events:
            self._emit(
                kind,
                f"Automatic emergency lane activated by {pkt.id} ({pkt.type}, owner={pkt.owner}, slack={pkt.deadline - self.tick})",
                packet_id=pkt.id,
                payload={"type": pkt.type, "owner": pkt.owner, "expires_at_tick": self.emergency.expires_at_tick},
                tick_events=tick_events,
            )

        # 3. EXPIRE (auto-revoke at 60 ticks from first activation)
        if self.emergency.check_expiry(self.tick):
            self._emit(
                "EMERGENCY_OFF",
                f"Emergency lane auto-revoked after 60 ticks at tick {self.tick}",
                payload={"tick": self.tick},
                tick_events=tick_events,
            )

        return arriving_now

    def step_tick(self, emit_snapshot: bool = True) -> Optional[SimulationSnapshot]:
        """Execute exactly one deterministic simulation tick in the required 7-step order:
        1. ARRIVALS -> 2. DETECT -> 3. EXPIRE -> 4. PICK -> 5. RUN -> 6. COMPLETE -> 7. EMIT/PERSIST.
        """
        tick_events: list[SimulationEvent] = []
        self._step_arrivals_detect_expire(tick_events)
        return self._step_pick_run_complete(tick_events, emit_snapshot=emit_snapshot)

    def _step_pick_run_complete(
        self,
        tick_events: list[SimulationEvent],
        emit_snapshot: bool = True,
    ) -> Optional[SimulationSnapshot]:

        # 4. PICK (Banker check + Wait-for graph + Reserved Worker + Normal Workers)
        busy_ids = {w.worker_id for w in self._workers if self._worker_packets.get(w.worker_id) is not None}
        occupied_count = sum(1 for s in self._slots if s.occupied)
        self.banker.sync_live_state(busy_ids, occupied_count)
        cycle = self.banker.build_wait_for_graph()
        if cycle:
            # Automatic cycle recovery
            recovery_msg = self.banker.recover_from_cycle(cycle)
            self._emit(
                "DEADLOCK",
                recovery_msg,
                payload={"cycle": cycle},
                tick_events=tick_events,
            )

        with self._buffer_lock:
            if self.config.policy == "ASPS":
                annotate_asps_scores(self._waiting_queue, self.tick)

            # 4a. Reserved Worker picks ONLY emergency packets when lane is active
            rw = self._workers[-1]
            if self._worker_packets[rw.worker_id] is None:
                emg_waiting = [p for p in self._waiting_queue if p.is_emergency]
                if self.emergency.active and emg_waiting:
                    chosen_emg = min(emg_waiting, key=lambda p: (p.deadline - self.tick, p.arrival, p.id))
                    granted, b_msg = self.banker.request_resources(rw.worker_id, {"worker_slot": 1, "buffer_slot": 0})
                    if granted:
                        self._waiting_queue.remove(chosen_emg)
                        self._ready_packets_sem.acquire(blocking=False)
                        self._release_slot(chosen_emg.slot_id)
                        chosen_emg.slot_id = None
                        if chosen_emg.start is None:
                            chosen_emg.start = self.tick
                        chosen_emg.status = "running"
                        chosen_emg.pick_reason = "Emergency Reserved Worker"
                        self._worker_packets[rw.worker_id] = chosen_emg
                        rw.state = "Active"
                        rw.packet_id = chosen_emg.id
                        rw.packet_priority = chosen_emg.priority
                        rw.packet_burst = chosen_emg.burst
                        rw.remaining_ticks = chosen_emg.remaining
                        rw.quantum_used = 0
                        rw.is_emergency = True
                        self._emit(
                            "PICK",
                            f"Reserved Worker RW1 picked emergency {chosen_emg.id} ({chosen_emg.type})",
                            packet_id=chosen_emg.id,
                            worker_id=rw.worker_id,
                            payload={"policy": "EMERGENCY", "waited_ticks": self.tick - chosen_emg.arrival},
                            tick_events=tick_events,
                        )
                    else:
                        self._emit("BANKER", b_msg, worker_id=rw.worker_id, tick_events=tick_events)
                else:
                    rw.state = "Standby"

            # 4b. Normal workers follow active policy (with emergency precedence if lane active)
            for w in self._workers[:-1]:
                if self._worker_packets[w.worker_id] is not None:
                    continue
                if not self._waiting_queue:
                    w.state = "Idle"
                    continue

                emg_waiting = [p for p in self._waiting_queue if p.is_emergency]
                if self.emergency.active and emg_waiting:
                    chosen = min(emg_waiting, key=lambda p: (p.deadline - self.tick, p.arrival, p.id))
                    reason = "Emergency lane precedence"
                elif self.config.policy == "ASPS_V3":
                    occ_ratio = occupied_count / max(1, self.slot_layout.total_slots)
                    chosen, reason = self.asps_v3.select_packet(
                        self._waiting_queue,
                        self.tick,
                        buffer_occupancy_ratio=occ_ratio,
                        emergency_active=self.emergency.active,
                    )
                else:
                    chosen, reason = select_packet(self._waiting_queue, self.config.policy, self.tick)

                if chosen is None:
                    continue

                granted, b_msg = self.banker.request_resources(w.worker_id, {"worker_slot": 1, "buffer_slot": 0})
                if not granted:
                    self._emit("BANKER", b_msg, packet_id=chosen.id, worker_id=w.worker_id, tick_events=tick_events)
                    continue

                decision_rec = build_decision_explanation(
                    queue_before_pick=list(self._waiting_queue),
                    policy=self.config.policy,
                    now=self.tick,
                    selected=chosen,
                    worker_id=w.worker_id,
                    reason=reason,
                    asps_v3_weights=self.asps_v3.weights if self.config.policy == "ASPS_V3" else None,
                )
                decision_rec["decision_id"] = len(self._decisions) + 1
                self._decisions.append(decision_rec)

                self._waiting_queue.remove(chosen)
                self._ready_packets_sem.acquire(blocking=False)
                self._release_slot(chosen.slot_id)
                chosen.slot_id = None
                if chosen.start is None:
                    chosen.start = self.tick
                chosen.status = "running"
                chosen.pick_reason = reason
                self._worker_packets[w.worker_id] = chosen
                w.state = "Busy"
                w.packet_id = chosen.id
                w.packet_priority = chosen.priority
                w.packet_burst = chosen.burst
                w.remaining_ticks = chosen.remaining
                w.quantum_used = 0
                w.is_emergency = chosen.is_emergency
                self.asps_v3.record_pick(chosen, self.tick)
                self._emit(
                    "PICK",
                    f"{w.worker_id} picked {chosen.id} via {reason}",
                    packet_id=chosen.id,
                    worker_id=w.worker_id,
                    payload={
                        "policy": self.config.policy,
                        "reason": reason,
                        "waited_ticks": self.tick - chosen.arrival,
                    },
                    tick_events=tick_events,
                )

        # 5. RUN (decrement remaining burst, RR quantum=4, safe boundary preemption)
        completed_workers: list[tuple[WorkerState, Packet]] = []
        for w in self._workers:
            pkt = self._worker_packets.get(w.worker_id)
            if pkt is None:
                continue

            self._busy_worker_ticks += 1
            self._record_gantt(w, pkt)
            pkt.remaining -= 1
            w.remaining_ticks = pkt.remaining
            w.quantum_used += 1

            if pkt.remaining <= 0:
                completed_workers.append((w, pkt))
            elif (
                self.config.policy == "RR"
                and not w.is_reserved
                and not pkt.is_emergency
                and w.quantum_used >= self.config.quantum
            ):
                # Requeue unfinished packet at tail preserving remaining work
                self._worker_packets[w.worker_id] = None
                w.state = "Idle"
                w.packet_id = None
                w.packet_priority = None
                w.packet_burst = None
                w.remaining_ticks = 0
                w.quantum_used = 0
                w.is_emergency = False
                pkt.status = "waiting"
                with self._buffer_lock:
                    slot = self._find_free_slot(reserved=False)
                    if slot is not None:
                        self._occupy_slot(slot, pkt)
                    self._waiting_queue.append(pkt)
                    self._ready_packets_sem.release()
                self._emit(
                    "QUANTUM",
                    f"RR quantum (4) expired for {pkt.id} on {w.worker_id} — requeued at tail (remaining={pkt.remaining})",
                    packet_id=pkt.id,
                    worker_id=w.worker_id,
                    payload={"remaining": pkt.remaining},
                    tick_events=tick_events,
                )
            elif (
                self.emergency.active
                and not w.is_reserved
                and not pkt.is_emergency
                and any(p.is_emergency for p in self._waiting_queue)
            ):
                # Safe tick-boundary preemption for emergency packet
                self._worker_packets[w.worker_id] = None
                w.state = "Idle"
                w.packet_id = None
                w.packet_priority = None
                w.packet_burst = None
                w.remaining_ticks = 0
                w.quantum_used = 0
                w.is_emergency = False
                pkt.status = "waiting"
                with self._buffer_lock:
                    slot = self._find_free_slot(reserved=False)
                    if slot is not None:
                        self._occupy_slot(slot, pkt)
                    self._waiting_queue.append(pkt)
                    self._ready_packets_sem.release()
                self._emit(
                    "PREEMPT",
                    f"Safe tick-boundary preemption of {pkt.id} on {w.worker_id} for emergency traffic (remaining={pkt.remaining})",
                    packet_id=pkt.id,
                    worker_id=w.worker_id,
                    payload={"remaining": pkt.remaining},
                    tick_events=tick_events,
                )

        # 6. COMPLETE
        for w, pkt in completed_workers:
            pkt.finish = self.tick + 1
            self._worker_packets[w.worker_id] = None
            w.state = "Standby" if w.is_reserved else "Idle"
            w.packet_id = None
            w.packet_priority = None
            w.packet_burst = None
            w.remaining_ticks = 0
            w.quantum_used = 0
            w.is_emergency = False

            if pkt.finish > pkt.deadline:
                pkt.status = "missed"
                self._emit(
                    "COMPLETE",
                    f"Packet {pkt.id} finished on {w.worker_id} at tick {pkt.finish} (late by {pkt.finish - pkt.deadline})",
                    packet_id=pkt.id,
                    worker_id=w.worker_id,
                    tick_events=tick_events,
                )
                self._emit(
                    "MISS",
                    f"Deadline missed for {pkt.id}: finished t={pkt.finish} > deadline t={pkt.deadline}",
                    packet_id=pkt.id,
                    worker_id=w.worker_id,
                    payload={"finish": pkt.finish, "deadline": pkt.deadline, "reason": f"Finished t={pkt.finish} > deadline {pkt.deadline}"},
                    tick_events=tick_events,
                )
            else:
                pkt.status = "completed"
                self._emit(
                    "COMPLETE",
                    f"Packet {pkt.id} completed on time on {w.worker_id} at tick {pkt.finish}",
                    packet_id=pkt.id,
                    worker_id=w.worker_id,
                    tick_events=tick_events,
                )

        # 7. EMIT / PERSIST
        self.tick += 1
        busy_after = {w.worker_id for w in self._workers if self._worker_packets.get(w.worker_id) is not None}
        occupied_after = sum(1 for s in self._slots if s.occupied)
        self.banker.clear_pending()
        self.banker.sync_live_state(busy_after, occupied_after)

        metrics = compute_metrics(self._all_packets, self._waiting_queue, self.tick)
        self._wait_history.append(WaitChartPoint(tick=self.tick, avg_wait=metrics.avg_wait))

        # Check replay completion
        if (
            self.config.mode == "replay"
            and not self._pending_arrivals
            and not self._waiting_queue
            and not busy_after
        ):
            self.status = "completed"

        if not emit_snapshot:
            return None
        return self.build_snapshot(tick_events=tick_events)

    def run_to_completion_instant(self, max_ticks: int = 5000) -> SimulationSnapshot:
        """Run replay mode to completion without sleep delays (for Auto Run & tests)."""
        if self.status == "idle":
            self.status = "running"
        ticks_done = 0
        while self.status == "running" and ticks_done < max_ticks:
            self.step_tick(emit_snapshot=False)
            ticks_done += 1
        return self.build_snapshot()

    def run_emergency_walkthrough(self, scenario: str = "reserved_access", bandwidth_mbps: int = 50) -> dict:
        """Execute a genuine deterministic Emergency Lane teaching walkthrough on this engine
        and return real stage-by-stage snapshots produced by the backend engine."""
        cfg = self.config.model_copy(
            update={
                "bandwidth_mbps": bandwidth_mbps,
                "workers": 2,
                "policy": "ASPS",
                "mode": "replay",
                "preset": "emergency_drill",
            }
        )
        self.config = cfg
        self._source_workload = generate_emergency_walkthrough_workload(
            scenario=scenario,
            bandwidth_mbps=bandwidth_mbps,
            workers=2,
        )
        self.reset()
        self.status = "running"

        stages: list[dict] = []
        n_norm = self.slot_layout.normal_slots
        n_res = self.slot_layout.reserved_slots

        if scenario == "reserved_access":
            # Tick 0: W1 & W2 pick P1, P2
            self.step_tick(emit_snapshot=False)
            # Tick 1: Normal slots fill 100% (n_norm/n_norm), reserved 0/n_res
            snap_s1 = self.step_tick(emit_snapshot=True)
            stages.append(
                {
                    "stage_number": 1,
                    "pipeline_step": "buffer_full_normal",
                    "title": "Stage 1 — Normal Traffic Fills Normal Capacity",
                    "summary": f"Normal capacity: {n_norm}/{n_norm} occupied. Reserved emergency capacity: 0/{n_res} occupied. No normal slot is available.",
                    "why": "Normal workers W1 & W2 are busy processing earlier packets, so arriving normal packets fill every normal virtual slot while locked EMG slots remain untouched.",
                    "next": "Next: Emergency packet P-EMG-01 (Hospital) arrives and is evaluated by the Emergency Detector.",
                    "snapshot": snap_s1.model_dump(),
                }
            )

            # Tick 2 Arrival + Detect (before PICK) so student clearly sees EMG-1 occupied while normal slots are 8/8!
            t2_events: list[SimulationEvent] = []
            self._step_arrivals_detect_expire(t2_events)
            snap_s2 = self.build_snapshot(tick_events=t2_events)
            stages.append(
                {
                    "stage_number": 2,
                    "pipeline_step": "detect",
                    "title": "Stage 2 — Emergency Packet Arrives & Detector Runs",
                    "summary": "P-EMG-01 (Hospital, deadline slack = 4 <= 5) meets both mandatory emergency conditions.",
                    "why": "Emergency rule: type ∈ {hospital, fire, police, emergency_search} AND (deadline - now <= 5). Both conditions passed in backend DETECT.",
                    "next": "Next: Normal pool is 100% full, so P-EMG-01 is admitted into protected EMG slot S1.",
                    "snapshot": snap_s2.model_dump(),
                }
            )
            stages.append(
                {
                    "stage_number": 3,
                    "pipeline_step": "reserved_slot",
                    "title": "Stage 3 — System Allocates Reserved Emergency Capacity",
                    "summary": (
                        f"Emergency packet P-EMG-01 admitted to S1 (EMG-1): Reserved pool 1/{n_res} occupied while Normal pool stays {n_norm}/{n_norm} full "
                        f"({self.slot_layout.normal_mbps} Mbps Normal + 5 Mbps EMG = {self.slot_layout.normal_mbps + 5} Mbps virtual capacity allocated)."
                    ),
                    "why": "QueueX preallocated reserved EMG slots that normal packets can never enter, so P-EMG-01 is admitted instead of dropped.",
                    "next": "Next: Reserved Worker RW1 picks P-EMG-01 from S1 and begins processing.",
                    "snapshot": snap_s2.model_dump(),
                }
            )

            # Tick 2 Pick + Run
            snap_s4a = self._step_pick_run_complete(t2_events, emit_snapshot=True)
            stages.append(
                {
                    "stage_number": 4,
                    "pipeline_step": "worker_active",
                    "title": "Stage 4 — Reserved Worker Processes P-EMG-01",
                    "summary": "Reserved Worker RW1 changed from Standby to Active and is processing P-EMG-01 while W1 & W2 continue normal traffic.",
                    "why": "RW1 is dedicated exclusively to emergency traffic during an active lane, freeing normal slots/workers from interference.",
                    "next": "Next: P-EMG-01 completes and releases its reserved resource; RW1 returns to Standby.",
                    "snapshot": snap_s4a.model_dump(),
                }
            )

            # Tick 3 completes P-EMG-01
            snap_s4b = self.step_tick(emit_snapshot=True)
            stages.append(
                {
                    "stage_number": 5,
                    "pipeline_step": "delivered",
                    "title": "Stage 5 — Simulated Delivery Complete & Slot Released",
                    "summary": "P-EMG-01 completed within deadline. Reserved capacity released and Reserved Worker RW1 returned to Standby.",
                    "why": "Preallocated emergency capacity protected critical delivery without inventing unlimited bandwidth.",
                    "next": "Walkthrough complete — explore the event log or try All Slots Busy Fallback.",
                    "snapshot": snap_s4b.model_dump(),
                }
            )
            # Finish remaining normal packets cleanly so engine ends in completed state
            self.run_to_completion_instant()
        else:
            # Scenario 2: all_busy_fallback
            self.step_tick(emit_snapshot=False)  # Tick 0: P1, P2 on W1, W2
            self.step_tick(emit_snapshot=False)  # Tick 1: Normal slots full + P-EMG-01 on RW1
            snap_full = self.step_tick(emit_snapshot=True)  # Tick 2: Reserved EMG slots ALSO full!
            stages.append(
                {
                    "stage_number": 1,
                    "pipeline_step": "all_slots_busy",
                    "title": "Stage 1 — All Normal & Reserved Slots Are Occupied",
                    "summary": f"Normal slots: {n_norm}/{n_norm} occupied. Reserved EMG slots: {n_res}/{n_res} occupied. All workers (W1, W2, RW1) are Busy.",
                    "why": "Multiple concurrent emergencies filled the reserved emergency pool while normal traffic saturated the normal pool.",
                    "next": f"Next: Another eligible emergency packet (P-EMG-{n_res + 2:02d}) arrives — fallback eviction is required.",
                    "snapshot": snap_full.model_dump(),
                }
            )

            # Tick 3 Arrival + Detect triggers eviction of lowest-priority WAITING normal packet
            t3_events: list[SimulationEvent] = []
            self._step_arrivals_detect_expire(t3_events)
            snap_evict = self.build_snapshot(tick_events=t3_events)
            drop_ev = next((e for e in t3_events if e.kind == "DROP"), None)
            stages.append(
                {
                    "stage_number": 2,
                    "pipeline_step": "fallback_eviction",
                    "title": "Stage 2 — Emergency Fallback Evicts Lowest-Priority Waiting Normal Packet",
                    "summary": drop_ev.message if drop_ev else "Lowest-priority waiting normal packet evicted and DROP event recorded.",
                    "why": "QueueX never overwrites silently, never evicts another emergency packet, and never evicts a running packet — only the lowest-priority WAITING normal packet is evicted with a logged DROP.",
                    "next": "Next: Freed slot is assigned to the new emergency packet and workers finish queued jobs.",
                    "snapshot": snap_evict.model_dump(),
                }
            )
            self._step_pick_run_complete(t3_events, emit_snapshot=False)
            snap_done = self.run_to_completion_instant()
            stages.append(
                {
                    "stage_number": 3,
                    "pipeline_step": "delivered",
                    "title": "Stage 3 — Fallback Processing & Audit Complete",
                    "summary": f"All admitted emergency packets completed ({snap_done.metrics.completed} total completed, {snap_done.metrics.dropped} explicit DROP logged).",
                    "why": "Emergency fallback respected strict safety bounds without fabricating infinite buffer slots.",
                    "next": "Inspect the Downside Events or Packet Trace tab to verify the exact DROP and ARRIVE events.",
                    "snapshot": snap_done.model_dump(),
                }
            )

        return {
            "scenario": scenario,
            "bandwidth_mbps": bandwidth_mbps,
            "slot_layout": self.slot_layout.model_dump(),
            "stages": stages,
        }

    def add_current_result(self) -> RunResultSummary:
        if self.config.mode != "replay":
            raise ValueError("Live Simulation runs cannot be added to the comparison table.")
        if self.status != "completed":
            raise ValueError("Run must be completed before adding its result.")
        if self.result_added:
            raise ValueError("This completed run has already been added to comparison results.")

        metrics = compute_metrics(self._all_packets, self._waiting_queue, self.tick)
        row = RunResultSummary(
            id=str(uuid.uuid4()),
            run_id=self.run_id,
            simulation_id=self.simulation_id,
            policy=self.config.policy,
            mode="replay",
            completed=metrics.completed,
            avg_wait=metrics.avg_wait,
            deadline_miss=metrics.deadline_miss,
            dropped=metrics.dropped,
            combined_score=metrics.combined_score,
            repetitions=1,
        )
        self._comparison_results.append(row)
        self.result_added = True
        return row

    def get_results(self) -> list[RunResultSummary]:
        return list(self._comparison_results)

    def set_autorun_results(self, rows: list[RunResultSummary]) -> None:
        self._comparison_results = list(rows)

    def get_events_after(self, last_seq: int = 0, limit: int = 500) -> list[SimulationEvent]:
        return [e for e in self._events if e.seq > last_seq][:limit]

    def get_all_events(self) -> list[SimulationEvent]:
        return list(self._events)

    def get_admitted_trace(self) -> list[str]:
        return list(self._admitted_trace)

    def get_decisions(self, packet_id: Optional[str] = None, limit: int = 200) -> list[dict]:
        items = self._decisions
        if packet_id:
            items = [d for d in items if d["selected_packet_id"] == packet_id or any(c["packet_id"] == packet_id for c in d["candidates"])]
        return list(items[-limit:])

    def get_packet_traces(
        self,
        search: str = "",
        priority: Optional[int] = None,
        status_filter: Optional[str] = None,
        worker_id: Optional[str] = None,
        emergency_only: bool = False,
        dropped_only: bool = False,
        missed_only: bool = False,
    ) -> list[dict]:
        """Assemble factual per-packet lifecycle traces strictly from recorded events,
        decisions, and Gantt segments. Never fabricates missing historical events."""
        events_by_pkt: dict[str, list[SimulationEvent]] = {}
        for ev in self._events:
            if ev.packet_id:
                events_by_pkt.setdefault(ev.packet_id, []).append(ev)

        decisions_by_pkt: dict[str, list[dict]] = {}
        for dec in self._decisions:
            decisions_by_pkt.setdefault(dec["selected_packet_id"], []).append(dec)

        gantt_by_pkt: dict[str, list[GanttSegment]] = {}
        for seg in self._gantt:
            gantt_by_pkt.setdefault(seg.packet_id, []).append(seg)

        traces: list[dict] = []
        for pkt in self._all_packets:
            if search and search.lower() not in pkt.id.lower() and search.lower() not in pkt.owner.lower():
                continue
            if priority is not None and pkt.priority != priority:
                continue
            if status_filter and pkt.status != status_filter:
                continue
            if emergency_only and not pkt.is_emergency:
                continue
            if dropped_only and pkt.status != "dropped":
                continue
            if missed_only and pkt.status != "missed":
                continue

            pkt_events = events_by_pkt.get(pkt.id, [])
            pkt_segs = gantt_by_pkt.get(pkt.id, [])
            workers_used = []
            for s in pkt_segs:
                if s.worker_id not in workers_used:
                    workers_used.append(s.worker_id)
            if worker_id and worker_id not in workers_used:
                continue

            requeue_count = sum(1 for e in pkt_events if e.kind in ("QUANTUM", "PREEMPT"))
            admitted = any(e.kind == "ARRIVE" for e in pkt_events)
            waiting_time = (pkt.start - pkt.arrival) if pkt.start is not None else (
                (self.tick - pkt.arrival) if pkt.status == "waiting" else None
            )
            turnaround_time = (pkt.finish - pkt.arrival) if pkt.finish is not None else None

            timeline: list[dict] = [
                {
                    "stage": "Generated",
                    "tick": pkt.arrival,
                    "seq": 0,
                    "kind": "GENERATED",
                    "worker_id": None,
                    "message": f"Packet {pkt.id} generated (P{pkt.priority}, burst={pkt.burst}, deadline={pkt.deadline}, type={pkt.type}, owner={pkt.owner})",
                }
            ]
            for ev in pkt_events:
                stage_map = {
                    "ARRIVE": "Buffer Admitted & Queued",
                    "EMERGENCY_ON": "Emergency Lane Activated",
                    "PICK": "Selected & Assigned to Worker",
                    "QUANTUM": "RR Quantum Requeued",
                    "PREEMPT": "Emergency Preempted",
                    "COMPLETE": "Processing Completed",
                    "MISS": "Deadline Missed",
                    "DROP": "Dropped",
                }
                timeline.append(
                    {
                        "stage": stage_map.get(ev.kind, ev.kind),
                        "tick": ev.tick,
                        "seq": ev.seq,
                        "kind": ev.kind,
                        "worker_id": ev.worker_id,
                        "message": ev.message,
                    }
                )

            drop_or_miss_reason = pkt.drop_reason
            if not drop_or_miss_reason and pkt.status == "missed" and pkt.finish is not None:
                drop_or_miss_reason = f"Finished at tick {pkt.finish} > deadline {pkt.deadline}"

            traces.append(
                {
                    "packet_id": pkt.id,
                    "type": pkt.type,
                    "owner": pkt.owner,
                    "priority": pkt.priority,
                    "arrival": pkt.arrival,
                    "burst": pkt.burst,
                    "remaining": pkt.remaining,
                    "deadline": pkt.deadline,
                    "size_kb": pkt.size_kb,
                    "is_emergency": pkt.is_emergency,
                    "start": pkt.start,
                    "finish": pkt.finish,
                    "waiting_time": waiting_time,
                    "turnaround_time": turnaround_time,
                    "worker_history": workers_used,
                    "buffer_admitted": admitted,
                    "requeue_count": requeue_count,
                    "status": pkt.status,
                    "drop_or_miss_reason": drop_or_miss_reason,
                    "decisions": decisions_by_pkt.get(pkt.id, []),
                    "gantt_segments": [s.model_dump() for s in pkt_segs],
                    "timeline": timeline,
                }
            )
        return traces

    def trigger_manual_emergency(self, token: str, actor_label: str) -> bool:
        ok = self.emergency.activate_manual_override(token, self.tick, actor_label)
        if ok:
            self._emit(
                "EMERGENCY_ON",
                f"Admin manual emergency lane override activated by {actor_label} (token verified)",
                payload={"manual_override": True, "actor": actor_label},
            )
        else:
            self._emit(
                "DENY",
                f"Invalid emergency override token submitted by {actor_label}",
                payload={"action": "Trigger emergency manually", "actor": actor_label},
            )
        return ok

    def revoke_emergency_early(self, actor_label: str) -> bool:
        ok = self.emergency.revoke_early()
        if ok:
            self._emit(
                "EMERGENCY_OFF",
                f"Emergency lane manually revoked early by {actor_label}",
                payload={"actor": actor_label},
            )
        return ok

    def record_deny_event(self, actor_label: str, action: str, reason: str) -> SimulationEvent:
        return self._emit(
            "DENY",
            f"Denied '{action}' for {actor_label}: {reason}",
            payload={"actor": actor_label, "action": action, "reason": reason},
        )

    def build_snapshot(self, tick_events: Optional[list[SimulationEvent]] = None) -> SimulationSnapshot:
        metrics = compute_metrics(self._all_packets, self._waiting_queue, self.tick)
        fairness = compute_fairness(self._waiting_queue, self.tick)
        if self.config.policy == "ASPS_V3" and self._waiting_queue:
            avg_b = sum(p.remaining for p in self._waiting_queue) / len(self._waiting_queue)
            for p in self._waiting_queue:
                sc, bd = self.asps_v3.compute_packet_score(p, self.tick, queue_avg_burst=avg_b)
                p.asps_score = sc
                p.asps_breakdown = bd
        display_queue = sort_queue_for_display(self._waiting_queue, self.config.policy, self.tick)
        reserved_used = sum(1 for s in self._slots if s.reserved and s.occupied)
        rw_state = self._workers[-1].state if self._workers else "Standby"
        emg_snap = self.emergency.snapshot(self.tick, reserved_used, rw_state)
        recent_ev = tick_events if tick_events is not None else self._events[-5:]

        return SimulationSnapshot(
            simulation_id=self.simulation_id,
            run_id=self.run_id,
            owner_id=self.owner_id,
            shared_lab_session_id=self.shared_lab_session_id,
            seq=self.seq,
            tick=self.tick,
            status=self.status,
            config=self.config,
            slot_layout=self.slot_layout,
            buffer_slots=[copy.deepcopy(s) for s in self._slots],
            waiting_queue=[copy.deepcopy(p) for p in display_queue],
            workers=[copy.deepcopy(w) for w in self._workers],
            gantt=[copy.deepcopy(g) for g in self._gantt[-250:]],
            metrics=metrics,
            fairness=fairness,
            emergency=emg_snap,
            banker=self.banker.snapshot(),
            wait_history=list(self._wait_history[-120:]),
            downside_events=list(self._downside_events[:100]),
            events=list(tick_events or []),
            can_add_result=(
                self.config.mode == "replay"
                and self.status == "completed"
                and not self.result_added
            ),
            result_added=self.result_added,
            narration=_banglish_narration(recent_ev, self.config.policy),
            admitted_trace_count=len(self._admitted_trace),
            asps_v3_telemetry=self.asps_v3.build_telemetry(self._all_packets, self._waiting_queue, self.tick),
            recent_decisions=list(self._decisions[-25:]),
        )
