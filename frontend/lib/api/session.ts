"use client";

import { queuexApi } from "@/lib/api/queuex";
import type { SimulationSnapshot } from "@/types/queuex";

const TOKEN_KEY = "queuex_anon_token_v31";
const SIM_ID_KEY = "queuex_anon_sim_id_v31";

export interface AnonymousSimSession {
  token: string;
  simulationId: string;
  snapshot?: SimulationSnapshot;
}

/**
 * Obtain or reuse an isolated server-issued anonymous visitor session for this browser tab/session.
 * Never trusts a client-invented owner ID; always issued and signed by FastAPI.
 */
export async function getOrCreateAnonymousSession(forceNew = false): Promise<AnonymousSimSession> {
  if (!forceNew && typeof window !== "undefined") {
    const savedToken = window.sessionStorage.getItem(TOKEN_KEY);
    const savedSimId = window.sessionStorage.getItem(SIM_ID_KEY);
    if (savedToken && savedSimId) {
      try {
        const res = await queuexApi.getSimulation(savedToken, savedSimId);
        return {
          token: savedToken,
          simulationId: res.simulation_id,
          snapshot: res.snapshot,
        };
      } catch {
        // Backend restarted or token expired — create fresh session cleanly
        window.sessionStorage.removeItem(TOKEN_KEY);
        window.sessionStorage.removeItem(SIM_ID_KEY);
      }
    }
  }

  const demo = await queuexApi.createGuestDemoSession();
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(TOKEN_KEY, demo.token);
    window.sessionStorage.setItem(SIM_ID_KEY, demo.simulation_id);
  }
  return {
    token: demo.token,
    simulationId: demo.simulation_id,
    snapshot: demo.snapshot,
  };
}
