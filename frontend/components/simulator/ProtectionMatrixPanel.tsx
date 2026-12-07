"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { ProtectionDemoCheckResult } from "@/types/queuex";

const ROLES = ["User", "Operator", "Admin"] as const;
const ACTIONS = [
  { key: "start_pause_sim", label: "Start / Pause Sim" },
  { key: "emergency_override", label: "Emergency Override" },
  { key: "manage_users", label: "Manage Users" },
  { key: "view_audit", label: "View Audit Logs" },
] as const;

const MATRIX: Record<(typeof ROLES)[number], Record<string, boolean>> = {
  User: {
    start_pause_sim: true,
    emergency_override: false,
    manage_users: false,
    view_audit: true,
  },
  Operator: {
    start_pause_sim: true,
    emergency_override: false,
    manage_users: false,
    view_audit: true,
  },
  Admin: {
    start_pause_sim: true,
    emergency_override: true,
    manage_users: true,
    view_audit: true,
  },
};

export function ProtectionMatrixPanel({
  token,
  demoRole,
  onChangeDemoRole,
}: {
  token: string;
  demoRole: "user" | "operator" | "admin";
  onChangeDemoRole: (role: "user" | "operator" | "admin") => void;
}) {
  const [checkResult, setCheckResult] = useState<ProtectionDemoCheckResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function inspectCell(role: (typeof ROLES)[number], actionKey: string) {
    setLoading(true);
    try {
      const res = await queuexApi.checkProtectionDemo(token, role, actionKey);
      setCheckResult(res);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-charcoal flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-teal" />
            Protection Matrix (Access Control Matrix)
          </h4>
          <p className="text-xs text-muted-ink">
            Click any cell to inspect why a Demo Role is allowed or denied by the OS protection rule.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-control border border-warm-border bg-surface p-1">
          {(["user", "operator", "admin"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeDemoRole(r)}
              className={`px-2.5 py-1 rounded text-xs font-semibold capitalize qx-smooth ${
                demoRole === r ? "bg-teal text-white" : "text-charcoal hover:bg-card"
              }`}
            >
              Demo Role: {r}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-control border border-amberwarm/40 bg-amberwarm-soft/50 px-3 py-2 text-xs text-charcoal">
        <strong>Educational Demo Only:</strong> Role switching is an educational demonstration, not
        production account authentication.
      </div>

      <div className="qx-surface p-3 overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-warm-border text-muted-ink">
              <th className="py-2 pr-3">Domain / Demo Role</th>
              {ACTIONS.map((a) => (
                <th key={a.key} className="py-2 px-2 text-center">
                  {a.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROLES.map((roleName) => {
              const isSelected = roleName.toLowerCase() === demoRole;
              return (
                <tr
                  key={roleName}
                  className={`border-b border-warm-border/60 ${
                    isSelected ? "bg-teal-soft/35" : ""
                  }`}
                >
                  <td className="py-2 pr-3 font-bold text-charcoal">
                    {roleName} {isSelected ? "(Active Demo)" : ""}
                  </td>
                  {ACTIONS.map((a) => {
                    const allowed = MATRIX[roleName][a.key];
                    return (
                      <td key={a.key} className="py-2 px-2 text-center">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void inspectCell(roleName, a.key)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border qx-smooth ${
                            allowed
                              ? "bg-teal-soft text-teal border-teal-border hover:bg-teal hover:text-white"
                              : "bg-status-critical-soft text-status-critical border-status-critical/30 hover:bg-status-critical hover:text-white"
                          }`}
                        >
                          {allowed ? "Allow" : "Deny"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {checkResult && (
        <div
          className={`rounded-card border p-3.5 text-xs space-y-1 ${
            checkResult.allowed
              ? "border-teal-border bg-teal-soft/45 text-charcoal"
              : "border-status-critical/30 bg-status-critical-soft/60 text-charcoal"
          }`}
        >
          <div className="font-bold">
            {checkResult.demo_role} → {checkResult.action}:{" "}
            <span className={checkResult.allowed ? "text-teal" : "text-status-critical"}>
              {checkResult.allowed ? "ALLOWED" : "DENIED"}
            </span>
          </div>
          <p>{checkResult.reason}</p>
          <p className="text-[11px] text-muted-ink">{checkResult.note}</p>
        </div>
      )}
    </div>
  );
}
