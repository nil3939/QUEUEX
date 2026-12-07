"use client";

import { useEffect, useState } from "react";
import { getOrCreateAnonymousSession } from "@/lib/api/session";
import { SimulatorWorkspace } from "@/components/simulator/SimulatorWorkspace";
import type { SimulationSnapshot } from "@/types/queuex";

export default function SimulatorPage() {
  const [token, setToken] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const sess = await getOrCreateAnonymousSession();
        if (!active) return;
        setToken(sess.token);
        setSnapshot(sess.snapshot ?? null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not connect to the QueueX FastAPI simulation backend."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {loading && (
        <div className="qx-card p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-charcoal">Initializing isolated QueueX simulation session...</p>
          <p className="text-xs text-muted-ink">Connecting to FastAPI OS simulation engine (no account required)</p>
        </div>
      )}

      {error && (
        <div className="qx-card p-8 space-y-3 border-status-critical/35">
          <h1 className="text-lg font-bold text-status-critical">Simulation Backend Unreachable</h1>
          <p className="text-sm text-muted-ink">{error}</p>
          <p className="text-xs text-subtle-ink">
            Start the FastAPI backend locally with{" "}
            <code className="font-mono text-charcoal">
              uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
            </code>{" "}
            and refresh this page.
          </p>
        </div>
      )}

      {!loading && !error && token && snapshot && (
        <SimulatorWorkspace
          initialSnapshot={snapshot}
          token={token}
          role="guest"
          isGuestDemo
        />
      )}
    </div>
  );
}
