from __future__ import annotations

from typing import Any, Literal, Optional

from .asps_v3 import compute_jains_fairness_index, compute_percentile
from .engine import SimulationEngine
from .models import ALL_POLICIES_ORDER, POLICIES_ORDER, Packet, PolicyType, SimConfig

ObjectiveType = Literal[
    "minimize_wait",
    "minimize_turnaround",
    "maximize_throughput",
    "minimize_misses",
    "minimize_drops",
    "improve_fairness",
    "balanced",
]

OBJECTIVE_LABELS: dict[ObjectiveType, str] = {
    "minimize_wait": "Minimize Average Waiting Time",
    "minimize_turnaround": "Minimize Average Turnaround Time",
    "maximize_throughput": "Maximize Throughput",
    "minimize_misses": "Minimize Deadline Misses",
    "minimize_drops": "Minimize Packet Drops",
    "improve_fairness": "Improve Fairness & Starvation Protection",
    "balanced": "Balanced Performance (Combined Score)",
}


def run_recommendation(
    config: SimConfig,
    objective: ObjectiveType = "balanced",
    source_workload: Optional[list[Packet]] = None,
    include_asps_v3: bool = True,
) -> dict[str, Any]:
    """Run all supported scheduling policies on the EXACT same workload & seed,
    evaluate measured outcomes against the user's objective, and recommend the best policy."""
    policies: list[PolicyType] = list(ALL_POLICIES_ORDER if include_asps_v3 else POLICIES_ORDER)

    # Generate immutable source once if not provided
    if source_workload is None:
        base_eng = SimulationEngine("rec-base", "recommender", config)
        base_source = base_eng.source_workload
    else:
        base_source = [p.model_copy(deep=True) for p in source_workload]

    evaluated: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []

    for pol in policies:
        sub_cfg = config.model_copy(update={"policy": pol, "mode": "replay", "speed": "instant"})
        eng = SimulationEngine(f"rec-{pol}", "recommender", sub_cfg)
        eng._source_workload = [p.model_copy(deep=True) for p in base_source]
        eng.reset()
        snap = eng.run_to_completion_instant()

        if snap.status != "completed":
            excluded.append({"policy": pol, "reason": f"Simulation ended in status '{snap.status}' (excluded from ranking)."})
            continue

        all_pkts = eng._all_packets
        waits = [float(p.start - p.arrival) for p in all_pkts if p.start is not None and p.status != "dropped"]
        completed = snap.metrics.completed
        arrived = max(1, snap.metrics.total_arrived)
        miss_rate = round((snap.metrics.deadline_miss / max(1, completed)) * 100.0, 2)
        drop_rate = round((snap.metrics.dropped / arrived) * 100.0, 2)
        throughput = round(completed / max(1, snap.tick), 4)
        util = round(min(100.0, (eng._busy_worker_ticks / max(1, snap.tick * sub_cfg.workers)) * 100.0), 1)

        class_scores: list[float] = []
        for prio in range(1, 6):
            wp = [
                float(p.start - p.arrival)
                for p in all_pkts
                if p.priority == prio and p.start is not None and p.status != "dropped"
            ]
            if wp:
                class_scores.append(1.0 / (1.0 + (sum(wp) / len(wp))))
        jains = compute_jains_fairness_index(class_scores) if class_scores else 1.0

        evaluated.append(
            {
                "policy": pol,
                "completed": completed,
                "avg_wait": snap.metrics.avg_wait,
                "avg_turnaround": snap.metrics.avg_turnaround,
                "throughput": throughput,
                "deadline_miss": snap.metrics.deadline_miss,
                "deadline_miss_rate": miss_rate,
                "dropped": snap.metrics.dropped,
                "drop_rate": drop_rate,
                "starved_count": snap.metrics.starved_count,
                "p95_wait": compute_percentile(waits, 95.0),
                "max_wait": round(max(waits), 1) if waits else 0.0,
                "jains_fairness": jains,
                "worker_utilization": util,
                "combined_score": snap.metrics.combined_score,
            }
        )

    if not evaluated:
        return {
            "objective": objective,
            "objective_label": OBJECTIVE_LABELS[objective],
            "recommended_policy": None,
            "why_recommended": "No policy completed cleanly on this workload.",
            "excluded": excluded,
            "comparison": [],
        }

    def _sort_key(row: dict[str, Any]):
        if objective == "minimize_wait":
            return (row["avg_wait"], row["deadline_miss_rate"], row["combined_score"])
        if objective == "minimize_turnaround":
            return (row["avg_turnaround"], row["avg_wait"], row["combined_score"])
        if objective == "maximize_throughput":
            return (-row["throughput"], row["avg_wait"], row["combined_score"])
        if objective == "minimize_misses":
            return (row["deadline_miss_rate"], row["avg_wait"], row["starved_count"])
        if objective == "minimize_drops":
            return (row["drop_rate"], row["combined_score"], row["avg_wait"])
        if objective == "improve_fairness":
            return (row["starved_count"], -row["jains_fairness"], row["p95_wait"])
        return (row["combined_score"], row["deadline_miss_rate"], row["avg_wait"])

    ranked = sorted(evaluated, key=_sort_key)
    winner = ranked[0]
    alternatives = ranked[1:3]

    # Build factual explanation & honest trade-off summary
    reason_map = {
        "minimize_wait": f"{winner['policy']} achieved the lowest measured average waiting time ({winner['avg_wait']:.1f} ticks) on seed {config.seed}.",
        "minimize_turnaround": f"{winner['policy']} achieved the lowest average turnaround time ({winner['avg_turnaround']:.1f} ticks) on seed {config.seed}.",
        "maximize_throughput": f"{winner['policy']} achieved the highest throughput ({winner['throughput']:.3f} pkts/tick, util {winner['worker_utilization']:.1f}%).",
        "minimize_misses": f"{winner['policy']} achieved the lowest deadline miss rate ({winner['deadline_miss_rate']:.1f}%, {winner['deadline_miss']} misses).",
        "minimize_drops": f"{winner['policy']} tied/minimized drops ({winner['drop_rate']:.1f}%); note that drops are governed primarily by buffer capacity, so combined score broke ties.",
        "improve_fairness": f"{winner['policy']} minimized starvation ({winner['starved_count']} starved) with Jain's Fairness Index {winner['jains_fairness']:.3f} and P95 wait {winner['p95_wait']:.1f}t.",
        "balanced": f"{winner['policy']} achieved the lowest balanced combined score ({winner['combined_score']:.2f}: avg wait {winner['avg_wait']:.1f}t, miss rate {winner['deadline_miss_rate']:.1f}%).",
    }

    tradeoffs: list[str] = []
    if winner["starved_count"] > 0:
        tradeoffs.append(f"{winner['policy']} still recorded {winner['starved_count']} starved packet(s) (>25t wait).")
    best_wait_row = min(evaluated, key=lambda r: r["avg_wait"])
    if best_wait_row["policy"] != winner["policy"]:
        tradeoffs.append(
            f"{best_wait_row['policy']} had slightly lower avg wait ({best_wait_row['avg_wait']:.1f}t vs {winner['avg_wait']:.1f}t) but worse {OBJECTIVE_LABELS[objective].lower()}."
        )
    best_miss_row = min(evaluated, key=lambda r: r["deadline_miss_rate"])
    if best_miss_row["policy"] != winner["policy"]:
        tradeoffs.append(
            f"{best_miss_row['policy']} had fewer deadline misses ({best_miss_row['deadline_miss_rate']:.1f}% vs {winner['deadline_miss_rate']:.1f}%)."
        )
    if not tradeoffs:
        tradeoffs.append("No single policy is universally optimal across all workloads; test other seeds or objectives to verify sensitivity.")

    return {
        "objective": objective,
        "objective_label": OBJECTIVE_LABELS[objective],
        "seed": config.seed,
        "config": config.model_dump(),
        "recommended_policy": winner["policy"],
        "winner_metrics": winner,
        "why_recommended": reason_map[objective],
        "alternatives": alternatives,
        "tradeoffs": tradeoffs,
        "excluded": excluded,
        "comparison": ranked,
    }
