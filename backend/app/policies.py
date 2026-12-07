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
