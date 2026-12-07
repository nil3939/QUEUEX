"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FlaskConical, Play, Sparkles } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type {
  AblationStudyResult,
  BenchmarkSuiteResult,
  PresetType,
  SimulationSnapshot,
} from "@/types/queuex";

const WORKLOAD_OPTIONS: { value: PresetType; label: string }[] = [
  { value: "mixed", label: "Mixed Traffic" },
  { value: "deadline_stress", label: "Deadline Stress" },
  { value: "starvation", label: "Starvation Scenario" },
  { value: "heavy_flood", label: "Heavy Flood" },
  { value: "emergency_drill", label: "Emergency Drill" },
  { value: "long_burst", label: "Long Burst Workload" },
  { value: "normal", label: "Normal Traffic" },
];

export function AspsV3Panel({
  snapshot,
  token,
}: {
  snapshot: SimulationSnapshot;
  token: string;
}) {
  const tele = snapshot.asps_v3_telemetry;
  const [workload, setWorkload] = useState<PresetType>("deadline_stress");
  const [seedCount, setSeedCount] = useState(10);
  const [benchRes, setBenchRes] = useState<BenchmarkSuiteResult | null>(null);
  const [ablationRes, setAblationRes] = useState<AblationStudyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleRunBenchmark() {
    setLoading(true);
    setErr(null);
    try {
      const seeds = Array.from({ length: seedCount }, (_, i) => i + 1);
      const [b, a] = await Promise.all([
        queuexApi.runBenchmark(token, { workload, seeds }),
        queuexApi.runAblation(token, { workload, seeds }),
      ]);
      setBenchRes(b);
      setAblationRes(a);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Benchmark failed");
    } finally {
      setLoading(false);
    }
  }

  const weights = tele?.weights ?? { P: 0.12, U: 0.36, A: 0.18, B: 0.34 };
  const perClass = tele?.per_class ?? [];

  return (
    <div className="space-y-5">
      {/* Exact Implemented Formulas & Live Worked Example */}
      <div className="qx-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-charcoal">
            Active ASPS Formulas (Exact Backend Implementation)
          </h4>
          <span className="rounded-full bg-card border border-warm-border px-2.5 py-0.5 text-[11px] font-mono font-semibold text-charcoal">
            Active Policy: {snapshot.config.policy}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className={`rounded-card border p-3 ${snapshot.config.policy === "ASPS" ? "border-teal bg-teal-soft/40" : "border-warm-border bg-card"}`}>
            <div className="font-bold text-charcoal">ASPS v2 (Baseline Fixed Weights)</div>
            <div className="font-mono text-[11px] text-teal mt-1">
              Score = 0.10·P + 0.30·U + 0.10·A + 0.50·B (+ burst tie-break ≤ 2.0)
            </div>
          </div>
          <div className={`rounded-card border p-3 ${snapshot.config.policy === "ASPS_V3" ? "border-teal bg-teal-soft/40" : "border-warm-border bg-card"}`}>
            <div className="font-bold text-charcoal">ASPS v3 (Adaptive Weights &amp; Feasibility Gate)</div>
            <div className="font-mono text-[11px] text-teal mt-1">
              Score = {weights.P.toFixed(2)}·P + {weights.U.toFixed(2)}·U + {weights.A.toFixed(2)}·A + {weights.B.toFixed(2)}·B
            </div>
          </div>
        </div>

        {tele?.last_decision?.packet_id && (
          <div className="rounded-control border border-warm-border bg-card px-3 py-2 text-xs text-charcoal">
            <strong>Live Worked Packet ({tele.last_decision.packet_id}):</strong>{" "}
            <span className="font-mono text-teal">
              Score {(tele.last_decision.score ?? 0).toFixed(2)}
            </span>{" "}
            — {tele.last_decision.reason}
          </div>
        )}
      </div>

      {/* Live Dynamic Weights & Scheduler Decision */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="qx-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-charcoal">
              Dynamic Component Weights (Sum = 1.00)
            </h4>
            <span className="rounded-full bg-teal-soft border border-teal-border px-2.5 py-0.5 text-[11px] font-semibold text-teal">
              Regime: {tele?.regime ?? "mixed"}
            </span>
          </div>

          <div className="space-y-2">
            {(
              [
                ["P", "Intelligent Priority", weights.P, "bg-[#4C7897]"],
                ["U", "Feasibility-Gated Urgency", weights.U, "bg-status-critical"],
                ["A", "Adaptive Aging (Floor ≥ 0.12)", weights.A, "bg-amberwarm-burnt"],
                ["B", "Burst Intelligence", weights.B, "bg-teal"],
              ] as const
            ).map(([k, label, val, barColor]) => (
              <div key={k} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-charcoal">
                    w{k} · {label}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {(val * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-card border border-warm-border overflow-hidden">
                  <div className={`h-full ${barColor} transition-all`} style={{ width: `${Math.min(100, val * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>

          {tele?.last_decision?.reason && (
            <div className="rounded-lg bg-card border border-warm-border p-2.5 text-[11px] text-charcoal">
              <strong className="text-teal">Last Decision:</strong> {tele.last_decision.reason}
            </div>
          )}
        </div>

        {/* Fairness & Per-Class Waiting Time Chart */}
        <div className="qx-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-charcoal">
              Fairness Controller &amp; Per-Class Wait
            </h4>
            <span className="font-mono text-xs font-semibold text-teal">
              Jain&apos;s Index: {(tele?.jains_fairness_index ?? 1).toFixed(3)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg bg-card border border-warm-border p-2">
              <div className="text-[10px] text-muted-ink">P95 Wait</div>
              <div className="font-bold font-mono tabular-nums">{(tele?.p95_wait ?? 0).toFixed(1)}t</div>
            </div>
            <div className="rounded-lg bg-card border border-warm-border p-2">
              <div className="text-[10px] text-muted-ink">Max Wait</div>
              <div className="font-bold font-mono tabular-nums">{(tele?.max_wait ?? 0).toFixed(1)}t</div>
            </div>
            <div className="rounded-lg bg-card border border-warm-border p-2">
              <div className="text-[10px] text-muted-ink">Emergency Resp</div>
              <div className="font-bold font-mono tabular-nums">{(tele?.emergency_response_time ?? 0).toFixed(2)}t</div>
            </div>
          </div>

          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perClass} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DED1" />
                <XAxis dataKey="priority" tickFormatter={(v) => `P${v}`} tick={{ fontSize: 11, fill: "#73766F" }} />
                <YAxis tick={{ fontSize: 11, fill: "#73766F" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFEFA",
                    borderColor: "#E5DED1",
                    borderRadius: "8px",
                    fontSize: "11px",
                  }}
                />
                <Bar dataKey="avg_wait" name="Avg Wait (ticks)" fill="#147D72" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <p className="text-[11px] text-muted-ink">{tele?.fairness_tradeoff_note}</p>
        </div>
      </div>

      {/* Interactive 6-Algorithm Benchmark & Ablation Runner */}
      <div className="qx-surface p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-charcoal flex items-center gap-1.5">
              <FlaskConical className="h-4 w-4 text-teal" />
              Live 6-Algorithm Benchmark &amp; ASPS v3 Ablation Study
            </h4>
            <p className="text-xs text-muted-ink">
              Runs identical seeded workloads across FCFS, SJF, RR, PRIORITY, ASPS v2, and ASPS v3 directly on the Python backend.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={workload}
              onChange={(e) => setWorkload(e.target.value as PresetType)}
              className="qx-input py-1.5 text-xs"
            >
              {WORKLOAD_OPTIONS.map((w) => (
                <option key={w.value} value={w.value}>{w.label}</option>
              ))}
            </select>
            <select
              value={seedCount}
              onChange={(e) => setSeedCount(Number(e.target.value))}
              className="qx-input py-1.5 text-xs"
            >
              <option value={5}>5 seeds</option>
              <option value={10}>10 seeds</option>
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRunBenchmark()}
              className="qx-btn-primary py-1.5 px-3 text-xs"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? "Running..." : "Run Benchmark"}
            </button>
          </div>
        </div>

        {err && <p className="text-xs text-status-critical">{err}</p>}

        {benchRes && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card border border-warm-border px-3 py-2 text-xs">
              <span>
                <Sparkles className="inline h-3.5 w-3.5 text-teal mr-1" />
                Best measured result: <strong className="text-teal">{benchRes.best_by_combined_score}</strong> ({benchRes.num_seeds} repeated seeds · {benchRes.workload})
              </span>
              <span className="font-mono text-[11px] text-muted-ink">
                ASPS v3 vs v2 p-value (Score): {benchRes.significance_v3_vs_v2.combined_score_p_value} · (Miss%): {benchRes.significance_v3_vs_v2.deadline_miss_rate_p_value}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-warm-border text-left text-muted-ink">
                    <th className="py-1.5 pr-2">Policy</th>
                    <th className="py-1.5 pr-2">Avg Wait</th>
                    <th className="py-1.5 pr-2">Miss %</th>
                    <th className="py-1.5 pr-2">P95 Wait</th>
                    <th className="py-1.5 pr-2">Max Wait</th>
                    <th className="py-1.5 pr-2">Starved</th>
                    <th className="py-1.5 pr-2">Jain&apos;s</th>
                    <th className="py-1.5 pr-2">Util %</th>
                    <th className="py-1.5">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {benchRes.rows.map((r) => (
                    <tr
                      key={r.policy}
                      className={`border-b border-warm-divider tabular-nums ${
                        r.policy === "ASPS_V3" ? "bg-teal-soft/45 font-semibold" : ""
                      }`}
                    >
                      <td className="py-1.5 pr-2 font-bold text-charcoal">{r.policy}</td>
                      <td className="py-1.5 pr-2">{r.avg_wait.toFixed(2)} ±{r.avg_wait_ci95.toFixed(2)}</td>
                      <td className="py-1.5 pr-2">{r.deadline_miss_rate.toFixed(1)}%</td>
                      <td className="py-1.5 pr-2">{r.p95_wait.toFixed(1)}</td>
                      <td className="py-1.5 pr-2">{r.max_wait.toFixed(1)}</td>
                      <td className="py-1.5 pr-2">{r.starved_count.toFixed(2)}</td>
                      <td className="py-1.5 pr-2 font-mono">{r.jains_fairness.toFixed(3)}</td>
                      <td className="py-1.5 pr-2">{r.worker_utilization.toFixed(1)}%</td>
                      <td className="py-1.5 font-mono text-teal">{r.combined_score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ablationRes && (
              <div className="space-y-2 pt-2 border-t border-warm-divider">
                <h5 className="text-xs font-bold uppercase tracking-wider text-charcoal">
                  ASPS v3 Component Ablation Study ({ablationRes.workload})
                </h5>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-warm-border text-left text-muted-ink">
                        <th className="py-1.5 pr-2">Variant</th>
                        <th className="py-1.5 pr-2">Avg Wait</th>
                        <th className="py-1.5 pr-2">Miss %</th>
                        <th className="py-1.5 pr-2">P95 Wait</th>
                        <th className="py-1.5 pr-2">Starved</th>
                        <th className="py-1.5 pr-2">Jain&apos;s</th>
                        <th className="py-1.5">Score (Δ vs Full)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ablationRes.variants.map((v) => (
                        <tr key={v.variant} className="border-b border-warm-divider tabular-nums">
                          <td className="py-1.5 pr-2 font-medium text-charcoal">{v.variant}</td>
                          <td className="py-1.5 pr-2">{v.avg_wait.toFixed(2)}</td>
                          <td className="py-1.5 pr-2">{v.deadline_miss_rate.toFixed(1)}%</td>
                          <td className="py-1.5 pr-2">{v.p95_wait.toFixed(1)}</td>
                          <td className="py-1.5 pr-2">{v.starved_count.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 font-mono">{v.jains_fairness.toFixed(3)}</td>
                          <td className="py-1.5 font-mono">
                            {v.combined_score.toFixed(2)}{" "}
                            <span className={v.delta_combined_score_vs_full > 0 ? "text-status-critical" : "text-teal"}>
                              ({v.delta_combined_score_vs_full >= 0 ? "+" : ""}
                              {v.delta_combined_score_vs_full.toFixed(2)})
                            </span>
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
    </div>
  );
}
