import Link from "next/link";
import { Play, Users } from "lucide-react";
import { DemoRoleBanner } from "@/components/layout/DemoRoleBanner";

export default function OperatorDemoDashboardPage() {
  return (
    <div className="space-y-6">
      <DemoRoleBanner role="Operator" />

      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-charcoal">Role Preview: Lab Operator View</h1>
          <p className="text-sm text-muted-ink">
            Demonstrates how an OS lab facilitator coordinates classroom demonstrations and views session logs.
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary">
          <Play className="h-4 w-4" />
          Open Simulator
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="qx-card p-5 space-y-1.5">
          <Users className="h-5 w-5 text-teal" />
          <h2 className="font-semibold text-charcoal">Classroom Presets &amp; Templates</h2>
          <p className="text-xs text-muted-ink">Run Normal, Heavy Flood, Starvation, Emergency Drill, or any of the 12 OS experiment templates.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-teal uppercase">Allowed</span>
          <h2 className="font-semibold text-charcoal">Run &amp; Inspect Audit Logs</h2>
          <p className="text-xs text-muted-ink">Monitor buffer allocation, packet traces, and fairness metrics in Guided or Presentation Mode.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-status-critical uppercase">Denied in OS Matrix</span>
          <h2 className="font-semibold text-charcoal">Manual Emergency Override</h2>
          <p className="text-xs text-muted-ink">Operators rely on automatic emergency detection; manual emergency override requires Admin role.</p>
        </div>
      </div>
    </div>
  );
}
