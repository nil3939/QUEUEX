from __future__ import annotations

import json
from pathlib import Path

from app.benchmark import run_ablation_study, run_benchmark_suite

WORKLOADS = [
    "normal",
    "heavy_flood",
    "emergency_drill",
    "starvation",
    "mixed",
    "deadline_stress",
    "long_burst",
]

TEST_SEEDS = list(range(1, 21))


def main() -> None:
    bench_all = {}
    for wl in WORKLOADS:
        res = run_benchmark_suite(wl, TEST_SEEDS)
        bench_all[wl] = res
        sig = res["significance_v3_vs_v2"]
        print(
            f"=== {wl.upper()} (best={res['best_by_combined_score']}, "
            f"p_score={sig['combined_score_p_value']}, p_miss={sig['deadline_miss_rate_p_value']}) ==="
        )
        for r in res["rows"]:
            print(
                f"  {r['policy']:8s} | wait={r['avg_wait']:5.2f}±{r['avg_wait_ci95']:.2f} "
                f"| miss%={r['deadline_miss_rate']:5.1f} | p95={r['p95_wait']:5.1f} "
                f"| maxW={r['max_wait']:5.1f} | starv={r['starved_count']:4.2f} "
                f"| jain={r['jains_fairness']:.3f} | emgR={r['emergency_response_time']:4.2f} "
                f"| util%={r['worker_utilization']:5.1f} | score={r['combined_score']:5.2f}"
            )

    ablation_all = {}
    for wl in ["mixed", "deadline_stress", "starvation"]:
        ab = run_ablation_study(wl, TEST_SEEDS)
        ablation_all[wl] = ab
        print(f"--- ABLATION: {wl.upper()} ---")
        for v in ab["variants"]:
            print(
                f"  {v['variant']:24s} | wait={v['avg_wait']:5.2f} | miss%={v['deadline_miss_rate']:5.1f} "
                f"| p95={v['p95_wait']:5.1f} | starv={v['starved_count']:4.2f} "
                f"| jain={v['jains_fairness']:.3f} | score={v['combined_score']:5.2f} "
                f"(delta={v['delta_combined_score_vs_full']:+.3f})"
            )

    out_path = Path(__file__).resolve().parent.parent / "docs" / "benchmark_results.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps({"benchmarks": bench_all, "ablation": ablation_all}, indent=2), encoding="utf-8")
    print(f"Saved {out_path}")


if __name__ == "__main__":
    main()
