"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase Auth is not configured.");
      return;
    }
    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) {
        setError("Recovery link expired or invalid. Request a new password reset link.");
        return;
      }
      setDone(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-ivory flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <div className="qx-card p-6 sm:p-8 space-y-4">
          <h1 className="text-xl font-bold text-charcoal">Set a new password</h1>
          {done ? (
            <div className="space-y-3 text-sm text-muted-ink">
              <p>Your password has been updated successfully.</p>
              <Link href="/dashboard" className="qx-btn-primary w-full">
                Go to Dashboard
              </Link>
            </div>
          ) : (
            <form onSubmit={handleUpdate} className="space-y-3.5">
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="qx-input w-full"
                placeholder="New password (min 8 characters)"
              />
              <input
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="qx-input w-full"
                placeholder="Confirm new password"
              />
              {error && (
                <div className="rounded-lg border border-status-critical/30 bg-status-critical-soft px-3 py-2 text-xs text-status-critical">
                  {error}
                </div>
              )}
              <button type="submit" disabled={loading} className="qx-btn-primary w-full">
                {loading ? "Updating..." : "Update Password"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
