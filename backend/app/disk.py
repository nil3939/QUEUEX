from __future__ import annotations

from typing import Any

from .models import DiskDirection

MAX_TRACK = 199
MIN_TRACK = 0


def _build_result(algorithm: str, head: int, order: list[int]) -> dict[str, Any]:
    path = [head] + list(order)
    moves = []
    total = 0
    for i in range(len(path) - 1):
        dist = abs(path[i + 1] - path[i])
        total += dist
        moves.append({"from": path[i], "to": path[i + 1], "distance": dist})
    return {
        "algorithm": algorithm,
        "head_start": head,
        "service_order": list(order),
        "path": path,
        "moves": moves,
        "total_head_movement": total,
    }


def _disk_fcfs(queue: list[int], head: int) -> dict[str, Any]:
    return _build_result("FCFS", head, list(queue))


def _disk_sstf(queue: list[int], head: int) -> dict[str, Any]:
    remaining = list(queue)
    cur = head
    order: list[int] = []
    while remaining:
        closest_idx = min(range(len(remaining)), key=lambda i: (abs(remaining[i] - cur), remaining[i]))
        nxt = remaining.pop(closest_idx)
        order.append(nxt)
        cur = nxt
    return _build_result("SSTF", head, order)


def _disk_scan(queue: list[int], head: int, direction: DiskDirection) -> dict[str, Any]:
    left = sorted([t for t in queue if t < head], reverse=True)
    right = sorted([t for t in queue if t >= head])
    order: list[int] = []
    if direction == "right":
        order.extend(right)
        if left:
            if not right or right[-1] != MAX_TRACK:
                order.append(MAX_TRACK)
            order.extend(left)
    else:
        order.extend(left)
        if right:
            if not left or left[-1] != MIN_TRACK:
                order.append(MIN_TRACK)
            order.extend(right)
    return _build_result("SCAN", head, order)


def _disk_cscan(queue: list[int], head: int, direction: DiskDirection) -> dict[str, Any]:
    left = sorted([t for t in queue if t < head])
    right = sorted([t for t in queue if t >= head])
    order: list[int] = []
    if direction == "right":
        order.extend(right)
        if left:
            if not right or right[-1] != MAX_TRACK:
                order.append(MAX_TRACK)
            order.append(MIN_TRACK)
            order.extend(left)
    else:
        order.extend(reversed(left))
        if right:
            if not left or left[0] != MIN_TRACK:
                order.append(MIN_TRACK)
            order.append(MAX_TRACK)
            order.extend(reversed(right))
    return _build_result("C-SCAN", head, order)


def run_disk_lab(queue: list[int], head: int, direction: DiskDirection = "right") -> dict[str, Any]:
    """Virtual disk scheduling simulator (tracks 0-199). Never touches real disk hardware or files."""
    if head < MIN_TRACK or head > MAX_TRACK:
        raise ValueError("head must be between 0 and 199")
    for t in queue:
        if t < MIN_TRACK or t > MAX_TRACK:
            raise ValueError(f"Track {t} out of valid range 0-199")

    return {
        "head": head,
        "direction": direction,
        "queue": list(queue),
        "track_range": [MIN_TRACK, MAX_TRACK],
        "algorithms": {
            "FCFS": _disk_fcfs(queue, head),
            "SSTF": _disk_sstf(queue, head),
            "SCAN": _disk_scan(queue, head, direction),
            "C-SCAN": _disk_cscan(queue, head, direction),
        },
        "note": "Virtual educational disk scheduling lab (tracks 0–199). No real disk or file system is accessed.",
    }
