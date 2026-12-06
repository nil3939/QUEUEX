"use client";

import { useEffect, useState } from "react";
import { queuexApi } from "@/lib/api/queuex";
import { SimulatorWorkspace } from "./SimulatorWorkspace";
import type { PlatformRole, RunResultSummary, SimulationSnapshot } from "@/types/queuex";

export function AuthenticatedSimulatorLoader({
  token,
  role,
  simulationId,
}: {
  token: string;
  role: PlatformRole;
  simulationId?: string;
}) {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [results, setResults] = useState<RunResultSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        if (simulationId) {
          const res = await queuexApi.getSimulation(token, simulationId);
          if (!active) return;
          setSnapshot(res.snapshot);
          setResults(res.results);
        } else {
          const created = await queuexApi.createSimulation(token, "Personal Simulation");
          if (!active) return;
          setSnapshot(created.snapshot);
          setResults([]);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to initialize simulation.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, simulationId]);

  if (loading) {
    return (
      <div className="qx-card p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-charcoal">Preparing isolated simulation engine...</p>
        <p className="text-xs text-muted-ink">Authenticating with FastAPI backend</p>
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="qx-card p-8 space-y-2 border-status-critical/40">
        <h2 className="text-base font-bold text-status-critical">Unable to Load Simulation</h2>
        <p className="text-sm text-muted-ink">{error || "Unknown error"}</p>
      </div>
    );
  }

  return (
    <SimulatorWorkspace
      initialSnapshot={snapshot}
      initialResults={results}
      token={token}
      role={role}
    />
  );
}
