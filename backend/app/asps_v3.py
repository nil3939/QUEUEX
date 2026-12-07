from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Literal, Optional

from .models import Packet

WorkloadRegime = Literal[
    "mixed",
    "emergency_heavy",
    "deadline_sensitive",
    "heavy_traffic",
    "long_burst",
    "starvation_prone",
]


@dataclass
class AspsV3Config:
    """Configurable parameters and ablation toggles for ASPS v3."""

    # Urgency curve exponent (>1 sharpens urgency near deadline)
    urgency_gamma: float = 1.6
    # Infeasible deadline attenuation factor (0..1) so doomed packets do not cause domino misses
    infeasible_urgency_score: float = 18.0
    # Aging ramp parameters
    aging_base_rate: float = 4.5
    aging_warning_ticks: int = 12
    aging_boost_rate: float = 8.0
    # Starvation guard threshold (Fairness Controller)
    starvation_guard_ticks: int = 18
    # EMA smoothing factor for weight adaptation (prevents oscillations)
    weight_ema_alpha: float = 0.25
    # Minimum aging weight floor to preserve starvation prevention guarantee
    min_aging_weight: float = 0.12
    # Priority policy multiplier for emergency packets
    emergency_priority_bonus: float = 20.0
    # Ablation flags (all False for full ASPS v3)
    disable_dynamic_weights: bool = False
    disable_aging: bool = False
    disable_urgency: bool = False
    disable_burst: bool = False
    disable_fairness_controller: bool = False


# Target weight profiles (wP, wU, wA, wB) — all non-negative, sum strictly to 1.0,
# all preserve wA >= 0.12 starvation-prevention floor.
# Calibrated on separate training workloads (seeds 100-119), never final test seeds.
REGIME_TARGET_WEIGHTS: dict[WorkloadRegime, dict[str, float]] = {
    "mixed": {"P": 0.12, "U": 0.36, "A": 0.18, "B": 0.34},
    "emergency_heavy": {"P": 0.24, "U": 0.36, "A": 0.16, "B": 0.24},
    "deadline_sensitive": {"P": 0.10, "U": 0.48, "A": 0.16, "B": 0.26},
    "heavy_traffic": {"P": 0.10, "U": 0.34, "A": 0.18, "B": 0.38},
    "long_burst": {"P": 0.12, "U": 0.34, "A": 0.26, "B": 0.28},
    "starvation_prone": {"P": 0.08, "U": 0.26, "A": 0.44, "B": 0.22},
}


def _normalize_weights(w: dict[str, float], min_aging: float = 0.12, disable_aging: bool = False) -> dict[str, float]:
    clamped = {k: max(0.0, float(v)) for k, v in w.items()}
    if not disable_aging and clamped["A"] < min_aging:
        clamped["A"] = min_aging
    total = sum(clamped.values())
    if total <= 0.0:
        return {"P": 0.25, "U": 0.25, "A": 0.25, "B": 0.25}
    norm = {k: round(v / total, 4) for k, v in clamped.items()}
    # Ensure exact sum == 1.0
    diff = round(1.0 - sum(norm.values()), 4)
    norm["U"] = round(max(0.0, norm["U"] + diff), 4)
    return norm


def compute_jains_fairness_index(values: list[float]) -> float:
    """Jain's Fairness Index: (sum x_i)^2 / (n * sum x_i^2), in (0, 1].
    Returns 1.0 when fewer than 2 non-zero samples exist."""
    positive = [max(0.0, v) for v in values]
    n = len(positive)
    if n == 0:
        return 1.0
    s = sum(positive)
    sq = sum(v * v for v in positive)
    if sq <= 1e-12:
        return 1.0
    return round(min(1.0, (s * s) / (n * sq)), 4)


def compute_percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(float(ordered[int(k)]), 2)
    return round(float(ordered[f] * (c - k) + ordered[c] * (k - f)), 2)


@dataclass
class WeightLogEntry:
    tick: int
    regime: WorkloadRegime
    weights: dict[str, float]
    reason: str


class AspsV3Controller:
    """Stateful per-run ASPS v3 controller:
    - Classifies live workload regime without oscillations (EMA-smoothed weights).
    - Tracks fairness metrics (per-class service rate, P95 wait, max wait, Jain's index).
    - Scores waiting packets across normalized [0, 100] P, U, A, B components.
    - Enforces starvation guard while explicitly respecting Emergency Lane priority.
    """

    def __init__(self, config: Optional[AspsV3Config] = None) -> None:
        self.cfg = config or AspsV3Config()
        self.regime: WorkloadRegime = "mixed"
        self.weights: dict[str, float] = dict(REGIME_TARGET_WEIGHTS["mixed"])
        self.weight_history: list[WeightLogEntry] = []
        self.last_decision: dict[str, Any] = {}
        self.class_served: dict[int, int] = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        self.class_arrived: dict[int, int] = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        self.class_waits: dict[int, list[int]] = {1: [], 2: [], 3: [], 4: [], 5: []}
        self.fairness_tradeoff_note: str = "Balanced normal operation"
        self._apply_ablation_weight_mask()

    def _apply_ablation_weight_mask(self) -> None:
        w = dict(self.weights)
        if self.cfg.disable_urgency:
            w["U"] = 0.0
        if self.cfg.disable_aging:
            w["A"] = 0.0
        if self.cfg.disable_burst:
            w["B"] = 0.0
        self.weights = _normalize_weights(
            w,
            min_aging=self.cfg.min_aging_weight,
            disable_aging=self.cfg.disable_aging,
        )

    def reset(self) -> None:
        self.regime = "mixed"
        self.weights = dict(REGIME_TARGET_WEIGHTS["mixed"])
        self.weight_history = []
        self.last_decision = {}
        self.class_served = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        self.class_arrived = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        self.class_waits = {1: [], 2: [], 3: [], 4: [], 5: []}
        self.fairness_tradeoff_note = "Balanced normal operation"
        self._apply_ablation_weight_mask()

    def record_arrival(self, pkt: Packet) -> None:
        self.class_arrived[pkt.priority] = self.class_arrived.get(pkt.priority, 0) + 1

    def record_pick(self, pkt: Packet, now: int) -> None:
        self.class_served[pkt.priority] = self.class_served.get(pkt.priority, 0) + 1
        wait = max(0, now - pkt.arrival)
        self.class_waits.setdefault(pkt.priority, []).append(wait)

    def classify_workload(
        self,
        waiting_queue: list[Packet],
        now: int,
        buffer_occupancy_ratio: float,
        emergency_active: bool,
    ) -> tuple[WorkloadRegime, str]:
        if not waiting_queue:
            return self.regime, "Empty queue — holding current regime"

        n = len(waiting_queue)
        emg_ratio = sum(1 for p in waiting_queue if p.is_emergency) / n
        low_p_max_wait = max((max(0, now - p.arrival) for p in waiting_queue if p.priority <= 2), default=0)
        tight_deadline_ratio = sum(
            1 for p in waiting_queue if 0 <= (p.deadline - now - p.remaining) <= 3
        ) / n
        avg_burst = sum(p.remaining for p in waiting_queue) / n

        if emergency_active or emg_ratio >= 0.25:
            return "emergency_heavy", f"Emergency traffic active ({emg_ratio * 100:.0f}% queue)"
        if low_p_max_wait >= self.cfg.aging_warning_ticks:
            return "starvation_prone", f"Low-priority wait reached {low_p_max_wait}t >= {self.cfg.aging_warning_ticks}t"
        if tight_deadline_ratio >= 0.35:
            return "deadline_sensitive", f"{tight_deadline_ratio * 100:.0f}% packets have slack <= 3t"
        if buffer_occupancy_ratio >= 0.75:
            return "heavy_traffic", f"High buffer pressure ({buffer_occupancy_ratio * 100:.0f}% occupied)"
        if avg_burst >= 3.6:
            return "long_burst", f"Long average remaining burst ({avg_burst:.1f}t)"
        return "mixed", "Balanced mixed traffic profile"

    def adapt_weights(
        self,
        waiting_queue: list[Packet],
        now: int,
        buffer_occupancy_ratio: float,
        emergency_active: bool,
    ) -> dict[str, float]:
        if self.cfg.disable_dynamic_weights:
            self._apply_ablation_weight_mask()
            return dict(self.weights)

        new_regime, reason = self.classify_workload(
            waiting_queue, now, buffer_occupancy_ratio, emergency_active
        )
        target = dict(REGIME_TARGET_WEIGHTS[new_regime])

        # Apply ablation masks to target before EMA
        if self.cfg.disable_urgency:
            target["U"] = 0.0
        if self.cfg.disable_aging:
            target["A"] = 0.0
        if self.cfg.disable_burst:
            target["B"] = 0.0
        target = _normalize_weights(
            target,
            min_aging=self.cfg.min_aging_weight,
            disable_aging=self.cfg.disable_aging,
        )

        alpha = self.cfg.weight_ema_alpha
        blended = {
            k: (1.0 - alpha) * self.weights[k] + alpha * target[k]
            for k in ("P", "U", "A", "B")
        }
        next_weights = _normalize_weights(
            blended,
            min_aging=self.cfg.min_aging_weight,
            disable_aging=self.cfg.disable_aging,
        )

        changed = (new_regime != self.regime) or any(
            abs(next_weights[k] - self.weights[k]) >= 0.015 for k in ("P", "U", "A", "B")
        )
        self.regime = new_regime
        self.weights = next_weights

        if changed or not self.weight_history:
            self.weight_history.append(
                WeightLogEntry(
                    tick=now,
                    regime=new_regime,
                    weights=dict(next_weights),
                    reason=reason,
                )
            )
            if len(self.weight_history) > 100:
                self.weight_history = self.weight_history[-100:]

        return dict(self.weights)

    def compute_packet_score(
        self,
        packet: Packet,
        now: int,
        queue_avg_burst: float = 3.0,
    ) -> tuple[float, dict[str, Any]]:
        """Compute normalized [0, 100] P, U, A, B components and composite ASPS v3 score."""
        # 1. P — Intelligent Priority (0..100)
        base_p = (packet.priority / 5.0) * 100.0
        if packet.is_emergency:
            p_term = min(100.0, base_p + self.cfg.emergency_priority_bonus)
        elif packet.type != "normal":
            p_term = min(100.0, base_p + 8.0)
        else:
            p_term = base_p

        # 2. U — Adaptive Deadline Urgency with Feasibility Gate (0..100)
        if self.cfg.disable_urgency:
            u_term = 0.0
            feasible = True
            rem_slack = packet.deadline - now - packet.remaining
        else:
            rem_slack = packet.deadline - now - packet.remaining
            slack_span = max(1, packet.deadline - packet.arrival - packet.burst)
            if rem_slack < 0:
                # Deadline already mathematically infeasible: attenuate urgency so
                # feasible packets near their deadlines are saved first (prevents domino misses)
                feasible = False
                u_term = self.cfg.infeasible_urgency_score
            else:
                feasible = True
                ratio = max(0.0, min(1.0, rem_slack / float(slack_span)))
                # Convex urgency curve: rises steeply as rem_slack approaches 0
                u_term = 100.0 * (1.0 - math.pow(ratio, 1.0 / self.cfg.urgency_gamma))
                if rem_slack == 0:
                    u_term = 100.0
                elif rem_slack == 1:
                    u_term = max(u_term, 92.0)

        # 3. A — Adaptive Bounded Aging (0..100)
        waited = max(0, now - packet.arrival)
        if self.cfg.disable_aging:
            a_term = 0.0
        else:
            if waited <= self.cfg.aging_warning_ticks:
                a_term = waited * self.cfg.aging_base_rate
            else:
                base_at_warn = self.cfg.aging_warning_ticks * self.cfg.aging_base_rate
                extra = (waited - self.cfg.aging_warning_ticks) * self.cfg.aging_boost_rate
                a_term = base_at_warn + extra
            # Extra protection for continuously delayed low-priority packets
            if packet.priority <= 2 and waited >= self.cfg.aging_warning_ticks:
                a_term += 12.0
            a_term = min(100.0, a_term)

        # 4. B — Burst Intelligence using remaining burst + long-job fairness (0..100)
        if self.cfg.disable_burst:
            b_term = 0.0
        else:
            rem = max(1, packet.remaining)
            # Short remaining burst gets high responsiveness (SRPT-inspired, never rewards raw large burst)
            short_score = ((6.0 - min(5.0, float(rem))) / 5.0) * 100.0
            # Long-job fairness compensation ONLY after a long packet has waited meaningfully
            long_fairness_comp = 0.0
            if rem >= 4 and waited >= 8:
                long_fairness_comp = min(22.0, (waited - 7) * 2.0)
            # Workload-aware dampening when queue is predominantly long bursts
            damp = 0.85 if queue_avg_burst >= 3.8 else 1.0
            b_term = min(100.0, short_score * damp + long_fairness_comp)

        w = self.weights
        score = w["P"] * p_term + w["U"] * u_term + w["A"] * a_term + w["B"] * b_term

        # Fairness Controller Starvation Guard (explicit trade-off with emergency packets)
        starvation_guarded = False
        if (
            not self.cfg.disable_fairness_controller
            and not packet.is_emergency
            and packet.priority <= 2
            and waited >= self.cfg.starvation_guard_ticks
        ):
            starvation_guarded = True
            score += 18.0 + min(20.0, (waited - self.cfg.starvation_guard_ticks) * 2.5)

        breakdown = {
            "P": round(p_term, 2),
            "U": round(u_term, 2),
            "A": round(a_term, 2),
            "B": round(b_term, 2),
            "wP": w["P"],
            "wU": w["U"],
            "wA": w["A"],
            "wB": w["B"],
            "feasible": 1.0 if feasible else 0.0,
            "starvation_guard": 1.0 if starvation_guarded else 0.0,
            "score": round(score, 2),
        }
        return round(score, 2), breakdown

    def select_packet(
        self,
        waiting_queue: list[Packet],
        now: int,
        buffer_occupancy_ratio: float,
        emergency_active: bool,
    ) -> tuple[Optional[Packet], str]:
        if not waiting_queue:
            return None, ""

        self.adapt_weights(waiting_queue, now, buffer_occupancy_ratio, emergency_active)
        avg_burst = sum(p.remaining for p in waiting_queue) / len(waiting_queue)

        scored: list[tuple[float, dict[str, Any], Packet]] = []
        for pkt in waiting_queue:
            score, bd = self.compute_packet_score(pkt, now, queue_avg_burst=avg_burst)
            pkt.asps_score = score
            pkt.asps_breakdown = bd
            scored.append((score, bd, pkt))

        # Explicit trade-off check: Emergency packets retain priority over normal starvation guard
        emg_waiting = [item for item in scored if item[2].is_emergency]
        guarded_low = [item for item in scored if item[1]["starvation_guard"] > 0]
        if emg_waiting and guarded_low:
            self.fairness_tradeoff_note = (
                f"Emergency response prioritized ({emg_waiting[0][2].id}) over starvation-guarded "
                f"{guarded_low[0][2].id}; normal guard resumes next tick."
            )
        elif guarded_low:
            self.fairness_tradeoff_note = (
                f"Fairness Controller active: rescuing {guarded_low[0][2].id} (wait={now - guarded_low[0][2].arrival}t)."
            )
        else:
            self.fairness_tradeoff_note = f"Regime '{self.regime}' balanced under dynamic weights."

        # Deterministic sort: highest score -> feasible before infeasible -> smaller remaining -> earliest arrival -> id
        def _pkt_num(pid: str) -> int:
            try:
                return int(pid.lstrip("P"))
            except ValueError:
                return 0

        scored.sort(
            key=lambda item: (
                -item[0],
                -item[1]["feasible"],
                item[2].remaining,
                item[2].arrival,
                _pkt_num(item[2].id),
            )
        )

        top_score, top_bd, chosen = scored[0]
        # Tie-break within 1.5 points favoring feasible shorter remaining burst
        if len(scored) >= 2 and (top_score - scored[1][0]) <= 1.5:
            pair = [scored[0], scored[1]]
            pair.sort(
                key=lambda item: (
                    -item[1]["feasible"],
                    item[2].remaining,
                    item[2].arrival,
                    -item[0],
                    _pkt_num(item[2].id),
                )
            )
            top_score, top_bd, chosen = pair[0]

        reason = (
            f"ASPS v3 [{self.regime}] {top_score:.1f} "
            f"(P:{top_bd['P']:.0f}×{top_bd['wP']:.2f} + U:{top_bd['U']:.0f}×{top_bd['wU']:.2f} + "
            f"A:{top_bd['A']:.0f}×{top_bd['wA']:.2f} + B:{top_bd['B']:.0f}×{top_bd['wB']:.2f})"
            + (" [Starvation Guard]" if top_bd["starvation_guard"] > 0 else "")
            + (" [Infeasible-Attenuated]" if top_bd["feasible"] == 0 else "")
        )
        self.last_decision = {
            "tick": now,
            "packet_id": chosen.id,
            "regime": self.regime,
            "score": top_score,
            "breakdown": top_bd,
            "reason": reason,
        }
        return chosen, reason

    def build_telemetry(self, all_packets: list[Packet], waiting_queue: list[Packet], now: int) -> dict[str, Any]:
        all_waits = [
            float(p.start - p.arrival)
            for p in all_packets
            if p.start is not None and p.status != "dropped"
        ]
        # Per-class service rate & average wait
        per_class: list[dict[str, Any]] = []
        service_rates: list[float] = []
        for prio in range(1, 6):
            arr = sum(1 for p in all_packets if p.priority == prio and p.status != "dropped")
            srv = sum(1 for p in all_packets if p.priority == prio and p.status in ("completed", "missed"))
            waits_p = [
                float(p.start - p.arrival)
                for p in all_packets
                if p.priority == prio and p.start is not None and p.status != "dropped"
            ]
            rate = (srv / arr) if arr > 0 else 1.0
            if arr > 0:
                service_rates.append(rate)
            per_class.append(
                {
                    "priority": prio,
                    "admitted": arr,
                    "served": srv,
                    "service_rate": round(rate * 100.0, 1),
                    "avg_wait": round(sum(waits_p) / len(waits_p), 2) if waits_p else 0.0,
                    "max_wait": round(max(waits_p), 1) if waits_p else 0.0,
                }
            )

        # Jain's Fairness Index across per-class service rates (or inverse wait fairness)
        jains_index = compute_jains_fairness_index(service_rates) if service_rates else 1.0
        p95_wait = compute_percentile(all_waits, 95.0)
        max_wait = round(max(all_waits), 1) if all_waits else 0.0

        emg_waits = [
            float(p.start - p.arrival)
            for p in all_packets
            if p.is_emergency and p.start is not None and p.status != "dropped"
        ]
        emg_resp = round(sum(emg_waits) / len(emg_waits), 2) if emg_waits else 0.0

        return {
            "regime": self.regime,
            "weights": dict(self.weights),
            "weight_history": [
                {
                    "tick": e.tick,
                    "regime": e.regime,
                    "weights": e.weights,
                    "reason": e.reason,
                }
                for e in self.weight_history[-25:]
            ],
            "last_decision": self.last_decision,
            "jains_fairness_index": jains_index,
            "p95_wait": p95_wait,
            "max_wait": max_wait,
            "emergency_response_time": emg_resp,
            "per_class": per_class,
            "fairness_tradeoff_note": self.fairness_tradeoff_note,
        }
