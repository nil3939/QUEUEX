import Link from "next/link";
import { Activity, FlaskConical, Lock, Play, Shield } from "lucide-react";
import { DemoRoleBanner } from "@/components/layout/DemoRoleBanner";

export default function UserDemoDashboardPage() {
  return (
    <div className="space-y-6">
      <DemoRoleBanner role="User" />

      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-charcoal">Role Preview: Student / User View</h1>
          <p className="text-sm text-muted-ink">
            Demonstrates standard learner capabilities in the OS Protection Matrix without needing an account.
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary">
          <Play className="h-4 w-4" />
          Open Simulator
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-teal uppercase">Allowed</span>
          <h2 className="font-semibold text-charcoal">Personal Simulations</h2>
          <p className="text-xs text-muted-ink">Run FCFS, SJF, RR, Priority, ASPS v2, and ASPS v3 in an isolated browser session.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-teal uppercase">Allowed</span>
          <h2 className="font-semibold text-charcoal">Trace, Inspector &amp; PDF</h2>
          <p className="text-xs text-muted-ink">Inspect packet decisions, step through traces, and export PDF/CSV reports for your session.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-status-critical uppercase">Denied in OS Matrix</span>
          <h2 className="font-semibold text-charcoal">Manual Emergency Override</h2>
          <p className="text-xs text-muted-ink">Emergency lane activates automatically on eligible packets; manual override is Admin-only.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/experiments" className="qx-card p-5 hover:border-teal transition flex items-start gap-3">
          <FlaskConical className="h-5 w-5 text-teal shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-charcoal text-sm">OS Experiment Library (12 Templates)</h3>
            <p className="text-xs text-muted-ink">Launch Convoy Effect, Starvation Rescue, Emergency Buffer, Banker, and Disk templates.</p>
          </div>
        </Link>
        <Link href="/app" className="qx-card p-5 hover:border-teal transition flex items-start gap-3">
          <Activity className="h-5 w-5 text-amberwarm-burnt shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-charcoal text-sm">Protection Matrix Simulation</h3>
            <p className="text-xs text-muted-ink">Open the simulator and inspect the Protection Matrix tab under different Demo Roles.</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
