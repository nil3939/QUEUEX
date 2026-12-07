"use client";

import { useEffect, useState } from "react";
import { getOrCreateAnonymousSession } from "@/lib/api/session";
import { queuexApi } from "@/lib/api/queuex";
import { SimulatorWorkspace } from "@/components/simulator/SimulatorWorkspace";
import type { RunResultSummary, SimulationSnapshot } from "@/types/queuex";

export default function SimulatorAppPage() {
  const [token, setToken] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [results, setResults] = useState<RunResultSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const sess = await getOrCreateAnonymousSession();
        if (!active) return;
        setToken(sess.token);
        if (sess.snapshot) {
          setSnapshot(sess.snapshot);
        } else {
          const res = await queuexApi.getSimulation(sess.token, sess.simulationId);
          if (!active) return;
          setSnapshot(res.snapshot);
          setResults(res.results);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not initialize QueueX simulator.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="qx-card p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-charcoal">Preparing isolated QueueX simulation session...</p>
        <p className="text-xs text-muted-ink">No account required — saved in this browser session</p>
      </div>
    );
  }

  if (error || !token || !snapshot) {
    return (
      <div className="qx-card p-8 space-y-2 border-status-critical/40">
        <h1 className="text-lg font-bold text-status-critical">Simulation Backend Unreachable</h1>
        <p className="text-sm text-muted-ink">{error || "Backend offline"}</p>
      </div>
    );
  }

  return (
    <SimulatorWorkspace
      initialSnapshot={snapshot}
      initialResults={results}
      token={token}
      role="guest"
    />
  );
}
