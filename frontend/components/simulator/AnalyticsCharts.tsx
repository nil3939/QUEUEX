"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MetricsSnapshot, WaitChartPoint } from "@/types/queuex";

export function AnalyticsCharts({
  waitHistory,
  metrics,
}: {
  waitHistory: WaitChartPoint[];
  metrics: MetricsSnapshot;
}) {
  const missDropData = [
    { name: "Deadline Miss", value: metrics.deadline_miss, fill: "#C98632" },
    { name: "Dropped", value: metrics.dropped, fill: "#B94D55" },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="qx-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-charcoal">Live Average Waiting Time</h3>
            <p className="text-xs text-muted-ink">Measured mean waiting time per tick (CURRENT RUN ONLY)</p>
          </div>
          <span className="text-xs font-mono text-teal bg-teal-soft px-2 py-0.5 rounded-md border border-teal-border">
            {metrics.avg_wait.toFixed(1)} ticks
          </span>
        </div>
        <div className="h-56 w-full">
          {waitHistory.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-subtle-ink bg-surface/50 rounded-lg border border-warm-border">
              Start a simulation to record live waiting-time points.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={waitHistory} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DED1" />
                <XAxis dataKey="tick" tick={{ fontSize: 11, fill: "#73766F" }} />
                <YAxis tick={{ fontSize: 11, fill: "#73766F" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFEFA",
                    borderColor: "#E5DED1",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="avg_wait"
                  name="Avg Wait"
                  stroke="#147D72"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="qx-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-charcoal">Miss vs Drop Breakdown</h3>
            <p className="text-xs text-muted-ink">Current run only — actual engine counts</p>
          </div>
          <span className="text-xs text-muted-ink tabular-nums">
            Miss: {metrics.deadline_miss} · Drop: {metrics.dropped}
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={missDropData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5DED1" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#73766F" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#73766F" }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#FFFEFA",
                  borderColor: "#E5DED1",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="value" name="Packets" radius={[6, 6, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
