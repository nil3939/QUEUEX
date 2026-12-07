"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Compass, Play } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { RecommendationResult, SimulationSnapshot } from "@/types/queuex";

const OBJECTIVES = [
  { value: "balanced", label: "Balanced Performance (Combined Score)" },
  { value: "minimize_wait", label: "Minimize Waiting Time" },
  { value: "minimize_turnaround", label: "Minimize Turnaround Time" },
  { value: "maximize_throughput", label: "Maximize Throughput" },
  { value: "minimize_misses", label: "Minimize Deadline Misses" },
  { value: "minimize_drops", label: "Minimize Packet Drops" },
  { value: "improve_fairness", label: "Improve Fairness & Starvation Protection" },
];

export function RecommendationPanel({
  snapshot,
  token,
}: {
  snapshot: SimulationSnapshot;
  token: string;
}) {
  const [objective, setObjective] = useState("balanced");
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleRun() {
    setLoading(true);
    setErr(null);
    try {
      const res = await queuexApi.runRecommendation(token, {
        objective,
        simulation_id: snapshot.simulation_id,
        include_asps_v3: true,
      });
      setResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Recommendation failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-charcoal flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-teal" />
            Algorithm Recommendation Engine
          </h4>
          <p className="text-xs text-muted-ink">
            Evaluates all scheduling policies on your exact workload &amp; seed ({snapshot.config.seed}) for your chosen objective.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            className="qx-input py-1.5 text-xs"
          >
            {OBJECTIVES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button type="button" disabled={loading} onClick={() => void handleRun()} className="qx-btn-primary py-1.5 px-3 text-xs">
            <Play className="h-3.5 w-3.5" />
            {loading ? "Evaluating..." : "Recommend Best Policy"}
          </button>
        </div>
      </div>

      {err && <p className="text-xs text-status-critical">{err}</p>}

      {!result && snapshot.metrics.completed === 0 && (
        <div className="rounded-control border border-amberwarm/40 bg-amberwarm-soft/45 px-3.5 py-2.5 text-xs text-charcoal">
          <strong>Preliminary Status:</strong> No packets have completed in the live console yet. Click{" "}
          <strong>Recommend Best Policy</strong> to run deterministic replay evaluations across all 6 policies on seed{" "}
          <span className="font-mono">{snapshot.config.seed}</span>.
        </div>
      )}

      {result && result.recommended_policy && (
        <div className="space-y-4">
          <div className="rounded-card border border-teal-border bg-teal-soft/45 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-charcoal">
                Recommended Policy:{" "}
                <span className="text-teal font-mono text-base">{result.recommended_policy}</span>
              </div>
              <span className="text-xs font-mono text-muted-ink">
                Seed {result.seed} · {result.objective_label}
              </span>
            </div>
            <p className="text-xs text-charcoal">{result.why_recommended}</p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-muted-ink">
              {result.tradeoffs.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="qx-surface p-3 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-warm-border text-left text-muted-ink">
                    <th className="py-1.5 pr-2">Rank</th>
                    <th className="py-1.5 pr-2">Policy</th>
                    <th className="py-1.5 pr-2">Wait</th>
                    <th className="py-1.5 pr-2">Miss%</th>
                    <th className="py-1.5 pr-2">Jain&apos;s</th>
                    <th className="py-1.5">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {result.comparison.map((r, idx) => (
                    <tr
                      key={r.policy}
                      className={`border-b border-warm-divider tabular-nums ${
                        idx === 0 ? "bg-teal-soft/40 font-semibold" : ""
                      }`}
                    >
                      <td className="py-1.5 pr-2 font-mono">#{idx + 1}</td>
                      <td className="py-1.5 pr-2 font-bold text-charcoal">{r.policy}</td>
                      <td className="py-1.5 pr-2">{r.avg_wait.toFixed(1)}</td>
                      <td className="py-1.5 pr-2">{r.deadline_miss_rate.toFixed(1)}%</td>
                      <td className="py-1.5 pr-2 font-mono">{r.jains_fairness.toFixed(3)}</td>
                      <td className="py-1.5 font-mono text-teal">{r.combined_score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="qx-surface p-3 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={result.comparison} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DED1" />
                  <XAxis dataKey="policy" tick={{ fontSize: 10, fill: "#73766F" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#73766F" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFEFA",
                      borderColor: "#E5DED1",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Bar dataKey="combined_score" name="Combined Score" fill="#147D72" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
