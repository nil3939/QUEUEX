import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Cpu,
  HardDrive,
  Layers,
  Lock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

const FEATURE_CARDS = [
  {
    icon: Cpu,
    title: "Scheduling Policies",
    desc: "Compare FCFS, SJF, Round Robin (q=4), Priority, ASPS v2, and ASPS v3 on identical seeded workloads.",
  },
  {
    icon: ShieldAlert,
    title: "Emergency Lane Allocation",
    desc: "Guided step-by-step visualization showing how reserved virtual Wi-Fi slots admit emergencies even when normal slots are full.",
  },
  {
    icon: Layers,
    title: "Bounded Buffer & Workers",
    desc: "Bandwidth-derived normal and locked emergency slots protected by real Lock and Semaphore primitives.",
  },
  {
    icon: Activity,
    title: "Decision Inspector & Traces",
    desc: "Inspect why each packet was selected, step through full packet lifecycles, and highlight execution on the Gantt chart.",
  },
  {
    icon: HardDrive,
    title: "Banker, Pager & Disk Labs",
    desc: "Interactive Banker's safety checks, FIFO/LRU/Clock/Optimal page replacement, and virtual 0–199 disk scheduling.",
  },
  {
    icon: Sparkles,
    title: "12 Ready-Made Experiments",
    desc: "Launch guided OS lab scenarios immediately with zero login required — from FCFS Convoy Effect to Multi-Worker Throughput.",
  },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Configure Virtual Workload",
    text: "Choose producers (1–30), virtual bandwidth (10–100 Mbps), workers, seed, and Guided playback speed.",
  },
  {
    step: "02",
    title: "Run Deterministic Engine",
    text: "FastAPI executes the 7-stage OS tick loop with real Locks, Semaphores, and Banker safety checks.",
  },
  {
    step: "03",
    title: "Observe Every Stage",
    text: "Step through buffer admission, emergency detection, worker execution, and decision explanations live.",
  },
  {
    step: "04",
    title: "Compare & Export",
    text: "Compare measured outcomes across policies, run the Recommender, and download A4 PDF or CSV reports.",
  },
];

const ALGO_PREVIEW = [
  { name: "FCFS", tag: "FIFO Order", summary: "Simple arrival-order service; long early packets can cause convoy delays." },
  { name: "SJF", tag: "Shortest Burst", summary: "Minimizes average wait for short bursts, but long packets risk starvation." },
  { name: "RR (q=4)", tag: "Time-Sliced", summary: "Fair 4-tick quantum rotation; repeated requeuing can raise deadline misses." },
  { name: "PRIORITY", tag: "Strict Priority", summary: "Highest priority (5) first; no aging, so low-priority packets can starve." },
  { name: "ASPS v2 / v3", tag: "Adaptive Score", summary: "Combines priority, deadline urgency, aging rescue, and burst intelligence to curb starvation." },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 space-y-16">
      {/* Hero */}
      <section className="qx-card p-8 sm:p-12">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-border bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
            <Lock className="h-3.5 w-3.5" />
            Operating Systems Learning &amp; Simulation Platform
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-charcoal leading-tight">
            Adaptive Packet Scheduling &amp; Starvation Prevention Simulator
          </h1>
          <p className="text-base sm:text-lg text-muted-ink leading-relaxed">
            QueueX helps students clearly see what happens inside an Operating Systems scheduler:
            which packet was selected, why it won, how bounded buffers and emergency Wi-Fi capacity
            allocation work, and how scheduling policies compare — directly in your browser with no
            account required.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/demo" className="qx-btn-primary px-5 py-2.5">
              Open Simulator
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/experiments" className="qx-btn-amber px-5 py-2.5">
              Try Simulation Templates
            </Link>
            <Link href="/algorithms" className="qx-btn-secondary px-5 py-2.5">
              Explore QueueX
            </Link>
          </div>
          <p className="text-xs text-subtle-ink pt-2">
            Educational simulator notice: QueueX models virtual packet traffic, network bandwidth,
            buffer slots, workers, memory frames, and disk tracks. It does not capture real network
            packets or control physical Wi-Fi hardware.
          </p>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-charcoal">Core Simulator Capabilities</h2>
          <p className="text-sm text-muted-ink">
            Interactive visualizations backed by a deterministic Python FastAPI Operating Systems engine.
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
              Every visual counter, chart point, and decision explanation comes directly from the backend engine.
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
            <h2 className="text-2xl font-bold text-charcoal">Scheduling Policies</h2>
            <p className="text-sm text-muted-ink">
              Evaluated fairly on identical deep-copied source workloads in Seeded Replay mode.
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

      {/* Team & Launch Banner */}
      <section className="qx-card p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-charcoal">
            Operating Systems Learning &amp; Simulation Platform
          </h2>
          <p className="text-sm text-muted-ink">
            Developed by Rudra Arindom Niloy, Ifthekar Uddin Jewel, and Raihan Mostafa Ohi
            (International Islamic University Chittagong). Ready for classroom demonstrations and hands-on OS labs.
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary shrink-0">
          Open Simulator
        </Link>
      </section>
    </div>
  );
}
