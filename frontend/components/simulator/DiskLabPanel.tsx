"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import type { DiskDirection } from "@/types/queuex";

interface DiskMove {
  from: number;
  to: number;
  distance: number;
}

interface DiskAlgoResult {
  path: number[];
  moves: DiskMove[];
  total_head_movement: number;
}

const ALGOS = ["FCFS", "SSTF", "SCAN", "C-SCAN"] as const;

export function DiskLabPanel({ token }: { token: string }) {
  const [queueText, setQueueText] = useState("98, 183, 37, 122, 14, 124, 65, 67");
  const [head, setHead] = useState(53);
  const [direction, setDirection] = useState<DiskDirection>("right");
  const [selectedAlgo, setSelectedAlgo] = useState<(typeof ALGOS)[number]>("SCAN");
  const [results, setResults] = useState<Record<string, DiskAlgoResult>>({});
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function runDisk() {
    setLoading(true);
    setErr(null);
    setPlaying(false);
    try {
      const queue = queueText
        .split(/[\s,]+/)
        .map((x) => Number(x.trim()))
        .filter((x) => Number.isFinite(x) && x >= 0 && x <= 199);
      const res = await queuexApi.runDiskLab(token, queue, head, direction);
      setResults(((res.algorithms ?? res.results) as Record<string, DiskAlgoResult>) || {});
      setStepIdx(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Disk Lab request failed.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runDisk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentAlgo = results[selectedAlgo];
  const path = currentAlgo?.path ?? [head];
  const moves = currentAlgo?.moves ?? [];
  const visiblePath = path.slice(0, Math.max(1, stepIdx + 1));
  const currentTrack = visiblePath[visiblePath.length - 1] ?? head;

  useEffect(() => {
    if (!playing || path.length <= 1) return;
    if (stepIdx >= path.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStepIdx((prev) => Math.min(path.length - 1, prev + 1));
    }, 850);
    return () => clearTimeout(timer);
  }, [playing, stepIdx, path.length]);

  const toX = (track: number) => 20 + (track / 199) * 560;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-charcoal">
            Disk Lab — Track Head Movement (0–199)
          </h4>
          <p className="text-xs text-muted-ink">
            Compare FCFS, SSTF, SCAN, and C-SCAN seek distances on an interactive 0–199 cylinder track.
          </p>
        </div>
      </div>

      <div className="rounded-control border border-warm-border bg-surface px-3 py-2 text-[11px] text-muted-ink">
        Virtual teaching model: cylinder tracks 0–199 are simulated inside QueueX—no real disk or storage hardware is accessed.
      </div>

      {/* Controls */}
      <div className="grid gap-2.5 sm:grid-cols-4 items-end">
        <label className="sm:col-span-2 space-y-1">
          <span className="text-[11px] font-semibold uppercase text-muted-ink">Request Queue (0–199)</span>
          <input
            value={queueText}
            onChange={(e) => setQueueText(e.target.value)}
            className="qx-input w-full text-xs font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold uppercase text-muted-ink">Initial Head</span>
          <input
            type="number"
            min={0}
            max={199}
            value={head}
            onChange={(e) => setHead(Number(e.target.value))}
            className="qx-input w-full text-xs font-mono"
          />
        </label>
        <div className="flex gap-2">
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as DiskDirection)}
            className="qx-input text-xs flex-1"
          >
            <option value="right">Right (→ 199)</option>
            <option value="left">Left (← 0)</option>
          </select>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runDisk()}
            className="qx-btn-primary py-2 px-3 text-xs"
          >
            Run
          </button>
        </div>
      </div>

      {err && <p className="text-xs text-status-critical">{err}</p>}

      {/* Algorithm Selector Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {ALGOS.map((algo) => {
          const r = results[algo];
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
                selectedAlgo === algo
                  ? "border-teal bg-teal-soft/60 ring-2 ring-teal/20"
                  : "border-warm-border bg-card hover:bg-surface"
              }`}
            >
              <div className="text-xs font-bold text-charcoal">{algo}</div>
              <div className="text-xs font-mono text-muted-ink mt-1">
                Total Seek: <strong className="text-charcoal">{r ? r.total_head_movement : "—"}</strong>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Track Axis + Path */}
      <div className="qx-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-charcoal">
            {selectedAlgo} Head Trajectory · Current Track:{" "}
            <span className="font-mono text-teal">{currentTrack}</span> (Step {stepIdx} /{" "}
            {Math.max(0, path.length - 1)})
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={path.length <= 1}
              onClick={() => setPlaying((p) => !p)}
              className="qx-btn-primary py-1 px-2.5 text-xs"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              disabled={stepIdx >= path.length - 1}
              onClick={() => {
                setPlaying(false);
                setStepIdx((i) => Math.min(path.length - 1, i + 1));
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

        <svg
          viewBox={`0 0 600 ${Math.max(150, 48 + path.length * 16)}`}
          className="w-full rounded border border-warm-border bg-card"
        >
          {/* Axis */}
          <line x1={20} y1={24} x2={580} y2={24} stroke="#96958C" strokeWidth={1.5} />
          {[0, 50, 100, 150, 199].map((tick) => (
            <g key={tick}>
              <line x1={toX(tick)} y1={19} x2={toX(tick)} y2={29} stroke="#73766F" strokeWidth={1.2} />
              <text x={toX(tick)} y={14} textAnchor="middle" fontSize={10} fill="#73766F" fontFamily="monospace">
                {tick}
              </text>
            </g>
          ))}

          {/* Path segments */}
          {visiblePath.map((track, idx) => {
            const y = 44 + idx * 16;
            const x = toX(track);
            const prevTrack = idx > 0 ? visiblePath[idx - 1] : null;
            const prevY = 44 + (idx - 1) * 16;
            return (
              <g key={`${track}-${idx}`}>
                {prevTrack !== null && (
                  <line
                    x1={toX(prevTrack)}
                    y1={prevY}
                    x2={x}
                    y2={y}
                    stroke="#147D72"
                    strokeWidth={2}
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={idx === visiblePath.length - 1 ? 5 : 3.5}
                  fill={idx === visiblePath.length - 1 ? "#B94D55" : "#147D72"}
                />
                <text x={x + 8} y={y + 3} fontSize={10} fill="#292D2B" fontFamily="monospace">
                  {track}
                </text>
              </g>
            );
          })}
        </svg>

        {moves.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-muted-ink">
            {moves.slice(0, stepIdx).map((m, i) => (
              <span key={i} className="rounded bg-card border border-warm-border px-2 py-0.5">
                {m.from}→{m.to} ({m.distance})
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
