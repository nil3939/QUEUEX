import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How It Works",
};

const TICK_STAGES = [
  { n: "1. ARRIVALS", desc: "Packets arriving at the current tick attempt bounded-buffer admission under threading.Lock. Normal packets drop immediately if normal slots are full; emergency packets check reserved slots, free normal slots, or evict the lowest-priority waiting normal packet." },
  { n: "2. DETECT", desc: "Evaluates the automatic emergency rule (type in {hospital, fire, police, emergency_search} AND deadline - now <= 5). Sets is_emergency here — never inside the workload generator." },
  { n: "3. EXPIRE", desc: "Checks whether the active emergency lane has reached 60 ticks from initial activation; auto-revokes lane and emits EMERGENCY_OFF." },
  { n: "4. PICK", desc: "Runs Banker's safety check and wait-for graph cycle detection. Reserved Worker picks emergency packets; normal workers select according to the active policy under Lock/Semaphore synchronization." },
  { n: "5. RUN", desc: "Decrements remaining burst by 1 tick, appends Gantt segments, enforces Round Robin quantum=4 requeuing, and applies safe tick-boundary preemption for emergency traffic." },
  { n: "6. COMPLETE", desc: "Sets finish tick when remaining reaches 0. Marks completed if finish <= deadline, or missed (emitting MISS) if finish > deadline." },
  { n: "7. EMIT & PERSIST", desc: "Builds the full run snapshot, assigns monotonic sequence numbers, persists events, and streams the snapshot over WebSocket." },
];

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Architecture</span>
        <h1 className="text-3xl font-bold text-charcoal">Packet Lifecycle &amp; Tick Pipeline</h1>
        <p className="text-muted-ink">
          Next.js renders live snapshots while FastAPI executes every scheduling, synchronization,
          and safety decision in deterministic 1-tick steps.
        </p>
      </header>

      <section className="qx-card p-6 space-y-3">
        <h2 className="text-lg font-semibold text-charcoal">Three-Tier Multi-User Architecture</h2>
        <div className="grid gap-3 sm:grid-cols-3 text-sm">
          <div className="qx-surface p-4 space-y-1">
            <div className="font-semibold text-teal">1. Next.js Frontend (Vercel)</div>
            <p className="text-muted-ink">Public educational site, Supabase SSR auth, role dashboards, and real-time simulator UI.</p>
          </div>
          <div className="qx-surface p-4 space-y-1">
            <div className="font-semibold text-amberwarm-burnt">2. FastAPI Engine (Persistent Host)</div>
            <p className="text-muted-ink">Isolated per-run SimulationEngine instances, JWT/JWKS verification, REST commands, and authenticated WSS streams.</p>
          </div>
          <div className="qx-surface p-4 space-y-1">
            <div className="font-semibold text-charcoal">3. Supabase PostgreSQL + RLS</div>
            <p className="text-muted-ink">Row-level isolated storage for profiles, user_roles, simulations, runs, events, results, shared labs, and audit logs.</p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-charcoal">Deterministic 7-Stage Tick Order</h2>
        <div className="space-y-3">
          {TICK_STAGES.map((stage) => (
            <div key={stage.n} className="qx-card p-4 flex flex-col sm:flex-row gap-3">
              <div className="sm:w-44 shrink-0 font-mono text-xs font-bold text-teal bg-teal-soft border border-teal-border rounded-lg px-3 py-1.5 h-fit">
                {stage.n}
              </div>
              <p className="text-sm text-muted-ink leading-relaxed">{stage.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
