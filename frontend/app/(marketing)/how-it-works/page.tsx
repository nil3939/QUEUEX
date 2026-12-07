import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How It Works",
};

const TICK_STAGES = [
  { n: "1. ARRIVALS", desc: "Packets arriving at the current tick attempt bounded-buffer admission under threading.Lock. Normal packets drop immediately if normal slots are full; emergency packets check reserved slots, free normal slots, or evict the lowest-priority waiting normal packet." },
  { n: "2. DETECT", desc: "Evaluates the automatic emergency rule (type in {hospital, fire, police, emergency_search} AND deadline - now <= 5). Sets is_emergency here — never inside the workload generator." },
  { n: "3. EXPIRE", desc: "Checks whether the active emergency lane has reached 60 ticks from initial activation; auto-revokes lane and emits EMERGENCY_OFF." },
  { n: "4. PICK", desc: "Runs Banker's safety check and wait-for graph cycle detection. Reserved Worker picks emergency packets; normal workers select according to the active policy under Lock/Semaphore synchronization and record structured decision metadata." },
  { n: "5. RUN", desc: "Decrements remaining burst by 1 tick, appends Gantt segments, enforces Round Robin quantum=4 requeuing, and applies safe tick-boundary preemption for emergency traffic." },
  { n: "6. COMPLETE", desc: "Sets finish tick when remaining reaches 0. Marks completed if finish <= deadline, or missed (emitting MISS) if finish > deadline." },
  { n: "7. EMIT & STREAM", desc: "Builds the full run snapshot, assigns monotonic sequence numbers, records events in the isolated session journal, and streams the snapshot over WebSocket." },
];

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Architecture</span>
        <h1 className="text-3xl font-bold text-charcoal">Packet Lifecycle &amp; Tick Pipeline</h1>
        <p className="text-muted-ink">
          Next.js visualizes every stage at your chosen playback speed while FastAPI executes all
          scheduling, synchronization, and safety decisions deterministically.
        </p>
      </header>

      <section className="qx-card p-6 space-y-3">
        <h2 className="text-lg font-semibold text-charcoal">Interactive Two-Layer Architecture</h2>
        <div className="grid gap-3 sm:grid-cols-2 text-sm">
          <div className="qx-surface p-4 space-y-1">
            <div className="font-semibold text-teal">1. Next.js Interactive Console</div>
            <p className="text-muted-ink">Warm educational website, Guided playback controls, Emergency allocation walkthroughs, and 9 visual simulator panels — accessible directly without login.</p>
          </div>
          <div className="qx-surface p-4 space-y-1">
            <div className="font-semibold text-amberwarm-burnt">2. FastAPI Python OS Engine</div>
            <p className="text-muted-ink">Isolated per-visitor simulation engines with real Lock/Semaphore primitives, deterministic replay, PDF generation, and WebSocket resync.</p>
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
