import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Scheduling Algorithms",
};

const ALGORITHMS = [
  {
    name: "FCFS (First-Come, First-Served)",
    rule: "Selects the packet at the head of the ready queue (earliest arrival).",
    strengths: "Simple, deterministic, order-fair, zero scheduling overhead.",
    limitations: "Convoy effect: one long-burst packet delays short or urgent packets behind it.",
  },
  {
    name: "SJF (Shortest Job First)",
    rule: "Selects the packet with the smallest burst time; ties break by earliest arrival.",
    strengths: "Frequently achieves low average waiting time (burst is known at packet generation).",
    limitations: "Long-burst packets can starve under continuous short-packet arrivals; deadlines are ignored.",
  },
  {
    name: "RR (Round Robin, quantum = 4)",
    rule: "Runs queue head for up to 4 ticks; unfinished packets requeue at tail preserving remaining burst.",
    strengths: "Bounded response time and fair CPU sharing across all admitted packets.",
    limitations: "Repeated requeuing can increase turnaround delay and deadline misses under load.",
  },
  {
    name: "PRIORITY (Non-Aging Strict Priority)",
    rule: "Selects highest priority (5 = highest, 1 = lowest); ties break by earliest arrival.",
    strengths: "High-priority packets receive immediate service.",
    limitations: "No aging mechanism — low-priority packets can starve indefinitely during heavy high-priority traffic.",
  },
  {
    name: "ASPS v2 (Baseline Adaptive Scheduler)",
    rule: "Static composite 0.10·P + 0.30·U + 0.10·A + 0.50·B; if top-two scores differ by <= 2, smaller burst wins.",
    strengths: "Preserved unchanged as the QueueX v2 baseline. Combines priority, linear urgency, aging, and burst bonus.",
    limitations: "Fixed weights (50% burst, 10% aging) and unclamped infeasible urgency can cause cascading deadline misses under stress.",
  },
  {
    name: "ASPS v3 (Dynamic Feasibility-Gated Adaptive Scheduler)",
    rule: "EMA-smoothed dynamic weights wP·P + wU·U + wA·A + wB·B (sum=1, wA≥0.12) with feasibility-gated convex urgency, remaining-burst intelligence, and Fairness Controller.",
    strengths: "Significantly reduces deadline misses across all 7 benchmark workloads vs ASPS v2 (p < 0.001 on 5/7) and wins #1 combined score on Heavy Flood, Emergency Drill, Starvation, and Deadline Stress.",
    limitations: "On pure normal/long-burst workloads, SJF can still achieve a slightly lower raw combined score by allowing 4x–12x higher starvation.",
  },
];

export default function AlgorithmsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Scheduling Policies</span>
        <h1 className="text-3xl font-bold text-charcoal">Algorithm Comparison &amp; ASPS v2 Formula</h1>
        <p className="text-muted-ink">
          QueueX never assumes one policy always wins — every run is ranked strictly by its measured
          combined score.
        </p>
      </header>

      <section className="qx-card p-6 space-y-4 border-teal-border bg-teal-soft/25">
        <h2 className="text-lg font-bold text-charcoal">Exact ASPS v2 Scoring Equation</h2>
        <div className="rounded-lg bg-card border border-warm-border p-4 font-mono text-sm text-charcoal overflow-x-auto">
          Score = 0.10 × P + 0.30 × U + 0.10 × A + 0.50 × B
        </div>
        <div className="grid gap-3 sm:grid-cols-2 text-xs text-muted-ink font-mono">
          <div className="qx-surface p-3">
            <strong className="text-charcoal block mb-1">Priority (P, 0–100)</strong>
            P = (priority / 5) × 100
          </div>
          <div className="qx-surface p-3">
            <strong className="text-charcoal block mb-1">Urgency (U, 0–100)</strong>
            slack = deadline − now − burst<br />
            slack_span = max(1, deadline − arrival − burst)<br />
            U = clamp(100 × (1 − slack / slack_span), 0, 100)
          </div>
          <div className="qx-surface p-3">
            <strong className="text-charcoal block mb-1">Aging (A, 0–100)</strong>
            waited_ticks = now − arrival<br />
            A = min(waited_ticks × 5, 100)
          </div>
          <div className="qx-surface p-3">
            <strong className="text-charcoal block mb-1">Burst Bonus (B, 0–100)</strong>
            B = ((6 − burst) / 5) × 100
          </div>
        </div>
        <p className="text-xs text-muted-ink">
          Combined Ranking Score (lower is better):{" "}
          <code className="font-mono text-charcoal">
            avg_wait + (deadline_miss / max(completed, 1)) × 10
          </code>
          . Drops are shown for buffer-capacity context and are not used to rank scheduling policies.
        </p>
      </section>

      <div className="space-y-4">
        {ALGORITHMS.map((alg) => (
          <div key={alg.name} className="qx-card p-5 space-y-2">
            <h3 className="text-base font-bold text-charcoal">{alg.name}</h3>
            <p className="text-sm text-charcoal">
              <span className="font-semibold text-teal">Selection Rule: </span>
              {alg.rule}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 pt-1 text-sm text-muted-ink">
              <div>
                <span className="font-semibold text-status-success">Strengths: </span>
                {alg.strengths}
              </div>
              <div>
                <span className="font-semibold text-amberwarm-burnt">Trade-offs: </span>
                {alg.limitations}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
