from __future__ import annotations

from .models import FairnessState, MetricsSnapshot, Packet


def compute_metrics(
    all_packets: list[Packet],
    waiting_queue: list[Packet],
    now: int,
) -> MetricsSnapshot:
    on_time = 0
    missed = 0
    dropped = 0
    waits: list[int] = []
    turnarounds: list[int] = []
    starved = 0
    in_flight = 0

    for pkt in all_packets:
        if pkt.status == "completed":
            on_time += 1
            if pkt.start is not None:
                w = pkt.start - pkt.arrival
                waits.append(w)
                if w > 25:
                    starved += 1
            if pkt.finish is not None:
                turnarounds.append(pkt.finish - pkt.arrival)
        elif pkt.status == "missed":
            missed += 1
            if pkt.start is not None:
                w = pkt.start - pkt.arrival
                waits.append(w)
                if w > 25:
                    starved += 1
            if pkt.finish is not None:
                turnarounds.append(pkt.finish - pkt.arrival)
        elif pkt.status == "dropped":
            dropped += 1
        elif pkt.status == "running":
            in_flight += 1
            if pkt.start is not None and (pkt.start - pkt.arrival) > 25:
                starved += 1
        elif pkt.status == "waiting":
            in_flight += 1
            if (now - pkt.arrival) > 25:
                starved += 1

    completed_total = on_time + missed
    avg_wait = round(sum(waits) / len(waits), 1) if waits else 0.0
    avg_turnaround = round(sum(turnarounds) / len(turnarounds), 1) if turnarounds else 0.0
    combined_score = round(avg_wait + (missed / max(completed_total, 1)) * 10.0, 2)

    return MetricsSnapshot(
        completed=completed_total,
        on_time=on_time,
        dropped=dropped,
        deadline_miss=missed,
        avg_wait=avg_wait,
        avg_turnaround=avg_turnaround,
        starved_count=starved,
        combined_score=combined_score,
        total_arrived=len(all_packets),
        in_flight=in_flight,
    )


def compute_fairness(waiting_queue: list[Packet], now: int) -> FairnessState:
    longest = 0
    responsible: str | None = None
    for pkt in waiting_queue:
        if pkt.priority <= 2:
            w = max(0, now - pkt.arrival)
            if w > longest:
                longest = w
                responsible = pkt.id

    if longest > 25:
        status = "red"
    elif longest >= 15:
        status = "amber"
    else:
        status = "green"

    return FairnessState(
        longest_low_priority_wait=longest,
        responsible_packet_id=responsible,
        status=status,
    )
