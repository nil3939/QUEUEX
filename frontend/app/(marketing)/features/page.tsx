import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Features",
};

const AVAILABLE = [
  "Guided slow playback (1.2s/tick default), Normal (800ms), Fast (400ms), Instant, plus Step / Next Event control",
  "Emergency Lane — Priority Network Allocation with interactive 50 Mbps (8 Normal + 2 EMG) & All-Slots-Busy Fallback walkthroughs",
  "Explainable Scheduler Decision Inspector ('Why Selected?') with exact P/U/A/B weights and candidate ranking",
  "Packet Trace Explorer with chronological lifecycle timeline and Gantt chart highlighting",
  "Algorithm Recommendation Engine evaluating all policies on identical seeded workloads",
  "ASPS v2 baseline and ASPS v3 dynamic weight & fairness benchmarking with live breakdowns",
  "Banker's Algorithm safety table, directional wait-for graph visualization, and cycle recovery",
  "Memory & Pager (FIFO, LRU, Clock with reference bits, Optimal) and Virtual Disk Lab (FCFS, SSTF, SCAN, C-SCAN)",
  "Educational Protection Matrix with clearly labeled Demo Role preview (User / Operator / Admin)",
  "12 Ready-Made OS Experiment Templates launchable with one click and no login required",
  "A4 PDF Research Report Generator and CSV event log export",
  "Benchmark Explorer & Leaderboard with private browser-session runs and anonymized sharing",
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Features</span>
        <h1 className="text-3xl font-bold text-charcoal">Simulator Capabilities</h1>
        <p className="text-muted-ink">
          All interactive modules open directly in the simulator workspace — no account or sign-up required.
        </p>
      </header>

      <section className="qx-card p-6 space-y-4">
        <h2 className="text-lg font-semibold text-charcoal flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-status-success" />
          Implemented Simulator Modules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {AVAILABLE.map((feat) => (
            <div
              key={feat}
              className="rounded-lg border border-warm-border bg-surface/60 px-4 py-3 text-sm text-charcoal"
            >
              {feat}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
