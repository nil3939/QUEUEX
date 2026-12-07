"use client";

import { use, useEffect, useState } from "react";
import { getOrCreateAnonymousSession } from "@/lib/api/session";
import { queuexApi } from "@/lib/api/queuex";
import { SimulatorWorkspace } from "@/components/simulator/SimulatorWorkspace";
import type { RunResultSummary, SimulationSnapshot } from "@/types/queuex";

export default function SpecificSimulationPage({
  params,
}: {
  params: Promise<{ simulationId: string }>;
}) {
  const { simulationId } = use(params);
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
        const res = await queuexApi.getSimulation(sess.token, simulationId);
        if (!active) return;
        setToken(sess.token);
        setSnapshot(res.snapshot);
        setResults(res.results);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load simulation.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [simulationId]);

  if (loading) {
    return <div className="qx-card p-10 text-center text-sm text-muted-ink">Loading simulation...</div>;
  }
  if (error || !token || !snapshot) {
    return (
      <div className="qx-card p-8 space-y-2 border-status-critical/40">
        <h1 className="text-lg font-bold text-status-critical">Unable to Load Simulation</h1>
        <p className="text-sm text-muted-ink">{error || "Not found in this browser session."}</p>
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
