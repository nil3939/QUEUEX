from __future__ import annotations

from typing import Optional

from .models import Packet, PolicyType


def compute_asps_score(packet: Packet, now: int) -> tuple[float, dict[str, float]]:
    """Exact ASPS v2 formula:
    Score = 0.10 * P + 0.30 * U + 0.10 * A + 0.50 * B
    All terms 0-100.
    slack_span is anchored to original arrival/deadline/burst.
    """
    p_term = (packet.priority / 5.0) * 100.0

    slack = packet.deadline - now - packet.burst
    slack_span = max(1, packet.deadline - packet.arrival - packet.burst)
    raw_u = 100.0 * (1.0 - (slack / slack_span))
    u_term = max(0.0, min(100.0, raw_u))

    waited_ticks = max(0, now - packet.arrival)
    a_term = min(waited_ticks * 5.0, 100.0)

    b_term = ((6.0 - packet.burst) / 5.0) * 100.0

    score = 0.10 * p_term + 0.30 * u_term + 0.10 * a_term + 0.50 * b_term
    breakdown = {
        "P": round(p_term, 2),
        "U": round(u_term, 2),
        "A": round(a_term, 2),
        "B": round(b_term, 2),
        "score": round(score, 2),
    }
    return round(score, 2), breakdown


def annotate_asps_scores(queue: list[Packet], now: int) -> None:
    for pkt in queue:
        score, breakdown = compute_asps_score(pkt, now)
        pkt.asps_score = score
        pkt.asps_breakdown = breakdown


def _packet_num_tiebreak(packet_id: str) -> int:
    try:
        return int(packet_id.lstrip("P"))
    except ValueError:
        return 0


def select_packet(queue: list[Packet], policy: PolicyType, now: int) -> tuple[Optional[Packet], str]:
    """Select the next packet from queue according to the active policy.
    Returns (selected_packet, explanation_reason). Does not mutate queue."""
    if not queue:
        return None, ""

    if policy == "FCFS":
        # Preserve FIFO queue head
        chosen = queue[0]
        return chosen, f"FCFS head (arrival t={chosen.arrival})"

    if policy == "RR":
        chosen = queue[0]
        return chosen, f"RR queue head (quantum=4, remaining={chosen.remaining})"

    if policy == "SJF":
        chosen = min(
            queue,
            key=lambda p: (p.burst, p.arrival, _packet_num_tiebreak(p.id)),
        )
        return chosen, f"SJF shortest burst={chosen.burst} (arrival t={chosen.arrival})"

    if policy == "PRIORITY":
        chosen = min(
            queue,
            key=lambda p: (-p.priority, p.arrival, _packet_num_tiebreak(p.id)),
        )
        return chosen, f"PRIORITY highest P{chosen.priority} (arrival t={chosen.arrival})"

    if policy == "ASPS":
        scored: list[tuple[float, Packet]] = []
        for pkt in queue:
            score, breakdown = compute_asps_score(pkt, now)
            pkt.asps_score = score
            pkt.asps_breakdown = breakdown
            scored.append((score, pkt))

        # Sort by score descending, then smaller burst, then earliest arrival, then ID
        scored.sort(
            key=lambda item: (
                -item[0],
                item[1].burst,
                item[1].arrival,
                _packet_num_tiebreak(item[1].id),
            )
        )

        top_score, top_pkt = scored[0]
        if len(scored) >= 2:
            second_score, second_pkt = scored[1]
            if (top_score - second_score) <= 2.0:
                # Tie-break rule: if top-two scores differ by <= 2, smaller burst wins,
                # then earliest arrival, then stable packet ID.
                pair = [scored[0], scored[1]]
                pair.sort(
                    key=lambda item: (
                        item[1].burst,
                        item[1].arrival,
                        -item[0],
                        _packet_num_tiebreak(item[1].id),
                    )
                )
                chosen_score, chosen = pair[0]
                return (
                    chosen,
                    f"ASPS {chosen_score:.1f} (<=2pt burst tie-break: burst={chosen.burst})",
                )

        return (
            top_pkt,
            f"ASPS {top_score:.1f} (P:{top_pkt.priority}, A:{min(max(0, now - top_pkt.arrival) * 5, 100)}, B:{top_pkt.burst})",
        )

    chosen = queue[0]
    return chosen, "Default queue head"


def sort_queue_for_display(queue: list[Packet], policy: PolicyType, now: int) -> list[Packet]:
    """Return a copy of the waiting queue ordered by the active policy for UI display."""
    if not queue:
        return []
    if policy in ("FCFS", "RR"):
        return list(queue)
    if policy == "SJF":
        return sorted(queue, key=lambda p: (p.burst, p.arrival, _packet_num_tiebreak(p.id)))
    if policy == "PRIORITY":
        return sorted(queue, key=lambda p: (-p.priority, p.arrival, _packet_num_tiebreak(p.id)))
    if policy == "ASPS":
        annotate_asps_scores(queue, now)
        return sorted(
            queue,
            key=lambda p: (
                -(p.asps_score or 0.0),
                p.burst,
                p.arrival,
                _packet_num_tiebreak(p.id),
            ),
        )
    if policy == "ASPS_V3":
        return sorted(
            queue,
            key=lambda p: (
                -(p.asps_score or 0.0),
                p.remaining,
                p.arrival,
                _packet_num_tiebreak(p.id),
            ),
        )
    return list(queue)


def build_decision_explanation(
    queue_before_pick: list[Packet],
    policy: PolicyType,
    now: int,
    selected: Packet,
    worker_id: str,
    reason: str,
    asps_v3_weights: Optional[dict[str, float]] = None,
) -> dict:
    """Build a factual, structured scheduler decision explanation from actual backend state.
    Never invents scores or component values."""
    ranked = sort_queue_for_display(queue_before_pick, policy, now)
    candidates = []
    for idx, pkt in enumerate(ranked[:12], start=1):
        entry: dict = {
            "rank": idx,
            "packet_id": pkt.id,
            "selected": pkt.id == selected.id,
            "priority": pkt.priority,
            "arrival": pkt.arrival,
            "burst": pkt.burst,
            "remaining": pkt.remaining,
            "deadline": pkt.deadline,
            "waited_ticks": max(0, now - pkt.arrival),
            "is_emergency": pkt.is_emergency,
            "type": pkt.type,
        }
        if policy == "ASPS":
            score, bd = compute_asps_score(pkt, now)
            entry["score"] = score
            entry["components"] = {
                "P": bd["P"],
                "U": bd["U"],
                "A": bd["A"],
                "B": bd["B"],
                "wP": 0.10,
                "wU": 0.30,
                "wA": 0.10,
                "wB": 0.50,
                "weighted_P": round(0.10 * bd["P"], 2),
                "weighted_U": round(0.30 * bd["U"], 2),
                "weighted_A": round(0.10 * bd["A"], 2),
                "weighted_B": round(0.50 * bd["B"], 2),
            }
        elif policy == "ASPS_V3" and pkt.asps_breakdown:
            bd = pkt.asps_breakdown
            w = asps_v3_weights or {
                "P": bd.get("wP", 0.12),
                "U": bd.get("wU", 0.36),
                "A": bd.get("wA", 0.18),
                "B": bd.get("wB", 0.34),
            }
            entry["score"] = pkt.asps_score
            entry["components"] = {
                "P": bd.get("P", 0.0),
                "U": bd.get("U", 0.0),
                "A": bd.get("A", 0.0),
                "B": bd.get("B", 0.0),
                "wP": w["P"],
                "wU": w["U"],
                "wA": w["A"],
                "wB": w["B"],
                "weighted_P": round(w["P"] * bd.get("P", 0.0), 2),
                "weighted_U": round(w["U"] * bd.get("U", 0.0), 2),
                "weighted_A": round(w["A"] * bd.get("A", 0.0), 2),
                "weighted_B": round(w["B"] * bd.get("B", 0.0), 2),
                "feasible": bd.get("feasible", 1.0),
                "starvation_guard": bd.get("starvation_guard", 0.0),
            }
        candidates.append(entry)

    # Determine runner-up and tie-break explanation
    tie_break_applied = False
    tie_break_explanation = "No tie-break required."
    why_above_others = reason
    others = [c for c in candidates if not c["selected"]]
    runner_up = others[0] if others else None
    sel_entry = next((c for c in candidates if c["selected"]), None)

    if runner_up and sel_entry:
        if policy == "ASPS":
            s1 = sel_entry.get("score") or 0.0
            s2 = runner_up.get("score") or 0.0
            diff = abs(s1 - s2)
            if diff <= 2.0:
                tie_break_applied = True
                tie_break_explanation = (
                    f"Top-two ASPS v2 scores differed by {diff:.2f} (<= 2.0 pt threshold): "
                    f"smaller burst selected ({selected.id} burst={selected.burst} vs {runner_up['packet_id']} burst={runner_up['burst']})."
                )
            why_above_others = (
                f"{selected.id} ranked #1 (score {s1:.2f}) ahead of {runner_up['packet_id']} (score {s2:.2f}); "
                + (tie_break_explanation if tie_break_applied else f"margin +{s1 - s2:.2f} pts.")
            )
        elif policy == "ASPS_V3":
            s1 = sel_entry.get("score") or 0.0
            s2 = runner_up.get("score") or 0.0
            diff = abs(s1 - s2)
            if diff <= 1.5:
                tie_break_applied = True
                tie_break_explanation = (
                    f"Top-two ASPS v3 scores differed by {diff:.2f} (<= 1.5 pt): "
                    f"feasible shorter remaining burst preferred ({selected.id} rem={selected.remaining} vs {runner_up['packet_id']} rem={runner_up['remaining']})."
                )
            why_above_others = f"{selected.id} ranked #1 (ASPS v3 {s1:.2f}) over {runner_up['packet_id']} ({s2:.2f})."
        elif policy == "FCFS":
            why_above_others = f"FCFS selected queue head {selected.id} (arrival t={selected.arrival}) ahead of {runner_up['packet_id']} (arrival t={runner_up['arrival']})."
        elif policy == "SJF":
            if selected.burst == runner_up["burst"]:
                tie_break_applied = True
                tie_break_explanation = f"Equal burst ({selected.burst}); earliest arrival won (t={selected.arrival} vs t={runner_up['arrival']})."
            why_above_others = f"SJF selected shortest burst {selected.id} (burst={selected.burst}) ahead of {runner_up['packet_id']} (burst={runner_up['burst']})."
        elif policy == "RR":
            why_above_others = f"Round Robin selected queue head {selected.id} (quantum=4, remaining={selected.remaining}) ahead of {runner_up['packet_id']}."
        elif policy == "PRIORITY":
            if selected.priority == runner_up["priority"]:
                tie_break_applied = True
                tie_break_explanation = f"Equal priority (P{selected.priority}); earliest arrival won (t={selected.arrival} vs t={runner_up['arrival']})."
            why_above_others = f"PRIORITY selected highest priority {selected.id} (P{selected.priority}) ahead of {runner_up['packet_id']} (P{runner_up['priority']})."

    return {
        "tick": now,
        "worker_id": worker_id,
        "policy": policy,
        "selected_packet_id": selected.id,
        "final_score": sel_entry.get("score") if sel_entry else None,
        "reason": reason,
        "tie_break_applied": tie_break_applied,
        "tie_break_explanation": tie_break_explanation,
        "why_above_others": why_above_others,
        "selected_components": sel_entry.get("components") if sel_entry else None,
        "candidates": candidates,
    }
