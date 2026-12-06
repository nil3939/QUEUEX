"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase Auth is not configured in frontend/.env.local.");
      return;
    }
    setLoading(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setSent(true);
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
          <h1 className="text-xl font-bold text-charcoal">Reset your password</h1>
          {sent ? (
            <div className="space-y-3 text-sm text-muted-ink">
              <p>
                If an account exists for <strong className="text-charcoal">{email}</strong>, a
                password recovery link has been sent.
              </p>
              <Link href="/login" className="qx-btn-primary w-full">
                Back to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <p className="text-xs text-muted-ink">
                Enter your account email and we will send a Supabase recovery link.
              </p>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="qx-input w-full"
                placeholder="you@university.edu"
              />
              {error && (
                <div className="rounded-lg border border-status-critical/30 bg-status-critical-soft px-3 py-2 text-xs text-status-critical">
                  {error}
                </div>
              )}
              <button type="submit" disabled={loading} className="qx-btn-primary w-full">
                {loading ? "Sending..." : "Send Recovery Link"}
              </button>
              <p className="text-center text-xs text-muted-ink">
                <Link href="/login" className="text-teal hover:underline">
                  Return to Login
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
