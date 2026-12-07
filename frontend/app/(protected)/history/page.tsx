"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getOrCreateAnonymousSession } from "@/lib/api/session";
import { queuexApi } from "@/lib/api/queuex";
import type { LeaderboardEntry } from "@/types/queuex";

export default function HistoryPage() {
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sess = await getOrCreateAnonymousSession();
        const res = await queuexApi.listLeaderboard(sess.token, { scope: "mine" });
        if (active) setRows(res.items);
      } catch {
        // Ignore if backend unavailable
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-charcoal">Session Simulation History</h1>
          <p className="text-sm text-muted-ink">
            Completed runs saved in this anonymous browser session (no login required).
          </p>
        </div>
        <Link href="/demo" className="qx-btn-primary">
          Open Simulator
        </Link>
      </div>

      <div className="qx-card p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-warm-border text-left text-muted-ink">
              <th className="py-2 pr-3">Policy</th>
              <th className="py-2 pr-3">Workload</th>
              <th className="py-2 pr-3">Avg Wait</th>
              <th className="py-2 pr-3">Miss Rate</th>
              <th className="py-2 pr-3">Drop Rate</th>
              <th className="py-2 pr-3">Combined Score</th>
              <th className="py-2">Recorded</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-muted-ink">Loading session runs...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-subtle-ink">
                  No completed results saved in this session yet. Complete a Seeded Replay run and click &ldquo;Add Result&rdquo;.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-warm-divider tabular-nums">
                  <td className="py-2 pr-3 font-bold text-charcoal">{r.policy}</td>
                  <td className="py-2 pr-3">{r.workload_type}</td>
                  <td className="py-2 pr-3">{r.avg_wait.toFixed(1)}t</td>
                  <td className="py-2 pr-3">{r.deadline_miss_rate.toFixed(1)}%</td>
                  <td className="py-2 pr-3">{r.drop_rate.toFixed(1)}%</td>
                  <td className="py-2 pr-3 font-mono font-semibold text-teal">{r.combined_score.toFixed(2)}</td>
                  <td className="py-2 text-muted-ink">{new Date(r.created_at).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
