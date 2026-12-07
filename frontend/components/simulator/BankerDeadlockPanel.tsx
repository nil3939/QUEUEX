"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { SimulationSnapshot } from "@/types/queuex";

export function BankerDeadlockPanel({ snapshot }: { snapshot: SimulationSnapshot }) {
  const b = snapshot.banker;
  const workerIds = Object.keys(b.allocation || {});
  const resourceKeys = Object.keys(b.total_resources || { CPU: 4, BUF: 10, EMG: 2 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-charcoal">
            Banker&apos;s Algorithm &amp; Deadlock Detection
          </h4>
          <p className="text-xs text-muted-ink">
            Verifies whether every worker can finish without circular wait using Available, Allocation, Max, and Need vectors.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold border ${
            b.safe
              ? "bg-teal-soft text-teal border-teal-border"
              : "bg-status-critical-soft text-status-critical border-status-critical/30"
          }`}
        >
          {b.safe ? "SAFE STATE" : "UNSAFE / RECOVERY ACTIVE"}
        </span>
      </div>

      <div className="rounded-control border border-warm-border bg-surface px-3 py-2 text-[11px] text-muted-ink">
        Virtual OS resource model: CPU, BUF, and EMG counts track simulated worker reservations inside QueueX—not host OS threads.
      </div>

      {/* Resource Vector Summary */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="qx-surface p-3">
          <div className="text-[11px] font-semibold uppercase text-muted-ink">Total Resources</div>
          <div className="mt-1 font-mono text-xs text-charcoal">
            {resourceKeys.map((k) => `${k}: ${b.total_resources?.[k] ?? 0}`).join(" · ")}
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] font-semibold uppercase text-muted-ink">Available Vector</div>
          <div className="mt-1 font-mono text-xs font-bold text-teal">
            {resourceKeys.map((k) => `${k}: ${b.available?.[k] ?? 0}`).join(" · ")}
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] font-semibold uppercase text-muted-ink">Deadlock Recovery</div>
          <div className="mt-1 text-xs text-charcoal">
            {b.last_recovery || "No recovery preemption needed."}
          </div>
        </div>
      </div>

      {/* Allocation / Max / Need Matrix */}
      <div className="qx-surface p-3 overflow-x-auto">
        <h5 className="text-xs font-bold text-charcoal mb-2">
          Worker Resource Matrices (Allocation · Max · Need = Max - Allocation)
        </h5>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-warm-border text-muted-ink">
              <th className="py-1.5 pr-3">Worker</th>
              <th className="py-1.5 pr-3">Allocation ({resourceKeys.join("/")})</th>
              <th className="py-1.5 pr-3">Max Demand</th>
              <th className="py-1.5">Need</th>
            </tr>
          </thead>
          <tbody>
            {workerIds.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-3 text-center text-muted-ink">
                  No worker allocations recorded yet.
                </td>
              </tr>
            ) : (
              workerIds.map((wid) => (
                <tr key={wid} className="border-b border-warm-border/60 font-mono">
                  <td className="py-1.5 pr-3 font-bold text-charcoal">{wid}</td>
                  <td className="py-1.5 pr-3">
                    ({resourceKeys.map((k) => b.allocation?.[wid]?.[k] ?? 0).join(", ")})
                  </td>
                  <td className="py-1.5 pr-3">
                    ({resourceKeys.map((k) => b.max_demand?.[wid]?.[k] ?? 0).join(", ")})
                  </td>
                  <td className="py-1.5 text-teal font-semibold">
                    ({resourceKeys.map((k) => b.need?.[wid]?.[k] ?? 0).join(", ")})
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Safe Sequence & Wait-For Graph */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="qx-surface p-3.5 space-y-2">
          <h5 className="text-xs font-bold text-charcoal">Safe Sequence Walkthrough</h5>
          {b.safe_sequence.length === 0 ? (
            <p className="text-xs text-status-critical">
              No complete safe sequence available right now; preemption or resource release required.
            </p>
          ) : (
            <div className="space-y-1.5">
              {b.safe_sequence.map((s) => (
                <div
                  key={s.step}
                  className="rounded border border-warm-border bg-card px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                >
                  <span className="font-mono font-bold text-teal">
                    #{s.step} {s.worker_id}
                  </span>
                  <span className="font-mono text-[11px] text-muted-ink">
                    Need ({resourceKeys.map((k) => s.need?.[k] ?? 0).join(",")}) ≤ Work (
                    {resourceKeys.map((k) => s.work_before?.[k] ?? 0).join(",")})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="qx-surface p-3.5 space-y-2">
          <h5 className="text-xs font-bold text-charcoal">Wait-For Graph &amp; Cycle Check</h5>
          {!b.cycle_detected && b.wait_for_edges.length === 0 ? (
            <div className="rounded-control border border-teal-border bg-teal-soft/45 p-4 text-xs text-teal flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>No deadlock cycle detected in the current run.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {b.cycle_detected && (
                <div className="rounded-control border border-status-critical/30 bg-status-critical-soft p-2.5 text-xs text-status-critical flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>Cycle detected: {b.cycle_path.join(" → ")}</span>
                </div>
              )}
              <svg viewBox="0 0 360 110" className="w-full h-28 rounded border border-warm-border bg-card">
                {b.wait_for_edges.slice(0, 4).map((edge, idx) => {
                  const y = 24 + idx * 24;
                  return (
                    <g key={`${edge.source}-${edge.target}-${idx}`}>
                      <rect x={16} y={y - 12} width={76} height={20} rx={6} fill="#F1EEE6" stroke="#E5DED1" />
                      <text x={54} y={y + 2} textAnchor="middle" fontSize={10} fill="#292D2B" fontFamily="monospace">
                        {edge.source}
                      </text>
                      <line x1={96} y1={y - 2} x2={236} y2={y - 2} stroke="#B94D55" strokeWidth={1.6} />
                      <polygon points={`236,${y - 6} 244,${y - 2} 236,${y + 2}`} fill="#B94D55" />
                      <text x={168} y={y - 6} textAnchor="middle" fontSize={9} fill="#73766F">
                        waits on {edge.resource}
                      </text>
                      <rect x={248} y={y - 12} width={96} height={20} rx={6} fill="#FFF2F0" stroke="#B94D55" />
                      <text x={296} y={y + 2} textAnchor="middle" fontSize={10} fill="#B94D55" fontFamily="monospace">
                        {edge.target}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
