"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RefreshCw, RotateCcw, StepForward } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { SimulationSnapshot } from "@/types/queuex";

interface PagerStep {
  step: number;
  page: number;
  status: "HIT" | "FAULT";
  evicted?: number | null;
  frames: number[];
  ref_bits?: number[];
}

interface PagerAlgoResult {
  hits: number;
  faults: number;
  hit_ratio: number;
  steps: PagerStep[];
}

const ALGOS = ["FIFO", "LRU", "Clock", "Optimal"] as const;

export function MemoryPagerPanel({
  snapshot,
  token,
}: {
  snapshot: SimulationSnapshot;
  token: string;
}) {
  const [frames, setFrames] = useState(3);
  const [selectedAlgo, setSelectedAlgo] = useState<(typeof ALGOS)[number]>("LRU");
  const [refString, setRefString] = useState<number[]>([]);
  const [results, setResults] = useState<Record<string, PagerAlgoResult>>({});
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function loadPager(frameCount = frames) {
    setLoading(true);
    setErr(null);
    setPlaying(false);
    try {
      const res = await queuexApi.getPager(token, snapshot.simulation_id, frameCount);
      setRefString((res.reference_string as number[]) || []);
      setResults((res.results as Record<string, PagerAlgoResult>) || {});
      setStepIdx(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load page replacement trace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPager(frames);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.simulation_id]);

  const algoRes = results[selectedAlgo];
  const steps = algoRes?.steps ?? [];
  const currentStep = steps[stepIdx] ?? null;

  useEffect(() => {
    if (!playing || steps.length === 0) return;
    if (stepIdx >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
    }, 900);
    return () => clearTimeout(timer);
  }, [playing, stepIdx, steps.length]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-charcoal">
            Memory &amp; Pager — Page Replacement Lab
          </h4>
          <p className="text-xs text-muted-ink">
            Step through virtual page frames across FIFO, LRU, Clock, and Optimal policies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-ink flex items-center gap-1.5">
            Frames:
            <select
              value={frames}
              onChange={(e) => {
                const f = Number(e.target.value);
                setFrames(f);
                void loadPager(f);
              }}
              className="qx-input py-1 px-2 text-xs"
            >
              {[2, 3, 4, 5, 6].map((f) => (
                <option key={f} value={f}>
                  {f} frames
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPager(frames)}
            className="qx-btn-secondary py-1.5 px-3 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Reference String
          </button>
        </div>
      </div>

      <div className="rounded-control border border-warm-border bg-surface px-3 py-2 text-[11px] text-muted-ink">
        Educational simulation only: frames represent logical virtual pages derived from packet activity—not host RAM allocation.
      </div>

      {err && <p className="text-xs text-status-critical">{err}</p>}

      {/* Policy Comparison Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {ALGOS.map((algo) => {
          const r = results[algo];
          const active = selectedAlgo === algo;
          return (
            <button
              key={algo}
              type="button"
              onClick={() => {
                setSelectedAlgo(algo);
                setStepIdx(0);
                setPlaying(false);
              }}
              className={`text-left rounded-card border p-3 qx-smooth ${
                active
                  ? "border-teal bg-teal-soft/60 ring-2 ring-teal/20"
                  : "border-warm-border bg-card hover:bg-surface"
              }`}
            >
              <div className="text-xs font-bold text-charcoal">{algo}</div>
              {r ? (
                <div className="mt-1 font-mono text-xs text-muted-ink">
                  Hits {r.hits} · Faults {r.faults} ({(r.hit_ratio * 100).toFixed(0)}%)
                </div>
              ) : (
                <div className="mt-1 text-xs text-muted-ink">—</div>
              )}
            </button>
          );
        })}
      </div>

      {/* Reference String Bar */}
      {refString.length > 0 && (
        <div className="qx-surface p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-charcoal">
              Page Reference Sequence ({refString.length} accesses)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={steps.length === 0}
                onClick={() => setPlaying((p) => !p)}
                className="qx-btn-primary py-1 px-2.5 text-xs"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                disabled={stepIdx >= steps.length - 1}
                onClick={() => {
                  setPlaying(false);
                  setStepIdx((i) => Math.min(steps.length - 1, i + 1));
                }}
                className="qx-btn-teal-soft py-1 px-2.5 text-xs"
              >
                <StepForward className="h-3.5 w-3.5" />
                Step
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(0);
                }}
                className="qx-btn-secondary py-1 px-2.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {refString.map((page, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(idx);
                }}
                className={`px-2 py-1 rounded font-mono text-xs border qx-smooth ${
                  idx === stepIdx
                    ? "bg-teal text-white border-teal font-bold"
                    : idx < stepIdx
                    ? "bg-card text-charcoal border-warm-border"
                    : "bg-surface text-muted-ink border-warm-border/60"
                }`}
              >
                {page}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Visual Rectangular Logical Frame Slots */}
      {currentStep && (
        <div className="qx-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-charcoal">
              Step {currentStep.step} / {steps.length} · Requesting Page{" "}
              <span className="font-mono text-teal">{currentStep.page}</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                currentStep.status === "HIT"
                  ? "bg-teal-soft text-teal border border-teal-border"
                  : "bg-status-critical-soft text-status-critical border border-status-critical/30"
              }`}
            >
              {currentStep.status}
              {currentStep.evicted !== null && currentStep.evicted !== undefined
                ? ` · Evicted Page ${currentStep.evicted}`
                : ""}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {Array.from({ length: frames }, (_, idx) => {
              const val = currentStep.frames[idx];
              const isCurrentPage = val === currentStep.page;
              return (
                <div
                  key={idx}
                  className={`rounded-card border p-3 text-center qx-smooth ${
                    isCurrentPage
                      ? "border-teal bg-teal-soft/70 ring-2 ring-teal/20"
                      : val !== undefined
                      ? "border-warm-border bg-card"
                      : "border-dashed border-warm-border bg-surface/60"
                  }`}
                >
                  <div className="text-[10px] font-mono text-muted-ink">Frame {idx + 1}</div>
                  <div className="text-base font-bold font-mono text-charcoal mt-1">
                    {val !== undefined ? `P${val}` : "Empty"}
                  </div>
                  {selectedAlgo === "Clock" && currentStep.ref_bits && val !== undefined && (
                    <div className="text-[10px] font-mono text-muted-ink mt-0.5">
                      ref={currentStep.ref_bits[idx] ?? 0}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
