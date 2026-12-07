from __future__ import annotations

import math
from typing import Any, Optional

from .asps_v3 import AspsV3Config, compute_jains_fairness_index, compute_percentile
from .engine import SimulationEngine
from .models import ALL_POLICIES_ORDER, PolicyType, PresetType, SimConfig

WORKLOAD_PROFILES: dict[PresetType, dict[str, Any]] = {
    "normal": {"users": 10, "bandwidth_mbps": 50, "workers": 2, "workload_size": 40},
    "heavy_flood": {"users": 25, "bandwidth_mbps": 25, "workers": 2, "workload_size": 50},
    "emergency_drill": {"users": 12, "bandwidth_mbps": 50, "workers": 2, "workload_size": 40},
    "starvation": {"users": 15, "bandwidth_mbps": 50, "workers": 2, "workload_size": 40},
    "mixed": {"users": 14, "bandwidth_mbps": 50, "workers": 2, "workload_size": 50},
    "deadline_stress": {"users": 16, "bandwidth_mbps": 50, "workers": 2, "workload_size": 50},
    "long_burst": {"users": 12, "bandwidth_mbps": 50, "workers": 2, "workload_size": 50},
}


def _mean_ci95(values: list[float]) -> dict[str, float]:
    n = len(values)
    if n == 0:
        return {"mean": 0.0, "std": 0.0, "ci95": 0.0}
    mean = sum(values) / n
    if n == 1:
        return {"mean": round(mean, 3), "std": 0.0, "ci95": 0.0}
    var = sum((v - mean) ** 2 for v in values) / (n - 1)
    std = math.sqrt(var)
    ci95 = 1.96 * (std / math.sqrt(n))
    return {"mean": round(mean, 3), "std": round(std, 3), "ci95": round(ci95, 3)}


def _paired_two_sided_pvalue(a: list[float], b: list[float]) -> float:
    """Paired normal-approximation two-sided p-value (exact for moderate/large n; honest indicator)."""
    diffs = [x - y for x, y in zip(a, b)]
    n = len(diffs)
    if n < 2:
        return 1.0
    mean_d = sum(diffs) / n
    var_d = sum((d - mean_d) ** 2 for d in diffs) / (n - 1)
    if var_d <= 1e-12:
        return 0.0 if abs(mean_d) > 1e-9 else 1.0
    t_stat = abs(mean_d) / math.sqrt(var_d / n)
    p = math.erfc(t_stat / math.sqrt(2.0))
    return round(max(0.0, min(1.0, p)), 5)


def run_single_policy_trial(
    workload: PresetType,
    seed: int,
    policy: PolicyType,
    workload_size: Optional[int] = None,
    bandwidth_mbps: Optional[int] = None,
    workers: Optional[int] = None,
    asps_v3_config: Optional[AspsV3Config] = None,
) -> dict[str, float]:
    prof = WORKLOAD_PROFILES[workload]
    cfg = SimConfig(
        users=prof["users"],
        bandwidth_mbps=bandwidth_mbps or prof["bandwidth_mbps"],
        workers=workers or prof["workers"],
        workload_size=workload_size or prof["workload_size"],
        seed=seed,
        policy=policy,
        mode="replay",
        speed="instant",
        preset=workload,
    )
    eng = SimulationEngine(
        simulation_id=f"bench-{workload}-{seed}-{policy}",
        owner_id="benchmark",
        config=cfg,
        asps_v3_config=asps_v3_config,
    )
    snap = eng.run_to_completion_instant()
    all_pkts = eng._all_packets

    waits = [float(p.start - p.arrival) for p in all_pkts if p.start is not None and p.status != "dropped"]
    emg_waits = [
        float(p.start - p.arrival)
        for p in all_pkts
        if p.is_emergency and p.start is not None and p.status != "dropped"
    ]
    total_arrived = max(1, snap.metrics.total_arrived)
    completed = snap.metrics.completed
    miss_rate = (snap.metrics.deadline_miss / max(1, completed)) * 100.0
    drop_rate = (snap.metrics.dropped / total_arrived) * 100.0
    throughput = completed / max(1, snap.tick)

    # Worker utilization across normal workers (plus reserved worker when active)
    total_worker_slots = max(1, snap.tick * cfg.workers)
    worker_util = min(100.0, (eng._busy_worker_ticks / total_worker_slots) * 100.0)

    # Jain's Fairness Index across per-priority-class average inverse-wait / service fairness
    class_scores: list[float] = []
    for prio in range(1, 6):
        w_p = [
            float(p.start - p.arrival)
            for p in all_pkts
            if p.priority == prio and p.start is not None and p.status != "dropped"
        ]
        if w_p:
            # Fairness over class responsiveness: 1 / (1 + mean_wait_p)
            class_scores.append(1.0 / (1.0 + (sum(w_p) / len(w_p))))
    jains = compute_jains_fairness_index(class_scores) if class_scores else 1.0

    return {
        "avg_wait": snap.metrics.avg_wait,
        "avg_turnaround": snap.metrics.avg_turnaround,
        "throughput": round(throughput, 4),
        "deadline_miss_rate": round(miss_rate, 2),
        "drop_rate": round(drop_rate, 2),
        "p95_wait": compute_percentile(waits, 95.0),
        "max_wait": round(max(waits), 2) if waits else 0.0,
        "starved_count": float(snap.metrics.starved_count),
        "jains_fairness": jains,
        "emergency_response_time": round(sum(emg_waits) / len(emg_waits), 2) if emg_waits else 0.0,
        "worker_utilization": round(worker_util, 2),
        "combined_score": snap.metrics.combined_score,
    }


def run_benchmark_suite(
    workload: PresetType,
    seeds: list[int],
    workload_size: Optional[int] = None,
    bandwidth_mbps: Optional[int] = None,
    workers: Optional[int] = None,
) -> dict[str, Any]:
    """Benchmark all 6 algorithms (FCFS, SJF, RR, PRIORITY, ASPS v2, ASPS v3) on
    identical workloads & seeds. Returns aggregated metrics, 95% CIs, and paired p-values."""
    per_policy_trials: dict[str, list[dict[str, float]]] = {}
    for pol in ALL_POLICIES_ORDER:
        per_policy_trials[pol] = [
            run_single_policy_trial(
                workload=workload,
                seed=s,
                policy=pol,
                workload_size=workload_size,
                bandwidth_mbps=bandwidth_mbps,
                workers=workers,
            )
            for s in seeds
        ]

    metric_keys = [
        "avg_wait",
        "avg_turnaround",
        "throughput",
        "deadline_miss_rate",
        "drop_rate",
        "p95_wait",
        "max_wait",
        "starved_count",
        "jains_fairness",
        "emergency_response_time",
        "worker_utilization",
        "combined_score",
    ]

    summary_rows: list[dict[str, Any]] = []
    for pol in ALL_POLICIES_ORDER:
        trials = per_policy_trials[pol]
        row: dict[str, Any] = {"policy": pol}
        for k in metric_keys:
            stats = _mean_ci95([t[k] for t in trials])
            row[k] = stats["mean"]
            row[f"{k}_ci95"] = stats["ci95"]
        summary_rows.append(row)

    best_by_score = min(summary_rows, key=lambda r: r["combined_score"])["policy"]

    # Statistical significance: ASPS_V3 vs ASPS (v2) on combined_score and deadline_miss_rate
    v3_scores = [t["combined_score"] for t in per_policy_trials["ASPS_V3"]]
    v2_scores = [t["combined_score"] for t in per_policy_trials["ASPS"]]
    v3_miss = [t["deadline_miss_rate"] for t in per_policy_trials["ASPS_V3"]]
    v2_miss = [t["deadline_miss_rate"] for t in per_policy_trials["ASPS"]]
    v3_p95 = [t["p95_wait"] for t in per_policy_trials["ASPS_V3"]]
    v2_p95 = [t["p95_wait"] for t in per_policy_trials["ASPS"]]

    return {
        "workload": workload,
        "seeds": list(seeds),
        "num_seeds": len(seeds),
        "best_by_combined_score": best_by_score,
        "rows": summary_rows,
        "significance_v3_vs_v2": {
            "combined_score_p_value": _paired_two_sided_pvalue(v3_scores, v2_scores),
            "deadline_miss_rate_p_value": _paired_two_sided_pvalue(v3_miss, v2_miss),
            "p95_wait_p_value": _paired_two_sided_pvalue(v3_p95, v2_p95),
            "v3_better_combined_score": (sum(v3_scores) / len(v3_scores)) < (sum(v2_scores) / len(v2_scores)),
        },
    }


def run_ablation_study(
    workload: PresetType,
    seeds: list[int],
    workload_size: Optional[int] = None,
    bandwidth_mbps: Optional[int] = None,
    workers: Optional[int] = None,
) -> dict[str, Any]:
    """Disable one ASPS v3 component at a time across identical seeds to measure each component's contribution."""
    variants: list[tuple[str, AspsV3Config]] = [
        ("Full ASPS v3", AspsV3Config()),
        ("No Dynamic Weighting", AspsV3Config(disable_dynamic_weights=True)),
        ("No Aging", AspsV3Config(disable_aging=True)),
        ("No Urgency", AspsV3Config(disable_urgency=True)),
        ("No Burst Intelligence", AspsV3Config(disable_burst=True)),
        ("No Fairness Controller", AspsV3Config(disable_fairness_controller=True)),
    ]

    rows: list[dict[str, Any]] = []
    full_trials: list[dict[str, float]] = []

    for label, v_cfg in variants:
        trials = [
            run_single_policy_trial(
                workload=workload,
                seed=s,
                policy="ASPS_V3",
                workload_size=workload_size,
                bandwidth_mbps=bandwidth_mbps,
                workers=workers,
                asps_v3_config=v_cfg,
            )
            for s in seeds
        ]
        if label == "Full ASPS v3":
            full_trials = trials

        row: dict[str, Any] = {"variant": label}
        for k in (
            "avg_wait",
            "deadline_miss_rate",
            "p95_wait",
            "max_wait",
            "starved_count",
            "jains_fairness",
            "combined_score",
        ):
            st = _mean_ci95([t[k] for t in trials])
            row[k] = st["mean"]
            row[f"{k}_ci95"] = st["ci95"]
        if full_trials and label != "Full ASPS v3":
            row["delta_combined_score_vs_full"] = round(
                row["combined_score"] - _mean_ci95([t["combined_score"] for t in full_trials])["mean"],
                3,
            )
        else:
            row["delta_combined_score_vs_full"] = 0.0
        rows.append(row)

    return {
        "workload": workload,
        "seeds": list(seeds),
        "num_seeds": len(seeds),
        "variants": rows,
    }
