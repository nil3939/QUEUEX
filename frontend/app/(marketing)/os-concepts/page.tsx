import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "OS Concepts",
};

const MODULES = [
  {
    title: "CPU & Packet Scheduling",
    status: "Interactive Lab",
    desc: "Compare non-preemptive (FCFS, SJF, Priority), time-sliced (RR q=4), and adaptive scoring (ASPS v2) schedulers on deterministic workloads.",
    href: "/demo",
  },
  {
    title: "Synchronization & Bounded Buffer",
    status: "Interactive Lab",
    desc: "Real threading.Lock protects buffer slot mutation while threading.Semaphore tracks free slots and ready packets. Normal packets drop immediately when normal slots are full.",
    href: "/demo",
  },
  {
    title: "Starvation & Aging Rescue",
    status: "Interactive Lab",
    desc: "Low-priority packets behind a continuous high-priority stream wait >25 ticks under PRIORITY (turning the Fairness Meter red). Switching to ASPS applies aging (A = min(waited × 5, 100)) on the exact same workload.",
    href: "/demo",
  },
  {
    title: "Banker's Algorithm & Deadlock Recovery",
    status: "Interactive Lab",
    desc: "Virtual worker_slot and buffer_slot requests undergo Banker safety validation. Wait-for graph cycles trigger rollback of the newest request and preemption to restore a safe sequence.",
    href: "/demo",
  },
  {
    title: "Memory Frames & Page Replacement",
    status: "Interactive Lab",
    desc: "Buffer slots model logical memory frames with first-fit allocation. Admitted packet IDs form a trace evaluated across FIFO, LRU, Clock (Second Chance), and Optimal.",
    href: "/demo",
  },
  {
    title: "Disk Scheduling Lab (Tracks 0–199)",
    status: "Interactive Lab",
    desc: "Independent virtual disk simulator comparing FCFS, SSTF, SCAN, and C-SCAN head movement without touching real files or hardware.",
    href: "/demo",
  },
  {
    title: "OS Protection Access Matrix vs Platform RBAC",
    status: "Interactive Lab",
    desc: "Learn how an OS Access Matrix maps roles to actions, and how QueueX separates the educational matrix from real server-enforced Supabase Auth + RLS.",
    href: "/demo",
  },
];

export default function OsConceptsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Curriculum</span>
        <h1 className="text-3xl font-bold text-charcoal">Operating Systems Learning Modules</h1>
        <p className="text-muted-ink">
          Each concept below is directly connected to a live panel inside the QueueX simulator.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {MODULES.map((m) => (
          <div key={m.title} className="qx-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-charcoal">{m.title}</h2>
                <span className="rounded-full bg-teal-soft border border-teal-border px-2.5 py-0.5 text-[11px] font-semibold text-teal shrink-0">
                  {m.status}
                </span>
              </div>
              <p className="text-sm text-muted-ink leading-relaxed">{m.desc}</p>
            </div>
            <Link href={m.href} className="text-xs font-semibold text-teal hover:underline">
              Open in Simulator →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
