from __future__ import annotations

from typing import Any


def _run_fifo(trace: list[str], frames: int) -> dict[str, Any]:
    mem: list[str] = []
    pointer = 0
    steps = []
    faults = 0
    hits = 0

    for idx, page in enumerate(trace):
        if page in mem:
            hits += 1
            status = "HIT"
            evicted = None
        else:
            faults += 1
            status = "FAULT"
            if len(mem) < frames:
                mem.append(page)
                evicted = None
            else:
                evicted = mem[pointer]
                mem[pointer] = page
                pointer = (pointer + 1) % frames
        steps.append(
            {
                "step": idx + 1,
                "page": page,
                "frames": list(mem) + [None] * (frames - len(mem)),
                "status": status,
                "evicted": evicted,
            }
        )

    return {"algorithm": "FIFO", "faults": faults, "hits": hits, "steps": steps}


def _run_lru(trace: list[str], frames: int) -> dict[str, Any]:
    mem: list[str] = []
    last_used: dict[str, int] = {}
    steps = []
    faults = 0
    hits = 0

    for idx, page in enumerate(trace):
        if page in mem:
            hits += 1
            status = "HIT"
            evicted = None
            last_used[page] = idx
        else:
            faults += 1
            status = "FAULT"
            if len(mem) < frames:
                mem.append(page)
                evicted = None
            else:
                victim = min(mem, key=lambda p: last_used.get(p, -1))
                v_idx = mem.index(victim)
                evicted = victim
                mem[v_idx] = page
            last_used[page] = idx
        steps.append(
            {
                "step": idx + 1,
                "page": page,
                "frames": list(mem) + [None] * (frames - len(mem)),
                "status": status,
                "evicted": evicted,
            }
        )

    return {"algorithm": "LRU", "faults": faults, "hits": hits, "steps": steps}


def _run_clock(trace: list[str], frames: int) -> dict[str, Any]:
    """Clock / Second Chance algorithm using explicit reference bits."""
    mem: list[str | None] = [None] * frames
    ref_bits: list[int] = [0] * frames
    hand = 0
    steps = []
    faults = 0
    hits = 0

    for idx, page in enumerate(trace):
        if page in mem:
            hits += 1
            status = "HIT"
            evicted = None
            slot = mem.index(page)
            ref_bits[slot] = 1
        else:
            faults += 1
            status = "FAULT"
            if None in mem:
                empty_idx = mem.index(None)
                mem[empty_idx] = page
                ref_bits[empty_idx] = 1
                evicted = None
            else:
                while ref_bits[hand] == 1:
                    ref_bits[hand] = 0
                    hand = (hand + 1) % frames
                evicted = mem[hand]
                mem[hand] = page
                ref_bits[hand] = 1
                hand = (hand + 1) % frames

        steps.append(
            {
                "step": idx + 1,
                "page": page,
                "frames": list(mem),
                "ref_bits": list(ref_bits),
                "hand": hand,
                "status": status,
                "evicted": evicted,
            }
        )

    return {"algorithm": "Clock", "faults": faults, "hits": hits, "steps": steps}


def _run_optimal(trace: list[str], frames: int) -> dict[str, Any]:
    mem: list[str] = []
    steps = []
    faults = 0
    hits = 0
    n = len(trace)

    for idx, page in enumerate(trace):
        if page in mem:
            hits += 1
            status = "HIT"
            evicted = None
        else:
            faults += 1
            status = "FAULT"
            if len(mem) < frames:
                mem.append(page)
                evicted = None
            else:
                future = trace[idx + 1 :]
                farthest_pos = -1
                victim_idx = 0
                for m_i, m_page in enumerate(mem):
                    try:
                        next_use = future.index(m_page)
                    except ValueError:
                        next_use = n + 1
                    if next_use > farthest_pos:
                        farthest_pos = next_use
                        victim_idx = m_i
                evicted = mem[victim_idx]
                mem[victim_idx] = page

        steps.append(
            {
                "step": idx + 1,
                "page": page,
                "frames": list(mem) + [None] * (frames - len(mem)),
                "status": status,
                "evicted": evicted,
            }
        )

    return {"algorithm": "Optimal", "faults": faults, "hits": hits, "steps": steps}


def run_page_replacement(trace: list[str], frames: int = 3) -> dict[str, Any]:
    """Run FIFO, LRU, Clock, and Optimal on the same admitted packet trace."""
    if frames < 1 or frames > 16:
        raise ValueError("frames must be between 1 and 16")

    return {
        "frames": frames,
        "trace_length": len(trace),
        "trace": list(trace),
        "algorithms": {
            "FIFO": _run_fifo(trace, frames),
            "LRU": _run_lru(trace, frames),
            "Clock": _run_clock(trace, frames),
            "Optimal": _run_optimal(trace, frames),
        },
        "note": "Virtual educational model: buffer slots are treated as logical memory frames. No host RAM is managed.",
    }
