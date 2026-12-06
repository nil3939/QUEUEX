"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, RefreshCw, ShieldOff, XCircle } from "lucide-react";
import { queuexApi } from "@/lib/api/queuex";

export function OperatorLabManager({ token }: { token: string }) {
  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [expiresHours, setExpiresHours] = useState(24);
  const [latestCode, setLatestCode] = useState<{ sessionId: string; code: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await queuexApi.listLabSessions(token);
      setSessions(res.items);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not load lab sessions.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await queuexApi.createLabSession(token, {
        title,
        description,
        expires_hours: expiresHours,
        allow_guest_observers: false,
      });
      setLatestCode({ sessionId: String(res.session.id), code: res.join_code });
      setTitle("");
      setDescription("");
      await loadSessions();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to create session.");
    }
  }

  async function handleRotate(id: string) {
    const res = await queuexApi.rotateLabCode(token, id);
    setLatestCode({ sessionId: id, code: res.join_code });
    await loadSessions();
  }

  async function handleRevoke(id: string) {
    await queuexApi.revokeLabCode(token, id);
    setMsg("Join code revoked.");
    await loadSessions();
  }

  async function handleEnd(id: string) {
    await queuexApi.endLabSession(token, id);
    setMsg("Shared lab session ended.");
    await loadSessions();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="qx-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-charcoal">Create Shared Lab Session</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            required
            minLength={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Session title (e.g. CSE 3632 Lab Section B)"
            className="qx-input text-xs sm:col-span-2"
          />
          <input
            type="number"
            min={1}
            max={168}
            value={expiresHours}
            onChange={(e) => setExpiresHours(Number(e.target.value))}
            className="qx-input text-xs"
            title="Expiry in hours"
          />
        </div>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description / lab instructions"
          className="qx-input w-full text-xs"
        />
        <button type="submit" className="qx-btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Create Session &amp; Generate Join Code
        </button>
      </form>

      {latestCode && (
        <div className="rounded-card border border-teal-border bg-teal-soft/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-teal">One-Time Join Code (only hash is stored)</div>
            <div className="text-xl font-mono font-bold text-charcoal tracking-wider">{latestCode.code}</div>
          </div>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(latestCode.code)}
            className="qx-btn-secondary py-1.5 px-3 text-xs"
          >
            <Copy className="h-3.5 w-3.5" /> Copy Code
          </button>
        </div>
      )}

      {msg && <p className="text-xs font-medium text-teal">{msg}</p>}

      <div className="qx-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-charcoal">Managed Lab Sessions ({sessions.length})</h2>
        {loading ? (
          <p className="text-xs text-muted-ink">Loading sessions...</p>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-subtle-ink py-6 text-center">
            No shared lab sessions yet. Create one above to invite students.
          </p>
        ) : (
          <div className="divide-y divide-warm-divider">
            {sessions.map((s) => {
              const sid = String(s.id);
              return (
                <div key={sid} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-charcoal text-sm">{String(s.title)}</div>
                    <div className="text-muted-ink">
                      Status: <strong className="uppercase">{String(s.status)}</strong> · Participants:{" "}
                      <strong>{String(s.participant_count)}</strong> · Code{" "}
                      {s.code_revoked ? "Revoked" : "Active"}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => void handleRotate(sid)} className="qx-btn-secondary py-1 px-2.5 text-xs">
                      <RefreshCw className="h-3 w-3" /> Rotate Code
                    </button>
                    <button type="button" onClick={() => void handleRevoke(sid)} className="qx-btn-secondary py-1 px-2.5 text-xs">
                      <ShieldOff className="h-3 w-3" /> Revoke Code
                    </button>
                    {s.status === "active" && (
                      <button type="button" onClick={() => void handleEnd(sid)} className="qx-btn-danger py-1 px-2.5 text-xs">
                        <XCircle className="h-3 w-3" /> End Session
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
