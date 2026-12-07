"use client";

import { useEffect, useState } from "react";
import { HelpCircle, RefreshCw } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { SchedulerDecision, SimulationSnapshot } from "@/types/queuex";

export function DecisionInspectorPanel({
  snapshot,
  token,
}: {
  snapshot: SimulationSnapshot;
  token: string;
}) {
  const [decisions, setDecisions] = useState<SchedulerDecision[]>(snapshot.recent_decisions ?? []);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (snapshot.recent_decisions && snapshot.recent_decisions.length > 0) {
      setDecisions(snapshot.recent_decisions.slice().reverse());
      setSelectedIdx(0);
    }
  }, [snapshot.recent_decisions]);

  async function refreshAll() {
    setLoading(true);
    try {
      const res = await queuexApi.getDecisions(token, snapshot.simulation_id);
      setDecisions(res.items.slice().reverse());
      setSelectedIdx(0);
    } finally {
      setLoading(false);
    }
  }

  const active = decisions[selectedIdx];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-charcoal flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4 text-teal" />
            Why Was This Packet Selected?
          </h4>
          <p className="text-xs text-muted-ink">
            Exact backend scheduler decision breakdown, candidate ranking, and tie-break explanation.
          </p>
        </div>
        <button type="button" onClick={() => void refreshAll()} className="qx-btn-secondary py-1 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Load Full History ({decisions.length})
        </button>
      </div>

      {decisions.length === 0 ? (
        <div className="qx-surface p-6 text-center text-xs text-subtle-ink">
          Start a simulation to inspect real per-tick scheduler decisions.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Decision list */}
          <div className="qx-surface p-3 max-h-80 overflow-y-auto space-y-1.5">
            <div className="text-[11px] font-semibold uppercase text-muted-ink px-1">
              Recent Decisions (Newest First)
            </div>
            {decisions.slice(0, 60).map((d, i) => (
              <button
                key={`${d.tick}-${d.worker_id}-${d.selected_packet_id}-${i}`}
                type="button"
                onClick={() => setSelectedIdx(i)}
                className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs transition ${
                  i === selectedIdx
                    ? "bg-teal-soft border-teal-border text-charcoal"
                    : "bg-card border-warm-border hover:bg-input text-muted-ink"
                }`}
              >
                <div className="flex justify-between font-mono font-semibold">
                  <span className="text-charcoal">
                    t={d.tick} · {d.selected_packet_id} → {d.worker_id}
                  </span>
                  <span className="text-teal">{d.policy}</span>
                </div>
                {d.final_score != null && (
                  <div className="text-[10px] text-muted-ink">Score: {d.final_score.toFixed(2)}</div>
                )}
              </button>
            ))}
          </div>

          {/* Active Decision Detail */}
          {active && (
            <div className="lg:col-span-2 space-y-3">
              <div className="qx-surface p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-charcoal">
                    Selected <span className="font-mono text-teal">{active.selected_packet_id}</span> on{" "}
                    <span className="font-mono">{active.worker_id}</span> (Tick {active.tick})
                  </div>
                  <span className="rounded-full bg-teal-soft border border-teal-border px-2.5 py-0.5 text-[11px] font-semibold text-teal">
                    {active.policy} {active.final_score != null ? `· ${active.final_score.toFixed(2)}` : ""}
                  </span>
                </div>

                <p className="text-xs text-charcoal leading-relaxed">{active.why_above_others}</p>

                {active.tie_break_applied && (
                  <div className="rounded-lg border border-amberwarm/40 bg-amberwarm-soft/60 px-3 py-2 text-xs text-charcoal">
                    <strong>Tie-Break Applied:</strong> {active.tie_break_explanation}
                  </div>
                )}

                {/* ASPS Component Breakdown */}
                {active.selected_components && (
                  <div className="grid gap-2 sm:grid-cols-4 pt-1 text-xs">
                    {(
                      [
                        ["P (Priority)", active.selected_components.P, active.selected_components.wP, active.selected_components.weighted_P],
                        ["U (Urgency)", active.selected_components.U, active.selected_components.wU, active.selected_components.weighted_U],
                        ["A (Aging)", active.selected_components.A, active.selected_components.wA, active.selected_components.weighted_A],
                        ["B (Burst)", active.selected_components.B, active.selected_components.wB, active.selected_components.weighted_B],
                      ] as const
                    ).map(([label, raw, w, weighted]) => (
                      <div key={label} className="rounded-lg bg-card border border-warm-border p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-muted-ink">{label}</div>
                        <div className="font-mono font-bold text-teal text-sm">+{weighted.toFixed(2)}</div>
                        <div className="text-[10px] text-subtle-ink font-mono">
                          {raw.toFixed(1)} × {w.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Candidate Ranking Table */}
              <div className="qx-surface p-3 overflow-x-auto">
                <div className="text-[11px] font-semibold uppercase text-muted-ink mb-2">
                  Eligible Candidate Ranking ({active.candidates.length})
                </div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-warm-border text-left text-muted-ink">
                      <th className="py-1 pr-2">#</th>
                      <th className="py-1 pr-2">Packet</th>
                      <th className="py-1 pr-2">Prio</th>
                      <th className="py-1 pr-2">Burst/Rem</th>
                      <th className="py-1 pr-2">Arr</th>
                      <th className="py-1 pr-2">Wait</th>
                      <th className="py-1">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.candidates.map((c) => (
                      <tr
                        key={c.packet_id}
                        className={`border-b border-warm-divider tabular-nums ${
                          c.selected ? "bg-teal-soft/50 font-semibold text-charcoal" : "text-muted-ink"
                        }`}
                      >
                        <td className="py-1 pr-2 font-mono">{c.rank}</td>
                        <td className="py-1 pr-2 font-mono">
                          {c.packet_id} {c.selected ? "✓" : ""}
                        </td>
                        <td className="py-1 pr-2">P{c.priority}</td>
                        <td className="py-1 pr-2">{c.burst}/{c.remaining}</td>
                        <td className="py-1 pr-2">t={c.arrival}</td>
                        <td className="py-1 pr-2">{c.waited_ticks}t</td>
                        <td className="py-1 font-mono text-teal">
                          {c.score != null ? c.score.toFixed(2) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
