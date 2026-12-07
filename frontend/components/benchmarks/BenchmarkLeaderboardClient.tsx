"use client";

import { useCallback, useEffect, useState } from "react";
import { Globe, Lock, Trophy } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { LeaderboardEntry } from "@/types/queuex";

export function BenchmarkLeaderboardClient({ token }: { token: string }) {
  const [scope, setScope] = useState<"mine" | "public" | "all">("mine");
  const [policy, setPolicy] = useState("");
  const [workload, setWorkload] = useState("");
  const [sortBy, setSortBy] = useState("combined_score");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await queuexApi.listLeaderboard(token, {
        scope,
        policy: policy || undefined,
        workload_type: workload || undefined,
        sort_by: sortBy,
      });
      setEntries(res.items);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not load leaderboard.");
    } finally {
      setLoading(false);
    }
  }, [token, scope, policy, workload, sortBy]);

  useEffect(() => {
    void load();
  }, [load]);

  async function togglePublish(entry: LeaderboardEntry) {
    setMsg(null);
    try {
      await queuexApi.setLeaderboardVisibility(token, entry.id, !entry.is_public);
      setMsg(
        !entry.is_public
          ? "Published anonymized entry to the public leaderboard."
          : "Unpublished entry — now visible only to your account."
      );
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to update visibility.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-charcoal flex items-center gap-2">
            <Trophy className="h-6 w-6 text-amberwarm-burnt" />
            Benchmark Explorer &amp; Leaderboard
          </h1>
          <p className="text-sm text-muted-ink">
            Compare completed backend-verified QueueX runs. Default visibility is private; public entries are anonymized.
          </p>
        </div>
        <div className="flex gap-1.5">
          {(
            [
              ["mine", "My Private Runs"],
              ["public", "Public Anonymized"],
              ["all", "Combined"],
            ] as const
          ).map(([s, label]) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={scope === s ? "qx-btn-primary py-1.5 px-3 text-xs" : "qx-btn-secondary py-1.5 px-3 text-xs"}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="qx-card p-4 grid gap-3 sm:grid-cols-4 text-xs">
        <select value={policy} onChange={(e) => setPolicy(e.target.value)} className="qx-input text-xs">
          <option value="">All Algorithms</option>
          {["FCFS", "SJF", "RR", "PRIORITY", "ASPS", "ASPS_V3"].map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select value={workload} onChange={(e) => setWorkload(e.target.value)} className="qx-input text-xs">
          <option value="">All Workloads</option>
          {["normal", "heavy_flood", "emergency_drill", "starvation", "mixed", "deadline_stress", "long_burst", "custom"].map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="qx-input text-xs">
          <option value="combined_score">Sort: Balanced Score</option>
          <option value="avg_wait">Sort: Lowest Avg Wait</option>
          <option value="avg_turnaround">Sort: Lowest Turnaround</option>
          <option value="throughput">Sort: Highest Throughput</option>
          <option value="deadline_miss_rate">Sort: Lowest Miss Rate</option>
          <option value="drop_rate">Sort: Lowest Drop Rate</option>
          <option value="jains_fairness">Sort: Highest Fairness</option>
        </select>
        <div className="flex items-center justify-end font-mono text-muted-ink">
          Sample size: {entries.length}
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-teal-border bg-teal-soft/50 px-3 py-2 text-xs font-medium text-teal">
          {msg}
        </div>
      )}

      <div className="qx-card p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-warm-border text-left text-muted-ink">
              <th className="py-2 pr-2">Rank</th>
              <th className="py-2 pr-2">Algorithm</th>
              <th className="py-2 pr-2">Workload</th>
              <th className="py-2 pr-2">Config</th>
              <th className="py-2 pr-2">Wait</th>
              <th className="py-2 pr-2">Turnaround</th>
              <th className="py-2 pr-2">Throughput</th>
              <th className="py-2 pr-2">Drop %</th>
              <th className="py-2 pr-2">Miss %</th>
              <th className="py-2 pr-2">Score</th>
              <th className="py-2">Privacy</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={11} className="py-8 text-center text-muted-ink">Loading completed runs...</td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-8 text-center text-subtle-ink">
                  No completed leaderboard entries yet. Complete a Seeded Replay run in the Simulator and click &ldquo;Add Result&rdquo; to record it here.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="border-b border-warm-divider tabular-nums">
                  <td className="py-2 pr-2 font-mono font-bold">#{e.rank}</td>
                  <td className="py-2 pr-2 font-bold text-charcoal">{e.policy}</td>
                  <td className="py-2 pr-2">{e.workload_type}</td>
                  <td className="py-2 pr-2 font-mono text-[11px] text-muted-ink">
                    {e.packet_count}p · {e.worker_count}W · {e.buffer_capacity}S · s={e.seed} ({e.benchmark_version})
                  </td>
                  <td className="py-2 pr-2">{e.avg_wait.toFixed(1)}</td>
                  <td className="py-2 pr-2">{e.avg_turnaround.toFixed(1)}</td>
                  <td className="py-2 pr-2">{e.throughput.toFixed(3)}</td>
                  <td className="py-2 pr-2">{e.drop_rate.toFixed(1)}%</td>
                  <td className="py-2 pr-2">{e.deadline_miss_rate.toFixed(1)}%</td>
                  <td className="py-2 pr-2 font-mono font-semibold text-teal">{e.combined_score.toFixed(2)}</td>
                  <td className="py-2">
                    {e.is_owner ? (
                      <button
                        type="button"
                        onClick={() => void togglePublish(e)}
                        className="qx-btn-secondary py-1 px-2 text-[11px]"
                      >
                        {e.is_public ? (
                          <>
                            <Globe className="h-3 w-3 text-teal" /> Public (Unpublish)
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3 text-muted-ink" /> Private (Publish)
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-muted-ink">{e.anonymous_label}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
