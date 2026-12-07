import Link from "next/link";
import { Play, Shield } from "lucide-react";
import { DemoRoleBanner } from "@/components/layout/DemoRoleBanner";

export default function AdminDemoDashboardPage() {
  return (
    <div className="space-y-6">
      <DemoRoleBanner role="Admin" />

      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-charcoal">Role Preview: Admin Protection View</h1>
          <p className="text-sm text-muted-ink">
            Educational demonstration of highest OS Protection Matrix privileges (no production user records or secrets are exposed).
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary">
          <Play className="h-4 w-4" />
          Open Simulator
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="qx-card p-5 space-y-1.5">
          <Shield className="h-5 w-5 text-teal" />
          <h2 className="font-semibold text-charcoal">All 5 OS Matrix Actions Allowed</h2>
          <p className="text-xs text-muted-ink">Run simulation, trigger manual emergency demo, change config, view audit log, and audit emergency use.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-teal uppercase">Demo Only</span>
          <h2 className="font-semibold text-charcoal">Revoke / Restore Rules</h2>
          <p className="text-xs text-muted-ink">Inside the simulator&apos;s Protection Matrix tab, Admin preview can toggle simulated permission cells.</p>
        </div>
        <div className="qx-card p-5 space-y-1.5">
          <span className="text-xs font-semibold text-amberwarm-burnt uppercase">Scope Boundary</span>
          <h2 className="font-semibold text-charcoal">No Production Account Data</h2>
          <p className="text-xs text-muted-ink">This open-access learning app does not store or expose personal account credentials or private user records.</p>
        </div>
      </div>
    </div>
  );
}
