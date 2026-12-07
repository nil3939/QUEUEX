"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Download,
  Flame,
  Lock,
  Pause,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  StepForward,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import {
  QueueXWebSocketClient,
  queuexApi,
  type WsConnectionState,
} from "@/lib/api/queuex";
import type {
  AutoRunProgress,
  PlatformRole,
  PolicyType,
  PresetType,
  RunMode,
  RunResultSummary,
  SimConfig,
  SimulationSnapshot,
  SpeedType,
} from "@/types/queuex";
import { AnalyticsCharts } from "./AnalyticsCharts";
import { AdvancedOsTabs, OS_MODULES, type OsModuleTabKey } from "./AdvancedOsTabs";

interface SimulatorWorkspaceProps {
  initialSnapshot: SimulationSnapshot;
  initialResults?: RunResultSummary[];
  token: string;
  role: PlatformRole;
  isGuestDemo?: boolean;
}

function priorityAccent(priority: number | null | undefined, isEmergency?: boolean) {
  if (isEmergency) return "border-status-critical bg-status-critical-soft/70 text-status-critical";
  if (!priority) return "border-warm-border bg-card text-charcoal";
  if (priority <= 2) return "border-[#6B9DB7] bg-[#EAF1F6]/70 text-[#2E5C75]";
  if (priority === 3) return "border-[#6E9990] bg-[#E6F3EF]/70 text-[#147D72]";
  return "border-[#CF7770] bg-[#F8E9E8]/70 text-[#9B3E46]";
}

export function SimulatorWorkspace({
  initialSnapshot,
  initialResults = [],
  token,
  role,
  isGuestDemo = false,
}: SimulatorWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(initialSnapshot);
  const [config, setConfig] = useState<SimConfig>(initialSnapshot.config);
  const [results, setResults] = useState<RunResultSummary[]>(initialResults);
  const [wsState, setWsState] = useState<WsConnectionState>("Disconnected");
  const [autoRun, setAutoRun] = useState<AutoRunProgress | null>(null);
  const [downsideFilter, setDownsideFilter] = useState<"all" | "miss" | "drop">("all");
  const [presentationMode, setPresentationMode] = useState(false);
  const [highlightedPacketId, setHighlightedPacketId] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<OsModuleTabKey>("emergency_lane");
  const [demoRole, setDemoRole] = useState<"user" | "operator" | "admin">(
    role === "admin" || role === "operator" ? role : "user"
  );
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [csvDownloading, setCsvDownloading] = useState(false);
  const [busyCmd, setBusyCmd] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const wsRef = useRef<QueueXWebSocketClient | null>(null);

  useEffect(() => {
    const client = new QueueXWebSocketClient({
      simulationId: initialSnapshot.simulation_id,
      token,
      onSnapshot: (snap) => {
        setSnapshot(snap);
        setConfig(snap.config);
      },
      onAutoRun: (prog) => {
        setAutoRun(prog);
        if (prog.status === "completed" && prog.results.length > 0) {
          setResults(prog.results);
        }
      },
      onStatusChange: (state) => setWsState(state),
    });
    wsRef.current = client;
    client.connect();
    const latestDecision = snapshot.recent_decisions?.[snapshot.recent_decisions.length - 1] ?? null;

  return () => {
      client.disconnect();
      wsRef.current = null;
    };
  }, [initialSnapshot.simulation_id, token]);

  async function applyConfig(next: SimConfig) {
    setErrorBanner(null);
    setConfig(next);
    try {
      const res = await queuexApi.updateConfig(token, snapshot.simulation_id, next);
      setSnapshot(res.snapshot);
      if (res.workload_regenerated) {
        setResults([]);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to update configuration");
    }
  }

  async function handleStart(preset?: PresetType) {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const res = await queuexApi.startRun(token, snapshot.simulation_id, {
        policy: preset ? undefined : config.policy,
        mode: preset ? "replay" : config.mode,
        speed: config.speed,
        preset,
      });
      setSnapshot(res.snapshot);
      setConfig(res.snapshot.config);
      if (preset) setResults([]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not start simulation");
    } finally {
      setBusyCmd(false);
    }
  }

  async function handlePauseResume() {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const res =
        snapshot.status === "running"
          ? await queuexApi.pauseRun(token, snapshot.run_id)
          : await queuexApi.resumeRun(token, snapshot.run_id);
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Pause/Resume failed");
    } finally {
      setBusyCmd(false);
    }
  }

  async function handleReset() {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const res = await queuexApi.resetRun(token, snapshot.run_id);
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusyCmd(false);
    }
  }

  async function handleStep() {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const res = await queuexApi.stepRun(token, snapshot.run_id);
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Step failed");
    } finally {
      setBusyCmd(false);
    }
  }

  async function handleAddResult() {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const res = await queuexApi.addResult(token, snapshot.run_id);
      setResults(res.results);
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Add Result failed");
    } finally {
      setBusyCmd(false);
    }
  }

  async function handleAutoRun() {
    setBusyCmd(true);
    setErrorBanner(null);
    try {
      const prog = await queuexApi.launchAutoRun(token, snapshot.simulation_id);
      setAutoRun(prog);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Auto Run failed");
    } finally {
      setBusyCmd(false);
    }
  }

  const occupiedCount = snapshot.buffer_slots.filter((s) => s.occupied).length;

  const filteredDownside = useMemo(() => {
    return snapshot.downside_events.filter((ev) => {
      if (downsideFilter === "miss") return ev.kind === "MISS";
      if (downsideFilter === "drop") return ev.kind === "DROP";
      return true;
    });
  }, [snapshot.downside_events, downsideFilter]);

  const bestRow = useMemo(() => {
    if (results.length === 0) return null;
    return results.reduce((best, cur) =>
      cur.combined_score < best.combined_score ? cur : best
    );
  }, [results]);

  const maxGanttTick = Math.max(
    10,
    snapshot.tick,
    ...snapshot.gantt.map((g) => g.end_tick)
  );

  const latestDecision = snapshot.recent_decisions?.[snapshot.recent_decisions.length - 1] ?? null;

  return (
    <div className={`space-y-4 pb-12 ${reducedMotion ? "qx-reduced-motion" : ""}`}>
      {/* Anonymous Session Notice */}
      {isGuestDemo && (
        <div className="rounded-card border border-teal-border bg-teal-soft/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal">
          <span>
            <strong>Open Simulator Mode:</strong> Connected directly to the live Python engine with an isolated browser session (no sign-up required; state persists during this browser session).
          </span>
          <span className="font-mono text-[11px] text-teal font-semibold">
            {snapshot.slot_layout.total_slots} Virtual Slots ({snapshot.config.bandwidth_mbps} Mbps)
          </span>
        </div>
      )}

      {/* Compact Console Header */}
      <div className="qx-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-charcoal">QueueX Control Console</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  wsState === "Connected"
                    ? "bg-status-success-soft text-status-success border-status-success/30"
                    : wsState === "Reconnecting"
                    ? "bg-status-warning-soft text-status-warning border-status-warning/30"
                    : "bg-surface text-muted-ink border-warm-border"
                }`}
              >
                {wsState === "Connected" ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {wsState === "Connected" ? "Live WS Synced" : wsState}
              </span>
            </div>
            <p className="text-[11px] text-subtle-ink">
              Operating Systems Learning &amp; Simulation Platform · Tick{" "}
              <span className="font-mono font-semibold text-charcoal tabular-nums">{snapshot.tick}</span> · Status:{" "}
              <span className="uppercase font-semibold text-teal">{snapshot.status}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Demo Role Preview"
            title="Role switching is an educational demonstration, not production account authentication."
            value={demoRole}
            onChange={(e) => setDemoRole(e.target.value as "user" | "operator" | "admin")}
            className="qx-input py-1 px-2.5 text-[11px] font-semibold"
          >
            <option value="user">Demo Role: User</option>
            <option value="operator">Demo Role: Operator</option>
            <option value="admin">Demo Role: Admin</option>
          </select>
          <button
            type="button"
            onClick={() => setReducedMotion((v) => !v)}
            className={`py-1.5 px-2.5 text-[11px] rounded-control border font-semibold ${
              reducedMotion
                ? "bg-teal-soft text-teal border-teal-border"
                : "bg-card text-charcoal border-warm-border hover:bg-surface"
            }`}
          >
            {reducedMotion ? "Motion: Reduced" : "Reduce Motion"}
          </button>
          <button
            type="button"
            disabled={csvDownloading}
            onClick={async () => {
              setCsvDownloading(true);
              try {
                await queuexApi.downloadCsvAudit(token, snapshot.simulation_id);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : "CSV export failed");
              } finally {
                setCsvDownloading(false);
              }
            }}
            className="qx-btn-secondary py-1.5 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {csvDownloading ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            disabled={pdfDownloading}
            onClick={async () => {
              setPdfDownloading(true);
              try {
                await queuexApi.downloadPdfReport(token, snapshot.simulation_id);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : "PDF export failed");
              } finally {
                setPdfDownloading(false);
              }
            }}
            className="qx-btn-teal-soft py-1.5 px-3 text-xs"
          >
            {pdfDownloading ? "Generating PDF..." : "Download PDF Report"}
          </button>
          <button
            type="button"
            onClick={() => setPresentationMode((v) => !v)}
            className={presentationMode ? "qx-btn-amber py-1.5 px-3 text-xs" : "qx-btn-secondary py-1.5 px-3 text-xs"}
          >
            <Presentation className="h-3.5 w-3.5" />
            {presentationMode ? "Exit Presentation" : "Presentation Mode"}
          </button>
        </div>
      </div>

      <div className="text-[11px] text-muted-ink px-1">
        Role switching is an educational demonstration, not production account authentication.
      </div>

      {errorBanner && (
        <div className="rounded-card border border-status-critical/35 bg-status-critical-soft px-4 py-2.5 text-xs text-status-critical font-medium">
          {errorBanner}
        </div>
      )}

      {/* SIMULATION SETUP & CONTROLS CARD */}
      <section className="qx-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-charcoal">Simulation Setup &amp; Controls</h2>
            <p className="text-[11px] text-subtle-ink">OS Syscall Interface → FastAPI Engine</p>
          </div>
          <span className="text-[11px] text-subtle-ink">
            Simulation only — packet traffic, bandwidth, workers, buffer, memory frames and disk tracks are virtual.
          </span>
        </div>

        {/* Preset Row */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busyCmd} onClick={() => void handleStart("normal")} className="qx-btn-secondary py-1.5 px-3 text-xs">
            <Sparkles className="h-3.5 w-3.5 text-teal" /> Normal
          </button>
          <button type="button" disabled={busyCmd} onClick={() => void handleStart("heavy_flood")} className="qx-btn-secondary py-1.5 px-3 text-xs">
            <Flame className="h-3.5 w-3.5 text-amberwarm-burnt" /> Heavy Flood
          </button>
          <button type="button" disabled={busyCmd} onClick={() => void handleStart("starvation")} className="qx-btn-secondary py-1.5 px-3 text-xs">
            <Activity className="h-3.5 w-3.5 text-amberwarm" /> Starvation
          </button>
          <button type="button" disabled={busyCmd} onClick={() => void handleStart("emergency_drill")} className="qx-btn-secondary py-1.5 px-3 text-xs">
            <ShieldAlert className="h-3.5 w-3.5 text-status-critical" /> Emergency Drill
          </button>
        </div>

        {/* 4-Column Controls Grid (collapsible in Presentation Mode) */}
        {!presentationMode && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Users Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold uppercase text-muted-ink">
                <label htmlFor="ctrl-users">Users</label>
                <span className="font-mono text-charcoal tabular-nums">{config.users}</span>
              </div>
              <input
                id="ctrl-users"
                type="range"
                min={1}
                max={30}
                value={config.users}
                onChange={(e) => void applyConfig({ ...config, users: Number(e.target.value), preset: null })}
                className="w-full accent-teal"
              />
            </div>

            {/* Bandwidth */}
            <div className="space-y-1">
              <label htmlFor="ctrl-bw" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Bandwidth
              </label>
              <select
                id="ctrl-bw"
                value={config.bandwidth_mbps}
                onChange={(e) => void applyConfig({ ...config, bandwidth_mbps: Number(e.target.value) })}
                className="qx-input w-full text-xs"
              >
                <option value={10}>10 Mbps (2 slots)</option>
                <option value={25}>25 Mbps (5 slots)</option>
                <option value={50}>50 Mbps (10 slots)</option>
                <option value={100}>100 Mbps (20 slots)</option>
              </select>
            </div>

            {/* Workers */}
            <div className="space-y-1">
              <label htmlFor="ctrl-workers" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Workers
              </label>
              <select
                id="ctrl-workers"
                value={config.workers}
                onChange={(e) => void applyConfig({ ...config, workers: Number(e.target.value) })}
                className="qx-input w-full text-xs"
              >
                <option value={1}>1 + 1 Reserved</option>
                <option value={2}>2 + 1 Reserved</option>
                <option value={3}>3 + 1 Reserved</option>
                <option value={4}>4 + 1 Reserved</option>
              </select>
            </div>

            {/* Workload */}
            <div className="space-y-1">
              <label htmlFor="ctrl-wl" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Workload
              </label>
              <select
                id="ctrl-wl"
                value={config.workload_size}
                onChange={(e) => void applyConfig({ ...config, workload_size: Number(e.target.value), preset: null })}
                className="qx-input w-full text-xs"
              >
                <option value={40}>40 packets</option>
                <option value={45}>45 packets</option>
                <option value={50}>50 packets</option>
              </select>
            </div>

            {/* Seed */}
            <div className="space-y-1">
              <label htmlFor="ctrl-seed" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Seed
              </label>
              <input
                id="ctrl-seed"
                type="number"
                min={0}
                value={config.seed}
                onChange={(e) =>
                  void applyConfig({ ...config, seed: Math.max(0, Number(e.target.value) || 0), preset: null })
                }
                className="qx-input w-full text-xs font-mono"
              />
            </div>

            {/* Policy */}
            <div className="space-y-1">
              <label htmlFor="ctrl-policy" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Policy
              </label>
              <select
                id="ctrl-policy"
                value={config.policy}
                onChange={(e) => void applyConfig({ ...config, policy: e.target.value as PolicyType })}
                className="qx-input w-full text-xs font-semibold"
              >
                <option value="FCFS">FCFS</option>
                <option value="SJF">SJF</option>
                <option value="RR">RR (q=4)</option>
                <option value="PRIORITY">PRIORITY</option>
                <option value="ASPS">ASPS v2 (Baseline)</option>
                <option value="ASPS_V3">ASPS v3 (Adaptive)</option>
              </select>
            </div>

            {/* Mode */}
            <div className="space-y-1">
              <label htmlFor="ctrl-mode" className="block text-[11px] font-semibold uppercase text-muted-ink">
                Mode
              </label>
              <select
                id="ctrl-mode"
                value={config.mode}
                onChange={(e) => void applyConfig({ ...config, mode: e.target.value as RunMode })}
                className="qx-input w-full text-xs"
              >
                <option value="replay">Seeded Replay</option>
                <option value="live">Live Simulation</option>
              </select>
            </div>

            {/* Speed Segmented Selector */}
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold uppercase text-muted-ink">Playback Speed</span>
              <div className="grid grid-cols-4 gap-1 rounded-control bg-surface p-1 border border-warm-border">
                {(
                  [
                    { key: "guided", label: "Guided" },
                    { key: "normal", label: "Normal" },
                    { key: "fast", label: "Fast" },
                    { key: "instant", label: "Instant" },
                  ] as const
                ).map((sp) => (
                  <button
                    key={sp.key}
                    type="button"
                    onClick={() => void applyConfig({ ...config, speed: sp.key as SpeedType })}
                    className={`rounded-md py-1 text-[11px] font-semibold qx-smooth ${
                      config.speed === sp.key
                        ? "bg-card text-teal shadow-sm border border-warm-border"
                        : "text-muted-ink hover:text-charcoal"
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-warm-divider">
          <button
            type="button"
            disabled={busyCmd || snapshot.status === "running"}
            onClick={() => void handleStart()}
            className="qx-btn-primary"
          >
            <Play className="h-4 w-4" />
            Play {config.policy}
          </button>

          <button
            type="button"
            disabled={busyCmd || snapshot.status === "completed"}
            onClick={() => void handleStep()}
            className="qx-btn-teal-soft"
            title="Advance exactly 1 simulation tick cleanly"
          >
            <StepForward className="h-4 w-4" />
            Step / Next Event
          </button>

          {(snapshot.status === "running" || snapshot.status === "paused") && (
            <button type="button" disabled={busyCmd} onClick={() => void handlePauseResume()} className="qx-btn-secondary">
              {snapshot.status === "running" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {snapshot.status === "running" ? "Pause" : "Resume"}
            </button>
          )}

          <button type="button" disabled={busyCmd} onClick={() => void handleReset()} className="qx-btn-secondary">
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>

          <button
            type="button"
            disabled={busyCmd || !snapshot.can_add_result}
            onClick={() => void handleAddResult()}
            className="qx-btn-teal-soft"
            title={
              snapshot.can_add_result
                ? "Add this completed Seeded Replay run to the comparison table"
                : "Available after a Seeded Replay run completes"
            }
          >
            <Plus className="h-4 w-4" />
            Add Result
          </button>

          <button
            type="button"
            disabled={busyCmd || autoRun?.status === "running"}
            onClick={() => void handleAutoRun()}
            className="qx-btn-amber ml-auto"
            title="Run all 5 policies × 50 repetitions"
          >
            <Zap className="h-4 w-4" />
            Auto Run (All 5 × 50)
          </button>
        </div>

        {/* Guided Narrative Banner: What is happening now / Why / Next */}
        <div className="rounded-control border border-teal-border bg-teal-soft/35 px-3.5 py-2.5 text-xs text-charcoal grid gap-1 md:grid-cols-3">
          <div>
            <strong className="text-teal">What is happening now:</strong>{" "}
            {snapshot.status === "idle"
              ? `Ready at Tick ${snapshot.tick} with ${snapshot.waiting_queue.length} queued packets.`
              : latestDecision
              ? `${latestDecision.selected_packet_id} selected on ${latestDecision.worker_id ?? "worker"} at Tick ${latestDecision.tick}.`
              : `Tick ${snapshot.tick} (${snapshot.status}) · ${occupiedCount}/${snapshot.slot_layout.total_slots} virtual slots occupied.`}
          </div>
          <div>
            <strong className="text-teal">Why:</strong>{" "}
            {latestDecision?.reason ||
              `Using ${config.policy} policy with ${snapshot.slot_layout.reserved_slots} reserved emergency slots (${snapshot.slot_layout.reserved_percent}%).`}
          </div>
          <div>
            <strong className="text-teal">Next:</strong>{" "}
            {snapshot.status === "completed"
              ? "Review Why Selected?, Packet Trace, or click Add Result to compare policies."
              : "Click Step / Next Event for 1-tick inspection or Play for Guided (1.2s/tick) playback."}
          </div>
        </div>

        {autoRun && autoRun.status === "running" && (
          <div className="rounded-lg bg-amberwarm-soft/70 border border-amberwarm/35 p-3 space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-charcoal">
              <span>
                Auto Run in progress: {autoRun.current_policy} (Rep {autoRun.current_rep}/{autoRun.total_reps})
              </span>
              <span className="font-mono tabular-nums">{autoRun.percent.toFixed(1)}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-card overflow-hidden border border-warm-border">
              <div className="h-full bg-amberwarm-burnt transition-all" style={{ width: `${autoRun.percent}%` }} />
            </div>
          </div>
        )}
      </section>

      {/* BOUNDED BUFFER SLOTS & MEMORY FRAMES CARD */}
      <section className="qx-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-charcoal">Bounded Buffer Slots &amp; Memory Frames</h2>
            <p className="text-xs text-muted-ink">
              {snapshot.slot_layout.formula_text} · Reserved Emergency: {snapshot.slot_layout.reserved_slots} ({snapshot.slot_layout.reserved_percent}%) · Normal Slots: {snapshot.slot_layout.normal_slots}
            </p>
          </div>
          <span className="rounded-full bg-surface border border-warm-border px-3 py-1 text-xs font-mono font-semibold text-charcoal tabular-nums">
            {occupiedCount}/{snapshot.slot_layout.total_slots} occupied
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          {snapshot.buffer_slots.map((slot) => (
            <div
              key={slot.slot_id}
              className={`rounded-control border p-2.5 transition flex flex-col justify-between min-h-[76px] ${
                slot.occupied
                  ? priorityAccent(slot.packet_priority, slot.is_emergency)
                  : slot.reserved
                  ? "border-status-critical/35 bg-status-critical-soft/35 text-charcoal"
                  : "border-warm-border bg-input text-muted-ink"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="font-semibold">{slot.slot_id}</span>
                {slot.reserved && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-status-critical-soft px-1 py-0.5 text-[9px] font-bold text-status-critical border border-status-critical/30">
                    <Lock className="h-2.5 w-2.5" /> EMG
                  </span>
                )}
              </div>
              {slot.occupied ? (
                <div className="mt-1">
                  <div className="font-mono text-xs font-bold">{slot.packet_id}</div>
                  <div className="text-[10px] opacity-80">
                    P{slot.packet_priority} · {slot.size_kb} KB
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-subtle-ink mt-2">Free</div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* LIVE METRIC CARDS + FAIRNESS METER */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Completed", value: snapshot.metrics.completed, accent: "text-teal" },
          { label: "Dropped", value: snapshot.metrics.dropped, accent: "text-status-critical" },
          { label: "Deadline Miss", value: snapshot.metrics.deadline_miss, accent: "text-amberwarm-burnt" },
          { label: "Average Wait", value: `${snapshot.metrics.avg_wait.toFixed(1)}t`, accent: "text-charcoal" },
        ].map((m) => (
          <div key={m.label} className="qx-card p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-ink">{m.label}</span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-subtle-ink">
                Current Run Only
              </span>
            </div>
            <div className={`${presentationMode ? "text-3xl" : "text-2xl"} font-bold tabular-nums ${m.accent}`}>
              {m.value}
            </div>
          </div>
        ))}

        {/* Fairness Meter */}
        <div className="qx-card p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-ink">Fairness Meter (P1–P2)</span>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                snapshot.fairness.status === "red"
                  ? "bg-status-critical"
                  : snapshot.fairness.status === "amber"
                  ? "bg-amberwarm"
                  : "bg-status-success"
              }`}
            />
          </div>
          <div className={`${presentationMode ? "text-3xl" : "text-2xl"} font-bold tabular-nums text-charcoal`}>
            {snapshot.fairness.longest_low_priority_wait}t
          </div>
          <div className="text-[11px] text-muted-ink">
            {snapshot.fairness.responsible_packet_id
              ? `Packet ${snapshot.fairness.responsible_packet_id}`
              : "No low-priority backlog"}
          </div>
        </div>
      </section>

      {/* BUFFER QUEUE + WORKER MONITOR (2-COLUMN) */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Buffer Queue */}
        <div className="qx-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-charcoal">
              Waiting Buffer Queue ({snapshot.waiting_queue.length})
            </h3>
            <span className="text-xs text-muted-ink">Ordered by {config.policy}</span>
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1.5">
            {snapshot.waiting_queue.length === 0 ? (
              <p className="text-xs text-subtle-ink py-6 text-center bg-surface/50 rounded-lg border border-warm-border">
                No packets currently waiting in the bounded buffer.
              </p>
            ) : (
              snapshot.waiting_queue.map((pkt) => (
                <div
                  key={pkt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warm-border bg-input px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-charcoal">{pkt.id}</span>
                    <span className="rounded bg-surface border border-warm-border px-1.5 py-0.5 text-[10px]">
                      P{pkt.priority}
                    </span>
                    {pkt.is_emergency && (
                      <span className="rounded bg-status-critical-soft border border-status-critical/30 px-1.5 py-0.5 text-[10px] font-bold text-status-critical">
                        EMG · {pkt.type}
                      </span>
                    )}
                    <span className="text-muted-ink">
                      rem {pkt.remaining}/{pkt.burst} · dl t={pkt.deadline} · {pkt.owner}
                    </span>
                  </div>
                  {(config.policy === "ASPS" || config.policy === "ASPS_V3") && pkt.asps_score != null && (
                    <span className="font-mono text-[11px] font-semibold text-teal bg-teal-soft border border-teal-border rounded px-2 py-0.5">
                      {pkt.id} · {config.policy === "ASPS_V3" ? "ASPS v3" : "ASPS v2"} {pkt.asps_score.toFixed(1)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Worker Monitor */}
        <div className="qx-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-charcoal">Worker Monitor</h3>
            <span className="text-xs text-muted-ink">
              {config.workers} Normal + 1 Emergency Reserved
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {snapshot.workers.map((w) => (
              <div
                key={w.worker_id}
                className={`rounded-control border p-3 space-y-1.5 ${
                  w.is_reserved
                    ? "border-status-critical/40 bg-status-critical-soft/35"
                    : w.state === "Busy"
                    ? "border-teal-border bg-teal-soft/40"
                    : "border-warm-border bg-input"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-charcoal">
                    {w.is_reserved ? "Reserved Worker (RW1)" : w.worker_id}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      w.state === "Active"
                        ? "bg-status-critical text-white"
                        : w.state === "Busy"
                        ? "bg-teal text-white"
                        : "bg-surface text-muted-ink border border-warm-border"
                    }`}
                  >
                    {w.state}
                  </span>
                </div>
                {w.packet_id ? (
                  <div className="text-xs text-charcoal space-y-0.5">
                    <div className="font-mono font-semibold">
                      {w.packet_id} · P{w.packet_priority}
                    </div>
                    <div className="text-[11px] text-muted-ink tabular-nums">
                      Remaining: {w.remaining_ticks}t {config.policy === "RR" && !w.is_reserved ? `· Quantum ${w.quantum_used}/4` : ""}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-subtle-ink">
                    {w.is_reserved ? "Emergency-only standby" : "Waiting for next pick"}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* GANTT TIMELINE */}
      <section className="qx-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-charcoal">Gantt Execution Timeline</h3>
          <span className="text-xs text-muted-ink font-mono">0 – {maxGanttTick} ticks</span>
        </div>
        <div className="space-y-2 overflow-x-auto">
          {snapshot.workers.map((w) => {
            const segs = snapshot.gantt.filter((g) => g.worker_id === w.worker_id);
            const latestDecision = snapshot.recent_decisions?.[snapshot.recent_decisions.length - 1] ?? null;

  return (
              <div key={w.worker_id} className="flex items-center gap-3 min-w-[480px]">
                <span className="w-16 shrink-0 text-xs font-mono font-semibold text-muted-ink">
                  {w.worker_id}
                </span>
                <div className="relative flex-1 h-7 rounded-md bg-surface border border-warm-border overflow-hidden">
                  {segs.map((seg, i) => {
                    const leftPct = (seg.start_tick / maxGanttTick) * 100;
                    const widthPct = Math.max(1.5, ((seg.end_tick - seg.start_tick) / maxGanttTick) * 100);
                    const latestDecision = snapshot.recent_decisions?.[snapshot.recent_decisions.length - 1] ?? null;

  return (
                      <div
                        key={`${seg.packet_id}-${seg.start_tick}-${i}`}
                        title={`${seg.packet_id} on ${seg.worker_id} (t=${seg.start_tick}→${seg.end_tick}, ${seg.policy})`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-0.5 bottom-0.5 rounded px-1 flex items-center justify-center text-[10px] font-mono font-semibold text-white truncate transition ${
                          highlightedPacketId && seg.packet_id === highlightedPacketId
                            ? "bg-amberwarm-burnt ring-2 ring-charcoal z-10"
                            : seg.is_emergency
                            ? "bg-status-critical"
                            : "bg-teal"
                        } ${
                          highlightedPacketId && seg.packet_id !== highlightedPacketId ? "opacity-35" : ""
                        }`}
                      >
                        {seg.packet_id}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* CHARTS */}
      <AnalyticsCharts waitHistory={snapshot.wait_history} metrics={snapshot.metrics} />

      {/* COMPARISON TABLE + DOWNSIDE EVENTS */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Algorithm Comparison Table */}
        <div className="qx-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-charcoal">Algorithm Comparison (Seeded Replay)</h3>
            <span className="text-[11px] text-muted-ink">Lower Combined Score is better</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-warm-border text-left text-muted-ink">
                  <th className="py-2 pr-2">Policy</th>
                  <th className="py-2 pr-2">Done</th>
                  <th className="py-2 pr-2">Avg Wait</th>
                  <th className="py-2 pr-2">Miss</th>
                  <th className="py-2 pr-2">Drop</th>
                  <th className="py-2 pr-2">Score</th>
                  <th className="py-2">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {results.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-subtle-ink">
                      Run a policy to add its row (or click Auto Run).
                    </td>
                  </tr>
                ) : (
                  results.map((r) => {
                    const isBest = bestRow?.id === r.id;
                    const waitDiff = bestRow ? (r.avg_wait - bestRow.avg_wait).toFixed(1) : "0.0";
                    const missDiff = bestRow ? r.deadline_miss - bestRow.deadline_miss : 0;
                    const latestDecision = snapshot.recent_decisions?.[snapshot.recent_decisions.length - 1] ?? null;

  return (
                      <tr key={r.id} className="border-b border-warm-divider tabular-nums">
                        <td className="py-2 pr-2 font-bold text-charcoal">
                          {r.policy} {r.repetitions > 1 ? <span className="text-[10px] text-subtle-ink">×{r.repetitions}</span> : null}
                        </td>
                        <td className="py-2 pr-2">{r.completed}</td>
                        <td className="py-2 pr-2">{r.avg_wait.toFixed(1)}</td>
                        <td className="py-2 pr-2">{r.deadline_miss}</td>
                        <td className="py-2 pr-2 text-muted-ink">{r.dropped}</td>
                        <td className="py-2 pr-2 font-mono font-semibold text-teal">{r.combined_score.toFixed(2)}</td>
                        <td className="py-2">
                          {isBest ? (
                            <span className="rounded-full bg-teal-soft border border-teal-border px-2 py-0.5 text-[10px] font-bold text-teal">
                              Best
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-ink">
                              wait {Number(waitDiff) >= 0 ? `+${waitDiff}` : waitDiff}, misses {missDiff >= 0 ? `+${missDiff}` : missDiff} vs Best
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-subtle-ink">
            Drops are primarily driven by buffer capacity; they are shown for context and are not used to rank scheduling policies.
          </p>
        </div>

        {/* Downside Events Table */}
        <div className="qx-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-charcoal">
              Downside Events ({filteredDownside.length})
            </h3>
            <div className="flex gap-1">
              {(["all", "miss", "drop"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDownsideFilter(f)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    downsideFilter === f
                      ? "bg-teal-soft text-teal border border-teal-border"
                      : "bg-surface text-muted-ink border border-warm-border"
                  }`}
                >
                  {f === "all" ? "All" : f === "miss" ? "Miss only" : "Drop only"}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-warm-border text-left text-muted-ink">
                  <th className="py-1.5 pr-2">Kind</th>
                  <th className="py-1.5 pr-2">Packet</th>
                  <th className="py-1.5 pr-2">Tick</th>
                  <th className="py-1.5">Reason</th>
                </tr>
              </thead>
              <tbody>
                {filteredDownside.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-subtle-ink">
                      No MISS or DROP events recorded in this run.
                    </td>
                  </tr>
                ) : (
                  filteredDownside.map((ev) => (
                    <tr key={ev.seq} className="border-b border-warm-divider">
                      <td className="py-1.5 pr-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            ev.kind === "DROP"
                              ? "bg-status-critical-soft text-status-critical"
                              : "bg-amberwarm-soft text-amberwarm-burnt"
                          }`}
                        >
                          {ev.kind}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2 font-mono font-semibold">{ev.packet_id || "—"}</td>
                      <td className="py-1.5 pr-2 font-mono tabular-nums">{ev.tick}</td>
                      <td className="py-1.5 text-muted-ink">{ev.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 9-MODULE DISCOVERY AREA */}
      <section className="qx-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-charcoal">Simulator Modules &amp; OS Labs (All 9 Modules)</h2>
            <p className="text-xs text-muted-ink">
              Click any module card below to open its interactive visualizer and real backend telemetry.
            </p>
          </div>
          <span className="text-xs font-mono text-teal font-semibold">
            Active: {OS_MODULES.find((m) => m.key === activeModule)?.label}
          </span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {OS_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isSelected = activeModule === mod.key;
            let statusBadge = "Ready";
            if (mod.key === "why_selected") {
              statusBadge = latestDecision ? "Live" : "No run yet";
            } else if (mod.key === "packet_trace") {
              statusBadge = snapshot.tick > 0 ? "Live" : "No run yet";
            } else if (mod.key === "recommender") {
              statusBadge = snapshot.metrics.completed > 0 ? "Ready" : "Needs completed run";
            } else if (mod.key === "asps_v3") {
              statusBadge = snapshot.config.policy === "ASPS_V3" ? "Live" : "Ready";
            } else if (mod.key === "emergency_lane") {
              statusBadge = snapshot.emergency.active ? "Live" : "Ready";
            } else if (mod.key === "banker_deadlock") {
              statusBadge = snapshot.tick > 0 ? "Live" : "Ready";
            } else if (mod.key === "protection_matrix") {
              statusBadge = "Demo preview";
            }

            return (
              <div
                key={mod.key}
                className={`rounded-card border p-3.5 flex flex-col justify-between gap-2.5 qx-smooth ${
                  isSelected
                    ? "border-teal bg-teal-soft/35 ring-1 ring-teal/30"
                    : "border-warm-border bg-card hover:bg-surface/60"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-charcoal flex items-center gap-1.5">
                      <Icon className="h-4 w-4 text-teal" />
                      {mod.label}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        statusBadge === "Live"
                          ? "bg-teal-soft text-teal border-teal-border"
                          : statusBadge === "Demo preview"
                          ? "bg-amberwarm-soft text-amberwarm-burnt border-amberwarm/30"
                          : "bg-surface text-muted-ink border-warm-border"
                      }`}
                    >
                      {statusBadge}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-ink">{mod.shortDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveModule(mod.key);
                    document.getElementById("os-modules-workbench")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className={isSelected ? "qx-btn-primary py-1.5 px-3 text-xs w-full" : "qx-btn-secondary py-1.5 px-3 text-xs w-full"}
                >
                  Open Panel
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* ADVANCED OS LAB PANELS */}
      <AdvancedOsTabs
        snapshot={snapshot}
        token={token}
        demoRole={demoRole}
        onChangeDemoRole={setDemoRole}
        onSnapshotUpdate={setSnapshot}
        onHighlightPacket={setHighlightedPacketId}
        activeTab={activeModule}
        onTabChange={setActiveModule}
      />

      {/* PRESENTATION MODE NARRATION BAR */}
      {presentationMode && (
        <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-card border border-teal-border bg-card/95 backdrop-blur px-5 py-3 shadow-warm-md flex items-center justify-between gap-3">
          <div className="text-sm font-medium text-charcoal">
            <span className="text-xs font-bold uppercase tracking-wider text-teal mr-2">Live Narration:</span>
            {snapshot.narration}
          </div>
          <span className="text-xs font-mono text-muted-ink shrink-0">Tick {snapshot.tick}</span>
        </div>
      )}
    </div>
  );
}
