"use client";

import { useState } from "react";
import { ShieldAlert, Lock, Cpu, HardDrive, FileText, Download, AlertTriangle, Sparkles, HelpCircle, Search, Compass, FileDown } from "lucide-react";
import { QUEUEX_API_URL, queuexApi } from "@/lib/api/queuex";
import type { DiskDirection, PlatformRole, SimulationEvent, SimulationSnapshot } from "@/types/queuex";
import { AspsV3Panel } from "./AspsV3Panel";
import { DecisionInspectorPanel } from "./DecisionInspectorPanel";
import { PacketTraceExplorer } from "./PacketTraceExplorer";
import { RecommendationPanel } from "./RecommendationPanel";

type TabKey = "inspector" | "trace" | "recommend" | "asps_v3" | "emergency" | "banker" | "pager" | "disk" | "protection" | "audit";

export function AdvancedOsTabs({
  snapshot,
  token,
  role,
  isGuestDemo,
  onSnapshotUpdate,
  onHighlightPacket,
}: {
  snapshot: SimulationSnapshot;
  token: string;
  role: PlatformRole;
  isGuestDemo?: boolean;
  onSnapshotUpdate: (s: SimulationSnapshot) => void;
  onHighlightPacket?: (packetId: string | null) => void;
}) {
  const [tab, setTab] = useState<TabKey>("inspector");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [emgToken, setEmgToken] = useState("");
  const [emgMsg, setEmgMsg] = useState<string | null>(null);

  // Pager state
  const [frames, setFrames] = useState(3);
  const [pagerData, setPagerData] = useState<Record<string, unknown> | null>(null);
  const [pagerLoading, setPagerLoading] = useState(false);

  // Disk lab state
  const [diskQueueText, setDiskQueueText] = useState("82, 170, 43, 140, 24, 16, 190");
  const [diskHead, setDiskHead] = useState(50);
  const [diskDir, setDiskDir] = useState<DiskDirection>("right");
  const [diskData, setDiskData] = useState<Record<string, unknown> | null>(null);
  const [diskError, setDiskError] = useState<string | null>(null);

  // Protection matrix state
  const [matrixData, setMatrixData] = useState<Record<string, unknown> | null>(null);
  const [matrixMsg, setMatrixMsg] = useState<string | null>(null);

  // Audit state
  const [auditItems, setAuditItems] = useState<SimulationEvent[]>([]);

  async function loadPager(f = frames) {
    setPagerLoading(true);
    try {
      const res = await queuexApi.getPager(token, snapshot.simulation_id, f);
      setPagerData(res);
    } finally {
      setPagerLoading(false);
    }
  }

  async function runDisk() {
    setDiskError(null);
    const parsed = diskQueueText
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n));
    if (parsed.length === 0) {
      setDiskError("Enter comma-separated tracks between 0 and 199.");
      return;
    }
    try {
      const res = await queuexApi.runDiskLab(token, parsed, diskHead, diskDir);
      setDiskData(res);
    } catch (err) {
      setDiskError(err instanceof Error ? err.message : "Disk lab error");
    }
  }

  async function loadProtection() {
    const res = await queuexApi.getProtection(token);
    setMatrixData(res);
  }

  async function togglePermission(targetRole: "Admin" | "Operator" | "User", action: string, allowed: boolean) {
    setMatrixMsg(null);
    try {
      const updated = await queuexApi.revokeProtection(token, targetRole, action, allowed);
      setMatrixData(updated);
      setMatrixMsg(`Updated ${targetRole} · ${action} → ${allowed ? "Allowed" : "Denied"}`);
    } catch (err) {
      setMatrixMsg(err instanceof Error ? err.message : "Failed to update permission");
    }
  }

  async function loadAudit() {
    const res = await queuexApi.getAudit(token, snapshot.simulation_id);
    setAuditItems(res.items);
  }

  async function handleManualEmergency() {
    setEmgMsg(null);
    try {
      const res = await queuexApi.triggerEmergencyTest(token, snapshot.simulation_id, emgToken);
      onSnapshotUpdate(res.snapshot);
      setEmgMsg("Manual emergency lane activated (60-tick countdown started).");
      setEmgToken("");
    } catch (err) {
      setEmgMsg(err instanceof Error ? err.message : "Override denied");
    }
  }

  async function handleRevokeEmergency() {
    setEmgMsg(null);
    try {
      const res = await queuexApi.revokeEmergencyEarly(token, snapshot.simulation_id);
      onSnapshotUpdate(res.snapshot);
      setEmgMsg("Emergency lane revoked early.");
    } catch (err) {
      setEmgMsg(err instanceof Error ? err.message : "Revoke failed");
    }
  }

  const tabs: { key: TabKey; label: string; icon: typeof ShieldAlert }[] = [
    { key: "inspector", label: "Why Selected?", icon: HelpCircle },
    { key: "trace", label: "Packet Trace", icon: Search },
    { key: "recommend", label: "Recommender", icon: Compass },
    { key: "asps_v3", label: "ASPS v3 & Benchmarks", icon: Sparkles },
    { key: "emergency", label: "Emergency Lane", icon: ShieldAlert },
    { key: "banker", label: "Banker & Deadlock", icon: AlertTriangle },
    { key: "pager", label: "Memory & Pager", icon: Cpu },
    { key: "disk", label: "Disk Lab", icon: HardDrive },
    { key: "protection", label: "Protection Matrix", icon: Lock },
    { key: "audit", label: "Audit & Reports", icon: FileText },
  ];

  return (
    <section className="qx-card overflow-hidden">
      <div className="flex flex-wrap gap-1 border-b border-warm-border bg-surface/70 px-3 py-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                if (t.key === "pager") void loadPager();
                if (t.key === "protection") void loadProtection();
                if (t.key === "audit") void loadAudit();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-card text-teal border border-warm-border shadow-sm"
                  : "text-muted-ink hover:text-charcoal"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-5">
        {tab === "inspector" && <DecisionInspectorPanel snapshot={snapshot} token={token} />}
        {tab === "trace" && (
          <PacketTraceExplorer
            snapshot={snapshot}
            token={token}
            onHighlightPacket={onHighlightPacket}
          />
        )}
        {tab === "recommend" && <RecommendationPanel snapshot={snapshot} token={token} />}
        {/* 0. ASPS V3 & BENCHMARKS */}
        {tab === "asps_v3" && <AspsV3Panel snapshot={snapshot} token={token} />}

        {/* 1. EMERGENCY */}
        {tab === "emergency" && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4 text-sm">
              <div className="qx-surface p-3">
                <div className="text-xs text-muted-ink">Lane Status</div>
                <div className={`font-bold ${snapshot.emergency.active ? "text-status-critical" : "text-charcoal"}`}>
                  {snapshot.emergency.active ? "ACTIVE" : "Inactive"}
                </div>
              </div>
              <div className="qx-surface p-3">
                <div className="text-xs text-muted-ink">Countdown</div>
                <div className="font-bold tabular-nums">{snapshot.emergency.countdown} ticks</div>
              </div>
              <div className="qx-surface p-3">
                <div className="text-xs text-muted-ink">Trigger Packet</div>
                <div className="font-semibold">
                  {snapshot.emergency.trigger_packet_id || "—"}
                  {snapshot.emergency.trigger_type ? ` (${snapshot.emergency.trigger_type})` : ""}
                </div>
              </div>
              <div className="qx-surface p-3">
                <div className="text-xs text-muted-ink">Reserved Worker</div>
                <div className="font-semibold">{snapshot.emergency.reserved_worker_state}</div>
              </div>
            </div>

            <p className="text-xs text-muted-ink">
              Automatic detection rule: <code className="font-mono text-charcoal">type ∈ &#123;hospital, fire, police, emergency_search&#125; AND (deadline − now ≤ 5)</code>. Auto-revokes 60 ticks after activation.
            </p>

            {role === "admin" ? (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-warm-divider">
                <input
                  type="password"
                  value={emgToken}
                  onChange={(e) => setEmgToken(e.target.value)}
                  placeholder="Admin override token (EMG-2026)"
                  className="qx-input text-xs w-60"
                />
                <button type="button" onClick={handleManualEmergency} className="qx-btn-danger py-1.5 text-xs">
                  Manual Override Test
                </button>
                {snapshot.emergency.active && (
                  <button type="button" onClick={handleRevokeEmergency} className="qx-btn-secondary py-1.5 text-xs">
                    Revoke Lane Early
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-subtle-ink">
                Manual emergency override is restricted to verified Admins. Automatic emergency detection applies to all runs.
              </p>
            )}
            {emgMsg && <p className="text-xs font-medium text-teal">{emgMsg}</p>}
          </div>
        )}

        {/* 2. BANKER & DEADLOCK */}
        {tab === "banker" && (
          <div className="space-y-4">
            {snapshot.banker.cycle_detected ? (
              <div className="rounded-lg border border-status-critical/40 bg-status-critical-soft p-3 text-xs text-status-critical font-semibold">
                Deadlock Cycle Detected: {snapshot.banker.cycle_path.join(" → ")}
              </div>
            ) : (
              <div className="rounded-lg border border-status-success/30 bg-status-success-soft p-3 text-xs text-status-success font-medium">
                No deadlock cycle detected in the current run. Virtual resources (worker_slot, buffer_slot) are in a{" "}
                {snapshot.banker.safe ? "SAFE" : "HELD"} state.
              </div>
            )}

            {snapshot.banker.last_recovery && (
              <div className="rounded-lg border border-amberwarm/40 bg-amberwarm-soft/60 p-3 text-xs text-charcoal">
                <strong>Last Recovery:</strong> {snapshot.banker.last_recovery}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="qx-surface p-3">
                <strong>Total Virtual Resources:</strong> worker_slot = {snapshot.banker.total_resources.worker_slot ?? 0}, buffer_slot = {snapshot.banker.total_resources.buffer_slot ?? 0}
              </div>
              <div className="qx-surface p-3">
                <strong>Available Now:</strong> worker_slot = {snapshot.banker.available.worker_slot ?? 0}, buffer_slot = {snapshot.banker.available.buffer_slot ?? 0}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-warm-border text-left text-muted-ink">
                    <th className="py-2 pr-3">Step</th>
                    <th className="py-2 pr-3">Worker</th>
                    <th className="py-2 pr-3">Need (W, B)</th>
                    <th className="py-2 pr-3">Work Before</th>
                    <th className="py-2">Work After</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.banker.safe_sequence.map((s) => (
                    <tr key={s.step} className="border-b border-warm-divider tabular-nums">
                      <td className="py-1.5 pr-3 font-mono">{s.step}</td>
                      <td className="py-1.5 pr-3 font-semibold">{s.worker_id}</td>
                      <td className="py-1.5 pr-3">({s.need.worker_slot}, {s.need.buffer_slot})</td>
                      <td className="py-1.5 pr-3">({s.work_before.worker_slot}, {s.work_before.buffer_slot})</td>
                      <td className="py-1.5 text-teal font-medium">({s.work_after.worker_slot}, {s.work_after.buffer_slot})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. MEMORY & PAGER */}
        {tab === "pager" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-ink">
                Logical first-fit frame model over admitted packet trace ({snapshot.admitted_trace_count} admitted packets; dropped packets excluded). Virtual teaching model only.
              </p>
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted-ink" htmlFor="pager-frames">Frames:</label>
                <select
                  id="pager-frames"
                  value={frames}
                  onChange={(e) => {
                    const f = Number(e.target.value);
                    setFrames(f);
                    void loadPager(f);
                  }}
                  className="qx-input py-1 text-xs"
                >
                  {[2, 3, 4, 5, 6].map((f) => (
                    <option key={f} value={f}>{f} frames</option>
                  ))}
                </select>
                <button type="button" onClick={() => void loadPager(frames)} className="qx-btn-secondary py-1 px-3 text-xs">
                  Refresh
                </button>
              </div>
            </div>

            {pagerLoading ? (
              <p className="text-xs text-muted-ink">Computing FIFO, LRU, Clock, and Optimal...</p>
            ) : pagerData && pagerData.algorithms && Object.keys(pagerData.algorithms as object).length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.values(
                  pagerData.algorithms as Record<
                    string,
                    { algorithm: string; faults: number; hits: number; steps: Array<{ step: number; page: string; status: string; frames: Array<string | null> }> }
                  >
                ).map((alg) => (
                  <div key={alg.algorithm} className="qx-surface p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-charcoal">{alg.algorithm}</span>
                      <span className="text-xs font-mono text-status-critical">
                        {alg.faults} faults
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-ink">Hits: {alg.hits}</div>
                    <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] font-mono">
                      {alg.steps.slice(0, 20).map((st) => (
                        <div key={st.step} className="flex justify-between border-b border-warm-divider/60 py-0.5">
                          <span>#{st.step} {st.page}</span>
                          <span className={st.status === "HIT" ? "text-status-success" : "text-amberwarm-burnt"}>
                            {st.status} [{st.frames.map((x) => x || "·").join(",")}]
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-subtle-ink">
                Start a simulation first so admitted packets generate a page trace.
              </p>
            )}
          </div>
        )}

        {/* 4. DISK LAB */}
        {tab === "disk" && (
          <div className="space-y-4">
            <p className="text-xs text-muted-ink">
              Independent virtual disk scheduling simulator (tracks 0–199). Never accesses real disks or host files.
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-ink">Track Queue (0–199)</label>
                <input
                  value={diskQueueText}
                  onChange={(e) => setDiskQueueText(e.target.value)}
                  className="qx-input w-full text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-ink">Head Start</label>
                <input
                  type="number"
                  min={0}
                  max={199}
                  value={diskHead}
                  onChange={(e) => setDiskHead(Number(e.target.value))}
                  className="qx-input w-full text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-muted-ink">Direction</label>
                <div className="flex gap-2">
                  <select
                    value={diskDir}
                    onChange={(e) => setDiskDir(e.target.value as DiskDirection)}
                    className="qx-input flex-1 text-xs"
                  >
                    <option value="right">Right (↑ 199)</option>
                    <option value="left">Left (↓ 0)</option>
                  </select>
                  <button type="button" onClick={runDisk} className="qx-btn-primary py-1.5 px-3 text-xs">
                    Run
                  </button>
                </div>
              </div>
            </div>

            {diskError && <p className="text-xs text-status-critical">{diskError}</p>}

            {diskData && Boolean(diskData.algorithms) && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.values(
                  diskData.algorithms as Record<
                    string,
                    { algorithm: string; total_head_movement: number; path: number[] }
                  >
                ).map((alg) => (
                  <div key={alg.algorithm} className="qx-surface p-3 space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{alg.algorithm}</span>
                      <span className="text-xs font-mono font-semibold text-teal">
                        {alg.total_head_movement} tracks
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-muted-ink break-words">
                      {alg.path.join(" → ")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. PROTECTION MATRIX */}
        {tab === "protection" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-ink">
              Educational OS Protection Access Matrix (Admin / Operator / User). Real platform security is enforced server-side by Supabase Auth, PostgreSQL RLS, and FastAPI RBAC.
            </p>
            {matrixMsg && <p className="text-xs font-medium text-teal">{matrixMsg}</p>}
            {matrixData && Boolean(matrixData.matrix) ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-warm-border text-left text-muted-ink">
                      <th className="py-2 pr-4">Action</th>
                      {(matrixData.roles as string[]).map((r) => (
                        <th key={r} className="py-2 pr-4">{r}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(matrixData.actions as string[]).map((act) => (
                      <tr key={act} className="border-b border-warm-divider">
                        <td className="py-2 pr-4 font-medium text-charcoal">{act}</td>
                        {(matrixData.roles as ("Admin" | "Operator" | "User")[]).map((r) => {
                          const cell = (
                            matrixData.matrix as Record<string, Record<string, { allowed: boolean; reason: string }>>
                          )[r][act];
                          return (
                            <td key={r} className="py-2 pr-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-md px-2 py-0.5 font-semibold ${
                                    cell.allowed
                                      ? "bg-teal-soft text-teal"
                                      : "bg-status-critical-soft text-status-critical"
                                  }`}
                                  title={cell.reason}
                                >
                                  {cell.allowed ? "Allow" : "Deny"}
                                </span>
                                {role === "admin" && r !== "Admin" && (
                                  <button
                                    type="button"
                                    onClick={() => void togglePermission(r, act, !cell.allowed)}
                                    className="text-[11px] underline text-muted-ink hover:text-charcoal"
                                  >
                                    {cell.allowed ? "Revoke" : "Restore"}
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-subtle-ink">Loading matrix...</p>
            )}
          </div>
        )}

        {/* 6. AUDIT & EXPORT */}
        {tab === "audit" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-ink">
                Sequenced simulation event journal (sessions = directories, events = records, CSV = export).
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void loadAudit()} className="qx-btn-secondary py-1 px-3 text-xs">
                  Refresh
                </button>
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={async () => {
                    setPdfBusy(true);
                    try {
                      await queuexApi.downloadPdfReport(token, snapshot.simulation_id);
                    } finally {
                      setPdfBusy(false);
                    }
                  }}
                  className="qx-btn-primary py-1 px-3 text-xs"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  {pdfBusy ? "Generating PDF..." : "Download PDF Report"}
                </button>
                {!isGuestDemo && (
                  <a
                    href={`${QUEUEX_API_URL}/api/simulations/${snapshot.simulation_id}/export.csv`}
                    target="_blank"
                    rel="noreferrer"
                    className="qx-btn-teal-soft py-1 px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </a>
                )}
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto overflow-x-auto border border-warm-border rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-surface sticky top-0">
                  <tr className="border-b border-warm-border text-left text-muted-ink">
                    <th className="p-2">Seq</th>
                    <th className="p-2">Tick</th>
                    <th className="p-2">Kind</th>
                    <th className="p-2">Packet</th>
                    <th className="p-2">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {auditItems.slice().reverse().slice(0, 120).map((ev) => (
                    <tr key={ev.seq} className="border-b border-warm-divider">
                      <td className="p-2 font-mono">{ev.seq}</td>
                      <td className="p-2 font-mono">{ev.tick}</td>
                      <td className="p-2 font-semibold">{ev.kind}</td>
                      <td className="p-2 font-mono">{ev.packet_id || "—"}</td>
                      <td className="p-2 text-muted-ink">{ev.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
