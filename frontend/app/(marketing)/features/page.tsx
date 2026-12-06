import type { Metadata } from "next";
import { CheckCircle2, Clock } from "lucide-react";

export const metadata: Metadata = {
  title: "Features",
};

const AVAILABLE = [
  "Five scheduling policies: FCFS, SJF, Round Robin (q=4), Priority, and ASPS v2",
  "Seeded Replay (deterministic deep-copied workload) and Live Simulation modes",
  "Bandwidth-derived Bounded Buffer Slots with locked Emergency slots (EMG)",
  "Normal Workers (1–4) plus dedicated emergency-only Reserved Worker (RW1)",
  "Real-time Gantt execution timeline and live Recharts waiting-time / Miss-vs-Drop charts",
  "Automated 5 policies × 50 repetitions Auto Run benchmark",
  "Automatic Emergency Lane (60-tick expiry, no-drop normal eviction, Admin manual token EMG-2026)",
  "Banker's Algorithm safety table, wait-for graph cycle detection, and recovery",
  "Page Replacement Lab (FIFO, LRU, Clock with reference bits, Optimal)",
  "Virtual Disk Scheduling Lab (FCFS, SSTF, SCAN, C-SCAN on tracks 0–199)",
  "Multi-user Supabase Auth, PostgreSQL RLS, User / Operator / Admin RBAC dashboards, and CSV audit export",
  "Operator-managed Shared Lab Sessions with hashed join codes, rotation, and revocation",
];

const PLANNED = [
  "PDF report export (CSV export is available now)",
  "In-app notification center for lab invitations and role updates",
  "Multi-instance horizontal WebSocket fan-out via Redis pub/sub",
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Features</span>
        <h1 className="text-3xl font-bold text-charcoal">Platform Capabilities</h1>
        <p className="text-muted-ink">
          Every item under Available is implemented in the Python FastAPI engine and Next.js workspace.
        </p>
      </header>

      <section className="qx-card p-6 space-y-4">
        <h2 className="text-lg font-semibold text-charcoal flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-status-success" />
          Available Now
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

      <section className="qx-card p-6 space-y-4">
        <h2 className="text-lg font-semibold text-charcoal flex items-center gap-2">
          <Clock className="h-5 w-5 text-amberwarm" />
          Planned Roadmap
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-muted-ink">
          {PLANNED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
