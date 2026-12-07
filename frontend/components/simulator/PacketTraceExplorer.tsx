"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, Crosshair } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { PacketTraceItem, SimulationSnapshot } from "@/types/queuex";

export function PacketTraceExplorer({
  snapshot,
  token,
  onHighlightPacket,
}: {
  snapshot: SimulationSnapshot;
  token: string;
  onHighlightPacket?: (packetId: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [traces, setTraces] = useState<PacketTraceItem[]>([]);
  const [selected, setSelected] = useState<PacketTraceItem | null>(null);
  const [loading, setLoading] = useState(false);

  const loadTraces = useCallback(async () => {
    setLoading(true);
    try {
      const res = await queuexApi.getTraces(token, snapshot.simulation_id, {
        search: search || undefined,
        priority: priority ? Number(priority) : undefined,
        status: statusFilter || undefined,
        emergency_only: emergencyOnly || undefined,
      });
      setTraces(res.items);
      if (res.items.length > 0) {
        setSelected((prev) => res.items.find((x) => x.packet_id === prev?.packet_id) ?? res.items[0]);
      } else {
        setSelected(null);
      }
    } finally {
      setLoading(false);
    }
  }, [token, snapshot.simulation_id, search, priority, statusFilter, emergencyOnly]);

  useEffect(() => {
    void loadTraces();
  }, [loadTraces, snapshot.tick]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-charcoal">Packet Trace Explorer</h4>
          <p className="text-xs text-muted-ink">
            Inspect the complete recorded lifecycle of any packet from generation to completion, drop, or deadline miss.
          </p>
        </div>
        <span className="text-xs text-muted-ink font-mono">{traces.length} packets</span>
      </div>

      {/* Quick Filter Pills: All, Emergency, Completed, Missed, Dropped */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { key: "all", label: "All", status: "", emg: false },
            { key: "emergency", label: "Emergency", status: "", emg: true },
            { key: "completed", label: "Completed", status: "completed", emg: false },
            { key: "missed", label: "Missed", status: "missed", emg: false },
            { key: "dropped", label: "Dropped", status: "dropped", emg: false },
          ] as const
        ).map((pill) => {
          const active =
            pill.emg ? emergencyOnly && statusFilter === "" : !emergencyOnly && statusFilter === pill.status;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => {
                setStatusFilter(pill.status);
                setEmergencyOnly(pill.emg);
              }}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold border qx-smooth ${
                active
                  ? "bg-teal text-white border-teal"
                  : "bg-card text-charcoal border-warm-border hover:bg-surface"
              }`}
            >
              {pill.label}
            </button>
          );
        })}
        <span className="ml-auto text-[11px] font-mono text-muted-ink">
          Current Tick: t={snapshot.tick}
        </span>
      </div>

      {/* Filters */}
      <div className="grid gap-2 sm:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="h-3.5 w-3.5 text-muted-ink absolute left-2.5 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Packet ID (e.g. P12) or owner..."
            className="qx-input w-full pl-8 py-1.5 text-xs"
          />
        </div>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} className="qx-input py-1.5 text-xs">
          <option value="">All Priorities</option>
          {[1, 2, 3, 4, 5].map((p) => (
            <option key={p} value={p}>Priority {p}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="qx-input py-1.5 text-xs">
          <option value="">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="missed">Deadline Missed</option>
          <option value="dropped">Dropped</option>
          <option value="running">Running</option>
          <option value="waiting">Waiting</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-charcoal px-2">
          <input
            type="checkbox"
            checked={emergencyOnly}
            onChange={(e) => setEmergencyOnly(e.target.checked)}
            className="accent-teal"
          />
          Emergency Only
        </label>
      </div>

      {loading && traces.length === 0 ? (
        <p className="text-xs text-muted-ink">Loading packet traces...</p>
      ) : traces.length === 0 ? (
        <div className="qx-surface p-6 text-center text-xs text-subtle-ink">
          No packets match your filter yet. Start the simulation to record packet lifecycles.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Packet list */}
          <div className="qx-surface p-2.5 max-h-80 overflow-y-auto space-y-1">
            {traces.map((t) => (
              <button
                key={t.packet_id}
                type="button"
                onClick={() => {
                  setSelected(t);
                  onHighlightPacket?.(t.packet_id);
                }}
                className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs flex items-center justify-between transition ${
                  selected?.packet_id === t.packet_id
                    ? "bg-teal-soft border-teal-border text-charcoal"
                    : "bg-card border-warm-border hover:bg-input"
                }`}
              >
                <span className="font-mono font-bold">
                  {t.packet_id} <span className="font-normal text-muted-ink">P{t.priority}</span>
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    t.status === "completed"
                      ? "bg-status-success-soft text-status-success"
                      : t.status === "dropped"
                      ? "bg-status-critical-soft text-status-critical"
                      : t.status === "missed"
                      ? "bg-amberwarm-soft text-amberwarm-burnt"
                      : "bg-surface text-muted-ink"
                  }`}
                >
                  {t.status}
                </span>
              </button>
            ))}
          </div>

          {/* Packet detail & timeline */}
          {selected && (
            <div className="lg:col-span-2 space-y-3">
              <div className="qx-surface p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-charcoal">
                    Packet <span className="font-mono text-teal">{selected.packet_id}</span> · {selected.type}
                    {selected.is_emergency ? " (EMERGENCY)" : ""}
                  </div>
                  <button
                    type="button"
                    onClick={() => onHighlightPacket?.(selected.packet_id)}
                    className="qx-btn-teal-soft py-1 px-2.5 text-[11px]"
                  >
                    <Crosshair className="h-3 w-3" /> Highlight in Gantt
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded bg-card border border-warm-border p-2">
                    <div className="text-[10px] text-muted-ink">Arrival / Deadline</div>
                    <div className="font-mono font-semibold">t={selected.arrival} / t={selected.deadline}</div>
                  </div>
                  <div className="rounded bg-card border border-warm-border p-2">
                    <div className="text-[10px] text-muted-ink">Wait / Turnaround</div>
                    <div className="font-mono font-semibold">
                      {selected.waiting_time ?? "—"}t / {selected.turnaround_time ?? "—"}t
                    </div>
                  </div>
                  <div className="rounded bg-card border border-warm-border p-2">
                    <div className="text-[10px] text-muted-ink">Workers / Requeues</div>
                    <div className="font-mono font-semibold">
                      {selected.worker_history.join(", ") || "None"} ({selected.requeue_count})
                    </div>
                  </div>
                  <div className="rounded bg-card border border-warm-border p-2">
                    <div className="text-[10px] text-muted-ink">Buffer Admitted</div>
                    <div className="font-semibold">{selected.buffer_admitted ? "Yes" : "No (Dropped)"}</div>
                  </div>
                </div>

                {selected.drop_or_miss_reason && (
                  <div className="rounded-lg border border-status-critical/30 bg-status-critical-soft px-3 py-1.5 text-xs text-status-critical">
                    <strong>Reason:</strong> {selected.drop_or_miss_reason}
                  </div>
                )}
              </div>

              {/* Lifecycle Timeline */}
              <div className="qx-surface p-4 space-y-2">
                <div className="text-[11px] font-semibold uppercase text-muted-ink">
                  Recorded Lifecycle Timeline ({selected.timeline.length} events)
                </div>
                <ol className="space-y-2 border-l-2 border-teal-border pl-3.5">
                  {selected.timeline.map((ev, i) => {
                    const isCurrentTick = ev.tick === snapshot.tick;
                    return (
                      <li
                        key={`${ev.seq}-${i}`}
                        className={`text-xs space-y-0.5 rounded px-2 py-1 ${
                          isCurrentTick ? "bg-teal-soft/50 border border-teal-border" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-teal">t={ev.tick}</span>
                          <span className="font-semibold text-charcoal">{ev.stage}</span>
                          {isCurrentTick && (
                            <span className="rounded bg-teal text-white px-1.5 py-0.5 text-[10px] font-bold">
                              Current Tick
                            </span>
                          )}
                          {ev.worker_id && (
                            <span className="rounded bg-card border border-warm-border px-1.5 py-0.5 font-mono text-[10px]">
                              {ev.worker_id}
                            </span>
                          )}
                        </div>
                        <p className="text-muted-ink">{ev.message}</p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
