import Link from "next/link";
import { BrandMark } from "./BrandMark";

export function PublicFooter() {
  return (
    <footer className="border-t border-warm-border bg-card mt-16">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <BrandMark />
            <p className="text-sm text-muted-ink max-w-md leading-relaxed">
              Developed by <strong className="text-charcoal font-medium">Rudra Arindom Niloy</strong>,{" "}
              <strong className="text-charcoal font-medium">Ifthekar Uddin Jewel</strong>, and{" "}
              <strong className="text-charcoal font-medium">Raihan Mostafa Ohi</strong>.
              <br />
              Department of Computer Science and Engineering, International Islamic University Chittagong.
            </p>
            <p className="text-xs text-subtle-ink bg-surface border border-warm-border rounded-lg px-3 py-2 inline-block">
              Simulation only — packet traffic, bandwidth, workers, buffer, memory frames and disk
              tracks are virtual. QueueX does not capture real network packets or modify host hardware.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
              Platform
            </h3>
            <ul className="space-y-1.5 text-sm text-charcoal">
              <li><Link href="/features" className="hover:text-teal">Features</Link></li>
              <li><Link href="/how-it-works" className="hover:text-teal">How It Works</Link></li>
              <li><Link href="/algorithms" className="hover:text-teal">Scheduling Algorithms</Link></li>
              <li><Link href="/os-concepts" className="hover:text-teal">OS Concepts</Link></li>
              <li><Link href="/demo" className="hover:text-teal">Live Guest Demo</Link></li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
              Resources
            </h3>
            <ul className="space-y-1.5 text-sm text-charcoal">
              <li><Link href="/documentation" className="hover:text-teal">Documentation</Link></li>
              <li><Link href="/about" className="hover:text-teal">About QueueX</Link></li>
              <li><Link href="/contact" className="hover:text-teal">Contact &amp; Feedback</Link></li>
              <li><Link href="/privacy" className="hover:text-teal">Privacy Notice</Link></li>
              <li><Link href="/terms" className="hover:text-teal">Terms of Use</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-warm-divider flex flex-col sm:flex-row justify-between items-center gap-2 text-xs text-subtle-ink">
          <span>QueueX V3 — Educational Operating Systems Simulator</span>
          <span>Next.js App Router · FastAPI Engine · Supabase PostgreSQL</span>
        </div>
      </div>
    </footer>
  );
}
