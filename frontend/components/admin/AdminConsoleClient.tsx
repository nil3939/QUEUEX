"use client";

import { useCallback, useEffect, useState } from "react";
import { queuexApi } from "@/lib/api/queuex";

type AdminSection = "overview" | "users" | "audit" | "health";

export function AdminConsoleClient({
  token,
  initialSection = "overview",
}: {
  token: string;
  initialSection?: AdminSection;
}) {
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState("");
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      const [ov, us, au, hl] = await Promise.all([
        queuexApi.adminOverview(token),
        queuexApi.adminUsers(token, search),
        queuexApi.adminAuditLogs(token),
        queuexApi.adminSystemHealth(token),
      ]);
      setOverview(ov);
      setUsers(us.items);
      setAuditLogs(au.items);
      setHealth(hl);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to fetch admin data.");
    } finally {
      setLoading(false);
    }
  }, [token, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRoleChange(userId: string, role: "user" | "operator" | "admin") {
    const reason = window.prompt(`Reason for changing role to ${role}:`, "Lab administration update");
    if (!reason || reason.trim().length < 3) return;
    try {
      await queuexApi.adminChangeRole(token, userId, role, reason.trim());
      setMsg(`Role updated to ${role} and audited.`);
      await loadData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Role update failed.");
    }
  }

  async function handleStatusChange(userId: string, account_status: "active" | "suspended") {
    const reason = window.prompt(`Reason for setting status to ${account_status}:`, "Account review");
    if (!reason || reason.trim().length < 3) return;
    try {
      await queuexApi.adminChangeStatus(token, userId, account_status, reason.trim());
      setMsg(`Account status set to ${account_status} and audited.`);
      await loadData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Status update failed.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["overview", "Overview"],
            ["users", "User Management"],
            ["audit", "Audit Logs"],
            ["health", "System Health"],
          ] as [AdminSection, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSection(k)}
            className={section === k ? "qx-btn-primary py-1.5 text-xs" : "qx-btn-secondary py-1.5 text-xs"}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-lg border border-teal-border bg-teal-soft/50 px-3 py-2 text-xs font-medium text-teal">
          {msg}
        </div>
      )}

      {loading && <div className="qx-card p-6 text-xs text-muted-ink">Loading live platform telemetry...</div>}

      {!loading && section === "overview" && overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="qx-card p-5 space-y-1">
            <span className="text-xs text-muted-ink">Total Accounts</span>
            <div className="text-2xl font-bold tabular-nums">{String(overview.total_accounts)}</div>
            <div className="text-[11px] text-muted-ink">
              Active: {String(overview.active_accounts)} · Suspended: {String(overview.suspended_accounts)}
            </div>
          </div>
          <div className="qx-card p-5 space-y-1">
            <span className="text-xs text-muted-ink">Simulations / Active Runs</span>
            <div className="text-2xl font-bold text-teal tabular-nums">
              {String(overview.total_simulations)} / {String(overview.active_runs)}
            </div>
          </div>
          <div className="qx-card p-5 space-y-1">
            <span className="text-xs text-muted-ink">Active Lab Sessions</span>
            <div className="text-2xl font-bold text-amberwarm-burnt tabular-nums">
              {String(overview.active_lab_sessions)}
            </div>
          </div>
          <div className="qx-card p-5 space-y-1">
            <span className="text-xs text-muted-ink">WebSocket Clients</span>
            <div className="text-2xl font-bold tabular-nums">{String(overview.ws_connections)}</div>
          </div>
        </div>
      )}

      {!loading && section === "users" && (
        <div className="qx-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-charcoal">Registered Accounts ({users.length})</h2>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or role..."
              className="qx-input text-xs w-64"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-warm-border text-left text-muted-ink">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const uid = String(u.id);
                  const role = String(u.role || "user");
                  const status = String(u.account_status || "active");
                  return (
                    <tr key={uid} className="border-b border-warm-divider">
                      <td className="py-2 pr-3 font-medium text-charcoal">
                        {String(u.full_name || uid.slice(0, 8))}
                      </td>
                      <td className="py-2 pr-3 uppercase font-mono font-semibold text-teal">{role}</td>
                      <td className="py-2 pr-3 uppercase text-[11px]">{status}</td>
                      <td className="py-2 flex flex-wrap gap-1.5">
                        {role === "user" && (
                          <button type="button" onClick={() => void handleRoleChange(uid, "operator")} className="qx-btn-teal-soft py-1 px-2 text-[11px]">
                            Promote → Operator
                          </button>
                        )}
                        {role === "operator" && (
                          <button type="button" onClick={() => void handleRoleChange(uid, "user")} className="qx-btn-secondary py-1 px-2 text-[11px]">
                            Demote → User
                          </button>
                        )}
                        {status === "active" ? (
                          <button type="button" onClick={() => void handleStatusChange(uid, "suspended")} className="qx-btn-danger py-1 px-2 text-[11px]">
                            Suspend
                          </button>
                        ) : (
                          <button type="button" onClick={() => void handleStatusChange(uid, "active")} className="qx-btn-secondary py-1 px-2 text-[11px]">
                            Reactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && section === "audit" && (
        <div className="qx-card p-5 overflow-x-auto">
          <h2 className="text-sm font-bold text-charcoal mb-3">Platform Audit Log</h2>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-warm-border text-left text-muted-ink">
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2 pr-3">Reason</th>
                <th className="py-2">Timestamp (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-subtle-ink">No audit entries recorded yet.</td>
                </tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={String(l.id)} className="border-b border-warm-divider">
                    <td className="py-2 pr-3 font-mono font-semibold text-charcoal">{String(l.action)}</td>
                    <td className="py-2 pr-3 font-mono text-muted-ink">{String(l.target_type)}:{String(l.target_id).slice(0, 8)}</td>
                    <td className="py-2 pr-3 text-muted-ink">{String(l.reason || "—")}</td>
                    <td className="py-2 font-mono text-[11px] text-subtle-ink">{String(l.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {!loading && section === "health" && health && (
        <div className="qx-card p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-charcoal">Backend &amp; Database Diagnostics</h2>
          <pre className="rounded-lg bg-surface border border-warm-border p-4 overflow-x-auto font-mono text-[11px] text-charcoal">
            {JSON.stringify(health, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
