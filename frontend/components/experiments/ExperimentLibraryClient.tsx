"use client";

import { useEffect, useState } from "react";
import { BookOpen, FlaskConical, Play, X } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SimulatorWorkspace } from "@/components/simulator/SimulatorWorkspace";
import type { ExperimentTemplate, PlatformRole, SimulationSnapshot } from "@/types/queuex";

export function ExperimentLibraryClient() {
  const [templates, setTemplates] = useState<ExperimentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [instructionsTpl, setInstructionsTpl] = useState<ExperimentTemplate | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [activeLaunch, setActiveLaunch] = useState<{
    template: ExperimentTemplate;
    snapshot: SimulationSnapshot;
    token: string;
    role: PlatformRole;
    isGuest: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await queuexApi.listTemplates();
        if (active) setTemplates(res.items);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Could not load experiment templates.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleStart(tpl: ExperimentTemplate) {
    setLaunchingId(tpl.id);
    setError(null);
    try {
      let token = "";
      let isGuest = true;
      let role: PlatformRole = "guest";

      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          token = session.access_token;
          isGuest = false;
          role = "user";
        }
      }

      if (!token) {
        const demo = await queuexApi.createGuestDemoSession();
        token = demo.token;
        isGuest = true;
        role = "guest";
      }

      const launched = await queuexApi.launchTemplate(token, tpl.id);
      setActiveLaunch({
        template: launched.template,
        snapshot: launched.snapshot,
        token,
        role,
        isGuest,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start experiment.");
    } finally {
      setLaunchingId(null);
    }
  }

  if (activeLaunch) {
    return (
      <div className="space-y-4">
        <div className="qx-card p-4 flex flex-wrap items-center justify-between gap-3 border-teal-border bg-teal-soft/35">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal">
              Experiment {activeLaunch.template.code} · {activeLaunch.template.os_concept} (v{activeLaunch.template.version})
            </span>
            <h2 className="text-base font-bold text-charcoal">{activeLaunch.template.name}</h2>
            <p className="text-xs text-muted-ink">{activeLaunch.template.instructions}</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveLaunch(null)}
            className="qx-btn-secondary py-1.5 px-3 text-xs"
          >
            ← Back to Experiment Library
          </button>
        </div>

        <SimulatorWorkspace
          initialSnapshot={activeLaunch.snapshot}
          token={activeLaunch.token}
          role={activeLaunch.role}
          isGuestDemo={activeLaunch.isGuest}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal flex items-center gap-1.5">
          <FlaskConical className="h-3.5 w-3.5" /> Ready-Made Lab Curriculum
        </span>
        <h1 className="text-3xl font-bold text-charcoal">OS Experiment Library (12 Templates)</h1>
        <p className="text-sm text-muted-ink max-w-3xl">
          Launch reproducible Operating Systems lab experiments with one click. Each template creates
          your own isolated backend simulation while keeping the original template immutable.
        </p>
      </header>

      {error && (
        <div className="rounded-card border border-status-critical/35 bg-status-critical-soft p-3 text-xs text-status-critical">
          {error}
        </div>
      )}

      {loading ? (
        <div className="qx-card p-10 text-center text-sm text-muted-ink">Loading 12 OS experiment templates...</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <div key={tpl.id} className="qx-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-teal bg-teal-soft border border-teal-border rounded px-2 py-0.5">
                    Exp {tpl.code}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                      tpl.difficulty === "Advanced"
                        ? "bg-status-critical-soft text-status-critical border-status-critical/30"
                        : tpl.difficulty === "Intermediate"
                        ? "bg-amberwarm-soft text-amberwarm-burnt border-amberwarm/30"
                        : "bg-status-success-soft text-status-success border-status-success/30"
                    }`}
                  >
                    {tpl.difficulty}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-bold text-charcoal">{tpl.name}</h2>
                  <p className="text-xs font-medium text-teal">{tpl.os_concept}</p>
                </div>

                <p className="text-xs text-muted-ink leading-relaxed">{tpl.learning_objective}</p>

                <div className="rounded-lg bg-surface border border-warm-border p-2.5 text-[11px] font-mono text-charcoal">
                  Policy: {tpl.config.policy} · {tpl.config.workload_size} pkts · {tpl.config.bandwidth_mbps} Mbps · {tpl.config.workers}+1W · Seed {tpl.config.seed}
                </div>

                <p className="text-[11px] text-subtle-ink italic">{tpl.expected_observation}</p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-warm-divider">
                <button
                  type="button"
                  disabled={launchingId === tpl.id}
                  onClick={() => void handleStart(tpl)}
                  className="qx-btn-primary flex-1 py-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  {launchingId === tpl.id ? "Starting..." : "Start Experiment"}
                </button>
                <button
                  type="button"
                  onClick={() => setInstructionsTpl(tpl)}
                  className="qx-btn-secondary py-1.5 px-3 text-xs"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Instructions
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Instructions Modal */}
      {instructionsTpl && (
        <div className="fixed inset-0 z-50 bg-charcoal/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="qx-card max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-mono font-bold text-teal">
                  Experiment {instructionsTpl.code} · {instructionsTpl.os_concept}
                </span>
                <h3 className="text-lg font-bold text-charcoal">{instructionsTpl.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInstructionsTpl(null)}
                className="rounded-lg p-1 text-muted-ink hover:bg-surface"
                aria-label="Close instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-muted-ink leading-relaxed">
              <p><strong className="text-charcoal">Learning Objective:</strong> {instructionsTpl.learning_objective}</p>
              <p><strong className="text-charcoal">Lab Steps:</strong> {instructionsTpl.instructions}</p>
              <p><strong className="text-charcoal">Educational Hypothesis:</strong> {instructionsTpl.expected_observation}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInstructionsTpl(null)} className="qx-btn-secondary text-xs">
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = instructionsTpl;
                  setInstructionsTpl(null);
                  void handleStart(t);
                }}
                className="qx-btn-primary text-xs"
              >
                <Play className="h-3.5 w-3.5" /> Start Experiment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
