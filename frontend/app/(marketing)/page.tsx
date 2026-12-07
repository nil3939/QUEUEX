import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Cpu,
  HardDrive,
  Layers,
  Lock,
  ShieldAlert,
  Users,
} from "lucide-react";

const FEATURE_CARDS = [
  {
    icon: Cpu,
    title: "Five Scheduling Policies",
    desc: "Compare FCFS, SJF, Round Robin (q=4), Priority, and ASPS v2 on identical seeded workloads.",
  },
  {
    icon: ShieldAlert,
    title: "ASPS Starvation Prevention",
    desc: "Balanced priority, deadline urgency, aging rescue, and short-burst bonus with live score inspection.",
  },
  {
    icon: Layers,
    title: "Bounded Buffer & Workers",
    desc: "Bandwidth-derived normal and locked emergency slots protected by real Lock and Semaphore primitives.",
  },
  {
    icon: Activity,
    title: "Measured Analytics & Auto Run",
    desc: "Live waiting-time charts, Miss vs Drop breakdown, Gantt timelines, and 5×50 automated benchmarks.",
  },
  {
    icon: HardDrive,
    title: "Full OS Lab Suite",
    desc: "Automatic emergency lane, Banker's deadlock detection, FIFO/LRU/Clock/Optimal pager, and Disk Lab.",
  },
  {
    icon: Users,
    title: "Multi-User & Shared Lab Rooms",
    desc: "Isolated Supabase-authenticated workspaces for Users, Operator-led classroom sessions, and Admin oversight.",
  },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Configure Virtual Workload",
    text: "Choose users (1–30), bandwidth (10–100 Mbps), workers, seed, and replay or live mode.",
  },
  {
    step: "02",
    title: "Run Deterministic Engine",
    text: "FastAPI executes the 7-stage OS tick loop with real Locks, Semaphores, and Banker safety checks.",
  },
  {
    step: "03",
    title: "Observe Live State",
    text: "Track buffer frames, worker lanes, Gantt segments, ASPS scores, and fairness warnings over WebSockets.",
  },
  {
    step: "04",
    title: "Compare Measured Outcomes",
    text: "Rank completed seeded runs by combined score without fabricating or pre-filling results.",
  },
];

const ALGO_PREVIEW = [
  { name: "FCFS", tag: "FIFO Order", summary: "Simple arrival-order service; long early packets can cause convoy delays." },
  { name: "SJF", tag: "Shortest Burst", summary: "Minimizes average wait for short bursts, but long packets risk starvation." },
  { name: "RR (q=4)", tag: "Time-Sliced", summary: "Fair 4-tick quantum rotation; repeated requeuing can raise deadline misses." },
  { name: "PRIORITY", tag: "Strict Priority", summary: "Highest priority (5) first; no aging, so low-priority packets can starve." },
  { name: "ASPS v2", tag: "Adaptive Score", summary: "0.10·P + 0.30·U + 0.10·A + 0.50·B with <=2pt burst tie-break to prevent starvation." },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 space-y-16">
      {/* Hero */}
      <section className="qx-card p-8 sm:p-12">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-border bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
            <Lock className="h-3.5 w-3.5" />
            Operating Systems Learning &amp; Simulation Platform · Dept. of CSE, IIUC
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-charcoal leading-tight">
            Adaptive Packet Scheduling &amp; Starvation Prevention Simulator
          </h1>
          <p className="text-base sm:text-lg text-muted-ink leading-relaxed">
            QueueX is an interactive Operating Systems laboratory for university students, lab
            operators, and instructors. Run deterministic Python scheduling simulations, inspect
            bounded buffers and Banker&apos;s safety states in real time, and compare measured outcomes
            across five scheduling policies.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/demo" className="qx-btn-primary px-5 py-2.5">
              Try Live Demo
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/sign-up" className="qx-btn-amber px-5 py-2.5">
              Create Account
            </Link>
            <Link href="/algorithms" className="qx-btn-secondary px-5 py-2.5">
              Explore Algorithms
            </Link>
          </div>
          <p className="text-xs text-subtle-ink pt-2">
            Educational simulator notice: QueueX models virtual packet traffic, buffers, memory
            frames, and disk tracks for learning. It is not a real network packet capture or router
            management tool.
          </p>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-charcoal">Core Platform Capabilities</h2>
          <p className="text-sm text-muted-ink">
            Built around a deterministic Python FastAPI engine, Supabase PostgreSQL persistence, and
            role-based access control.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="qx-card p-5 space-y-2.5">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-teal-soft text-teal border border-teal-border">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="font-semibold text-charcoal">{card.title}</h3>
                <p className="text-sm text-muted-ink leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How QueueX Works */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-charcoal">How QueueX Works</h2>
            <p className="text-sm text-muted-ink">
              Every visual counter, chart point, and comparison row is produced by the backend engine.
            </p>
          </div>
          <Link href="/how-it-works" className="text-sm font-medium text-teal hover:underline">
            Full architecture walkthrough →
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((s) => (
            <div key={s.step} className="qx-card p-5 space-y-2">
              <span className="text-xs font-bold tracking-wider text-amberwarm-burnt uppercase">
                Step {s.step}
              </span>
              <h3 className="font-semibold text-charcoal">{s.title}</h3>
              <p className="text-sm text-muted-ink leading-relaxed">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Algorithm Preview */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-charcoal">Five Scheduling Policies</h2>
            <p className="text-sm text-muted-ink">
              Evaluated fairly on the exact same deep-copied source workload in Seeded Replay mode.
            </p>
          </div>
          <Link href="/algorithms" className="text-sm font-medium text-teal hover:underline">
            Compare equations &amp; trade-offs →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {ALGO_PREVIEW.map((a) => (
            <div key={a.name} className="qx-card p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-charcoal">{a.name}</span>
                <span className="rounded-md bg-surface border border-warm-border px-2 py-0.5 text-[11px] font-medium text-muted-ink">
                  {a.tag}
                </span>
              </div>
              <p className="text-xs text-muted-ink leading-relaxed">{a.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Academic Context */}
      <section className="qx-card p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-charcoal">
            Department of Computer Science and Engineering · International Islamic University Chittagong
          </h2>
          <p className="text-sm text-muted-ink">
            Developed by Rudra Arindom Niloy, Ifthekar Uddin Jewel, and Raihan Mostafa Ohi.
            Designed for classroom demonstrations, reproducible benchmarks, and hands-on OS lab exercises.
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary shrink-0">
          Launch Interactive Demo
        </Link>
      </section>
    </div>
  );
}
