import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About QueueX",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-8">
      <header className="space-y-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">About</span>
        <h1 className="text-3xl font-bold text-charcoal">
          Academic Motivation &amp; Simulation Scope
        </h1>
        <p className="text-muted-ink leading-relaxed">
          QueueX was developed by Rudra Arindom Niloy, Ifthekar Uddin Jewel, and Raihan Mostafa Ohi
          (International Islamic University Chittagong) to make abstract Operating Systems mechanisms
          concrete, observable, and reproducible.
        </p>
      </header>

      <section className="qx-card p-6 space-y-3">
        <h2 className="text-lg font-semibold text-charcoal">Learning Objectives</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-muted-ink">
          <li>Compare classical scheduling policies (FCFS, SJF, RR, Priority) against adaptive scheduling (ASPS v2 and ASPS v3) on identical seeded workloads.</li>
          <li>See step-by-step how bounded buffers, normal Wi-Fi capacity pools, and locked emergency slots admit and process critical traffic even when normal capacity is full.</li>
          <li>Inspect Banker&apos;s safety sequences, wait-for graph cycle detection, and automatic deadlock recovery.</li>
          <li>Explore logical memory frame allocation, page replacement (FIFO, LRU, Clock, Optimal), virtual disk scheduling (FCFS, SSTF, SCAN, C-SCAN), and educational OS protection matrices.</li>
        </ul>
      </section>

      <section className="qx-card p-6 space-y-3 border-amberwarm/40 bg-amberwarm-soft/30">
        <h2 className="text-lg font-semibold text-charcoal">Simulation-Only Scope</h2>
        <p className="text-sm text-muted-ink leading-relaxed">
          All packets, virtual Wi-Fi bandwidth tiers, worker threads, buffer slots, memory frames,
          and disk tracks in QueueX are strictly virtual teaching models executed in the Python simulation engine.
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-ink">
          <li>Does NOT capture or inspect real network packets or connect to your physical Wi-Fi router.</li>
          <li>Does NOT measure real Internet throughput or modify kernel/network settings.</li>
          <li>Does NOT manage host physical RAM or read/modify real disk sectors or files.</li>
        </ul>
      </section>
    </div>
  );
}
