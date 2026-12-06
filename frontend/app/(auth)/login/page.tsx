"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient, isSupabaseClientConfigured } from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configured = isSupabaseClientConfigured();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError(
        "Supabase Auth is not configured in frontend/.env.local yet. Use /demo for Guest Demo or configure Supabase."
      );
      return;
    }

    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        // Generic error message without revealing whether an email is registered
        setError("Invalid email or password, or email not yet verified.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Sign-in failed. Please try again.");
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

        <div className="qx-card p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-charcoal">Sign in to QueueX</h1>
            <p className="text-xs text-muted-ink">
              You will be routed automatically to your verified User, Operator, or Admin workspace.
            </p>
          </div>

          {!configured && (
            <div className="rounded-lg border border-amberwarm/40 bg-amberwarm-soft/50 p-3 text-xs text-charcoal">
              Supabase Auth is not configured yet. Configure <code>frontend/.env.local</code> or
              try the{" "}
              <Link href="/demo" className="font-semibold text-teal underline">
                Live Guest Demo
              </Link>
              .
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="li-email">
                Email Address
              </label>
              <input
                id="li-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="qx-input w-full"
                placeholder="you@university.edu"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="li-pw">
                  Password
                </label>
                <Link href="/forgot-password" className="text-xs text-teal hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="li-pw"
                  type={showPw ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="qx-input w-full pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-muted-ink hover:text-charcoal"
                  aria-label={showPw ? "Hide password" : "Show password"}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-status-critical/30 bg-status-critical-soft px-3 py-2 text-xs text-status-critical">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading} className="qx-btn-primary w-full py-2.5">
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <p className="text-center text-xs text-muted-ink">
            Need an account?{" "}
            <Link href="/sign-up" className="font-semibold text-teal hover:underline">
              Create Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
