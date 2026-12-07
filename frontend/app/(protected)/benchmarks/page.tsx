"use client";

import { useEffect, useState } from "react";
import { getOrCreateAnonymousSession } from "@/lib/api/session";
import { BenchmarkLeaderboardClient } from "@/components/benchmarks/BenchmarkLeaderboardClient";

export default function BenchmarksPage() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const sess = await getOrCreateAnonymousSession();
        if (active) setToken(sess.token);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Backend unavailable");
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return <div className="qx-card p-8 text-sm text-status-critical">{error}</div>;
  }
  if (!token) {
    return <div className="qx-card p-8 text-center text-sm text-muted-ink">Loading Benchmark Explorer...</div>;
  }
  return <BenchmarkLeaderboardClient token={token} />;
}
