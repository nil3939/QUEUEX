"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  StepForward,
  Wifi,
} from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type {
  EmergencyWalkthroughResult,
  SimulationSnapshot,
} from "@/types/queuex";

const BANDWIDTH_OPTIONS = [10, 25, 50, 100];

const PIPELINE_STEPS = [
  { id: "buffer_full_normal", altId: "all_slots_busy", label: "Incoming Packet & Pool Check" },
  { id: "detect", altId: "detect", label: "Emergency Detector" },
  { id: "reserved_slot", altId: "fallback_eviction", label: "Reserved Emergency Slot" },
  { id: "worker_active", altId: "worker_active", label: "Reserved Worker" },
  { id: "delivered", altId: "delivered", label: "Simulated Network Delivery" },
] as const;

export function EmergencyLanePanel({
  snapshot,
  token,
  demoRole,
  onSnapshotUpdate,
}: {
  snapshot: SimulationSnapshot;
  token: string;
  demoRole: "user" | "operator" | "admin";
  onSnapshotUpdate: (snap: SimulationSnapshot) => void;
}) {
  const [walkthrough, setWalkthrough] = useState<EmergencyWalkthroughResult | null>(null);
  const [stageIdx, setStageIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busyScenario, setBusyScenario] = useState<string | null>(null);
  const [busyBw, setBusyBw] = useState(false);
  const [emergencyToken, setEmergencyToken] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const activeStage = walkthrough?.stages[stageIdx] ?? null;
  const viewSnap = activeStage ? activeStage.snapshot : snapshot;
  const layout = viewSnap.slot_layout;
  const normalSlots = viewSnap.buffer_slots.filter((s) => !s.reserved);
  const reservedSlots = viewSnap.buffer_slots.filter((s) => s.reserved);
  const normalUsed = normalSlots.filter((s) => s.occupied).length;
  const reservedUsed = reservedSlots.filter((s) => s.occupied).length;
  const rw = viewSnap.workers.find((w) => w.is_reserved);

  useEffect(() => {
    if (!playing || !walkthrough) return;
    if (stageIdx >= walkthrough.stages.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStageIdx((prev) => Math.min(walkthrough.stages.length - 1, prev + 1));
    }, 1400);
    return () => clearTimeout(timer);
  }, [playing, stageIdx, walkthrough]);

  async function handleBandwidthChange(bw: number) {
    setBusyBw(true);
    setErr(null);
    setStatusMsg(null);
    try {
      const res = await queuexApi.updateConfig(token, snapshot.simulation_id, {
        ...snapshot.config,
        bandwidth_mbps: bw,
      });
      onSnapshotUpdate(res.snapshot);
      setWalkthrough(null);
      setPlaying(false);
      setStatusMsg(
        `Virtual Wi-Fi Bandwidth updated to ${bw} Mbps (${res.snapshot.slot_layout.total_slots} Total Virtual Slots: ${res.snapshot.slot_layout.normal_slots} Normal, ${res.snapshot.slot_layout.reserved_slots} Reserved).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update bandwidth.");
    } finally {
      setBusyBw(false);
    }
  }

  async function runScenario(scenario: "reserved_access" | "all_busy_fallback") {
    setBusyScenario(scenario);
    setErr(null);
    setStatusMsg(null);
    setPlaying(false);
    try {
      const res = await queuexApi.runEmergencyWalkthrough(
        token,
        snapshot.simulation_id,
        scenario,
        snapshot.config.bandwidth_mbps
      );
      setWalkthrough(res);
      setStageIdx(0);
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Emergency walkthrough failed.");
    } finally {
      setBusyScenario(null);
    }
  }

  async function handleManualTrigger() {
    setErr(null);
    setStatusMsg(null);
    try {
      const res = await queuexApi.triggerEmergencyTest(
        token,
        snapshot.simulation_id,
        emergencyToken.trim()
      );
      onSnapshotUpdate(res.snapshot);
      setStatusMsg("Manual Emergency Override activated on backend.");
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "Manual override token verification failed (Admin session required)."
      );
    }
  }

  const totalSlots = Math.max(1, layout.total_slots);
  const normalPct = Math.round((layout.normal_slots / totalSlots) * 100);
  const reservedPct = 100 - normalPct;
  const mbpsPerSlot = layout.mbps_per_slot ?? 5;
  const normalMbps = layout.normal_mbps ?? layout.normal_slots * mbpsPerSlot;
  const reservedMbps = layout.reserved_mbps ?? layout.reserved_slots * mbpsPerSlot;

  return (
    <div className="space-y-5">
      {/* Header + Virtual Wi-Fi Honesty Notice */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-status-critical" />
            <h4 className="text-base font-bold text-charcoal">
              Emergency Lane — Priority Network Allocation
            </h4>
          </div>
          <p className="text-xs text-muted-ink mt-0.5">
            How Emergency Packets Get Network Access even when the normal Wi-Fi buffer is 100% full.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase text-muted-ink">
            Virtual Wi-Fi Bandwidth:
          </span>
          <div className="inline-flex rounded-control border border-warm-border bg-card p-1 gap-1">
            {BANDWIDTH_OPTIONS.map((bw) => (
              <button
                key={bw}
                type="button"
                disabled={busyBw}
                onClick={() => void handleBandwidthChange(bw)}
                className={`px-2.5 py-1 rounded text-xs font-mono font-semibold qx-smooth ${
                  snapshot.config.bandwidth_mbps === bw
                    ? "bg-teal text-white"
                    : "text-charcoal hover:bg-surface"
                }`}
              >
                {bw} Mbps
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-control border border-amberwarm/40 bg-amberwarm-soft/50 px-3.5 py-2 text-xs text-charcoal flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Virtual Teaching Model:</strong> 1 virtual slot = {mbpsPerSlot} Mbps of modelled
          capacity. This is an educational abstraction, not a real Wi-Fi speed measurement.
        </span>
        <span className="font-mono text-[11px] text-amberwarm-burnt font-semibold">
          {layout.formula_text}
        </span>
      </div>

      {/* Live Key Metrics Row (Exact Requested Labels) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="qx-surface p-3">
          <div className="text-[11px] text-muted-ink">Virtual Wi-Fi Bandwidth</div>
          <div className="text-sm font-bold font-mono text-charcoal tabular-nums">
            {layout.bandwidth_mbps} Mbps
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] text-muted-ink">Total Virtual Slots</div>
          <div className="text-sm font-bold font-mono text-charcoal tabular-nums">
            {layout.total_slots} slots
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] text-muted-ink">Normal Slots</div>
          <div className="text-sm font-bold font-mono text-charcoal tabular-nums">
            {normalUsed}/{layout.normal_slots} ({normalMbps} Mbps)
          </div>
        </div>
        <div className="qx-surface p-3 border-teal-border bg-teal-soft/35">
          <div className="text-[11px] text-teal font-semibold">Reserved Emergency Slots</div>
          <div className="text-sm font-bold font-mono text-teal tabular-nums">
            {reservedUsed}/{layout.reserved_slots} ({reservedMbps} Mbps)
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] text-muted-ink">Active Worker</div>
          <div className="text-sm font-bold font-mono text-charcoal">
            {rw ? `${rw.worker_id} (${rw.state})` : "RW1 (Standby)"}
          </div>
        </div>
        <div className="qx-surface p-3">
          <div className="text-[11px] text-muted-ink">Simulated Delivery Status</div>
          <div className="text-xs font-bold text-charcoal mt-0.5">
            {activeStage
              ? activeStage.pipeline_step === "delivered"
                ? "Delivered via Reserved Lane"
                : activeStage.title
              : viewSnap.emergency.active
              ? `Emergency Active (${viewSnap.emergency.countdown} ticks)`
              : "Standby / Ready"}
          </div>
        </div>
      </div>

      {/* Bandwidth Capacity Bar */}
      <div className="qx-surface p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-charcoal flex items-center gap-1.5">
            <Wifi className="h-3.5 w-3.5 text-teal" />
            Emergency Allocation Split ({layout.bandwidth_mbps} Mbps = {layout.total_slots} Virtual Slots)
          </span>
          <span className="text-muted-ink font-mono text-[11px]">
            Normal Pool: {normalPct}% · Locked Reserved Pool: {reservedPct}%
          </span>
        </div>
        <div className="h-3 w-full rounded-full overflow-hidden border border-warm-border bg-card flex">
          <div
            className="bg-[#4C7897] h-full qx-smooth"
            style={{ width: `${normalPct}%` }}
            title={`Normal Slots: ${layout.normal_slots} (${normalMbps} Mbps)`}
          />
          <div
            className="bg-status-critical h-full qx-smooth"
            style={{ width: `${reservedPct}%` }}
            title={`Reserved Emergency Slots: ${layout.reserved_slots} (${reservedMbps} Mbps)`}
          />
        </div>
      </div>

      {/* Guided Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={busyScenario !== null}
          onClick={() => void runScenario("reserved_access")}
          className="qx-btn-primary text-xs"
        >
          <Play className="h-3.5 w-3.5" />
          {busyScenario === "reserved_access"
            ? "Building Backend Trace..."
            : "Run Emergency Allocation Demo"}
        </button>
        <button
          type="button"
          disabled={busyScenario !== null}
          onClick={() => void runScenario("all_busy_fallback")}
          className="qx-btn-amber text-xs"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          {busyScenario === "all_busy_fallback"
            ? "Simulating All-Busy Fallback..."
            : "All Slots Busy — Emergency Fallback"}
        </button>

        {walkthrough && (
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="qx-btn-secondary py-1.5 px-3 text-xs"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              disabled={stageIdx >= walkthrough.stages.length - 1}
              onClick={() => {
                setPlaying(false);
                setStageIdx((i) => Math.min(walkthrough.stages.length - 1, i + 1));
              }}
              className="qx-btn-teal-soft py-1.5 px-3 text-xs"
            >
              <StepForward className="h-3.5 w-3.5" />
              Next Stage
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStageIdx(0);
              }}
              className="qx-btn-secondary py-1.5 px-3 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        )}
      </div>

      {err && (
        <div className="rounded-control border border-status-critical/30 bg-status-critical-soft px-3 py-2 text-xs text-status-critical">
          {err}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-control border border-teal-border bg-teal-soft/50 px-3 py-2 text-xs text-teal">
          {statusMsg}
        </div>
      )}

      {/* Large Interactive Network Allocation Diagram */}
      <div className="qx-surface p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-charcoal">
            Network Allocation Pipeline Diagram
          </h5>
          {activeStage && (
            <span className="rounded-full bg-teal text-white px-2.5 py-0.5 text-[11px] font-semibold">
              Stage {activeStage.stage_number} / {walkthrough?.stages.length}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 items-center">
          {PIPELINE_STEPS.map((step, idx) => {
            const cur = activeStage?.pipeline_step;
            const isCurrent = cur === step.id || cur === step.altId;
            const stepOrder = PIPELINE_STEPS.findIndex(
              (p) => p.id === cur || p.altId === cur
            );
            const isPassed = activeStage ? idx < stepOrder : false;
            return (
              <div
                key={step.id}
                className={`rounded-card border p-2.5 text-center qx-smooth relative ${
                  isCurrent
                    ? "border-status-critical bg-status-critical-soft/70 ring-2 ring-status-critical/25"
                    : isPassed
                    ? "border-teal-border bg-teal-soft/50"
                    : "border-warm-border bg-card"
                }`}
              >
                <div className="text-[10px] font-mono text-muted-ink">STEP {idx + 1}</div>
                <div className="text-xs font-bold text-charcoal mt-0.5">{step.label}</div>
                {idx < PIPELINE_STEPS.length - 1 && (
                  <ArrowRight className="hidden lg:block h-3.5 w-3.5 text-muted-ink absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 bg-surface rounded-full" />
                )}
              </div>
            );
          })}
        </div>

        {/* Active Stage Explanation Card */}
        {activeStage && (
          <div className="rounded-card border border-teal-border bg-card p-3.5 space-y-2 qx-smooth">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-charcoal flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-teal" />
                {activeStage.title}
              </span>
              <span className="text-xs font-mono text-muted-ink">
                Tick {viewSnap.tick}
              </span>
            </div>
            <p className="text-xs text-charcoal">
              <strong>What is happening now:</strong> {activeStage.summary}
            </p>
            <p className="text-xs text-muted-ink">
              <strong>Why:</strong> {activeStage.why}
            </p>
            <p className="text-xs text-teal font-medium">
              <strong>Next:</strong> {activeStage.next}
            </p>
          </div>
        )}

        {/* Normal Pool vs Locked Reserved Pool Visual Slots */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-card border border-warm-border bg-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-charcoal">
                Normal Buffer Pool ({normalUsed}/{layout.normal_slots} slots occupied)
              </span>
              <span className="text-[11px] text-muted-ink">
                {normalUsed === layout.normal_slots ? "100% Full — New normal traffic must wait or drop" : "Accepts normal packets"}
              </span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {normalSlots.map((slot) => (
                <div
                  key={slot.slot_id}
                  className={`rounded-control border p-2 text-center qx-smooth ${
                    slot.occupied
                      ? "border-[#4C7897]/50 bg-[#4C7897]/10"
                      : "border-warm-border bg-surface/60"
                  }`}
                >
                  <div className="text-[10px] font-mono text-muted-ink">{slot.slot_id}</div>
                  <div className="text-xs font-bold font-mono text-charcoal mt-0.5 truncate">
                    {slot.occupied ? slot.packet_id : "Empty"}
                  </div>
                  {slot.occupied && (
                    <div className="text-[10px] text-muted-ink">P{slot.packet_priority}</div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-card border border-status-critical/35 bg-status-critical-soft/25 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-status-critical flex items-center gap-1">
                <Lock className="h-3.5 w-3.5" />
                Reserved Emergency Pool ({reservedUsed}/{layout.reserved_slots})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {reservedSlots.map((slot) => (
                <div
                  key={slot.slot_id}
                  className={`rounded-control border p-2 text-center qx-smooth ${
                    slot.occupied
                      ? "border-status-critical bg-status-critical text-white"
                      : "border-status-critical/30 bg-card text-charcoal"
                  }`}
                >
                  <div className="text-[10px] font-mono opacity-80">
                    {slot.slot_id} (EMG)
                  </div>
                  <div className="text-xs font-bold font-mono mt-0.5 truncate">
                    {slot.occupied ? slot.packet_id : "Locked Ready"}
                  </div>
                </div>
              ))}
            </div>
            <div className="rounded-control border border-warm-border bg-card p-2.5 text-xs">
              <div className="text-[11px] text-muted-ink">Dedicated Emergency Worker</div>
              <div className="font-mono font-bold text-charcoal mt-0.5">
                {rw
                  ? `${rw.worker_id} · ${rw.state}${rw.packet_id ? ` → ${rw.packet_id}` : ""}`
                  : "RW1 · Standby"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Prominent Educational Key Takeaway */}
      <div className="rounded-card border border-teal-border bg-teal-soft/50 p-3.5 flex items-start gap-2.5">
        <CheckCircle2 className="h-4 w-4 text-teal shrink-0 mt-0.5" />
        <p className="text-xs text-charcoal leading-relaxed">
          <strong>Key Takeaway:</strong> Normal traffic cannot consume reserved emergency slots, so
          critical hospital, fire, and police packets still receive deterministic access even when
          normal capacity is saturated. If every reserved slot is also busy with emergencies, the
          fallback evicts only the lowest-priority waiting normal packet—never another emergency.
        </p>
      </div>

      {/* Optional Demo Admin Manual Override */}
      <details className="qx-surface p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-charcoal">
          Advanced: Manual Emergency Override (Demo Role: {demoRole})
        </summary>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={emergencyToken}
            onChange={(e) => setEmergencyToken(e.target.value)}
            placeholder="Admin override token (e.g. EMG-2026 if server admin)"
            className="qx-input py-1.5 text-xs w-64"
          />
          <button
            type="button"
            onClick={() => void handleManualTrigger()}
            className="qx-btn-danger py-1.5 px-3 text-xs"
          >
            Trigger Manual Override
          </button>
          <span className="text-[11px] text-muted-ink">
            Note: Anonymous visitor sessions cannot run privileged server-wide admin overrides.
          </span>
        </div>
      </details>
    </div>
  );
}
