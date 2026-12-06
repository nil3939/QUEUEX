"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient, isSupabaseClientConfigured } from "@/lib/supabase/browser";

export default function SignUpPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const configured = isSupabaseClientConfigured();

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!accepted) {
      setError("Please acknowledge the QueueX educational usage terms.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError(
        "Supabase environment variables are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local."
      );
      return;
    }

    setLoading(true);
    try {
      const origin = window.location.origin;
      const { error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${origin}/auth/callback`,
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Unexpected error during registration. Please try again.");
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
          {submitted ? (
            <div className="space-y-4 text-center py-4">
              <CheckCircle2 className="h-10 w-10 text-status-success mx-auto" />
              <h1 className="text-xl font-bold text-charcoal">Check your email</h1>
              <p className="text-sm text-muted-ink leading-relaxed">
                We sent a verification link to <strong className="text-charcoal">{email}</strong>.
                Verify your address to activate your QueueX account (standard User role).
              </p>
              <Link href="/login" className="qx-btn-primary w-full">
                Continue to Login
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-charcoal">Create your QueueX account</h1>
                <p className="text-xs text-muted-ink">
                  New registrations receive a personal User workspace. Operator &amp; Admin roles are
                  assigned server-side by an administrator.
                </p>
              </div>

              {!configured && (
                <div className="rounded-lg border border-amberwarm/40 bg-amberwarm-soft/50 p-3 text-xs text-charcoal">
                  Supabase Auth is not configured in <code>.env.local</code> yet. You can still try
                  the{" "}
                  <Link href="/demo" className="font-semibold text-teal underline">
                    Guest Demo
                  </Link>{" "}
                  right now.
                </div>
              )}

              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="su-name">
                    Full Name
                  </label>
                  <input
                    id="su-name"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="qx-input w-full"
                    placeholder="e.g. Raihan Ahmed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="su-email">
                    Email Address
                  </label>
                  <input
                    id="su-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="qx-input w-full"
                    placeholder="student@university.edu"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="su-pw">
                    Password (min 8 chars)
                  </label>
                  <div className="relative">
                    <input
                      id="su-pw"
                      type={showPw ? "text" : "password"}
                      required
                      minLength={8}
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

                <div className="space-y-1">
                  <label className="text-xs font-semibold uppercase text-muted-ink" htmlFor="su-cpw">
                    Confirm Password
                  </label>
                  <input
                    id="su-cpw"
                    type={showPw ? "text" : "password"}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className="qx-input w-full"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-muted-ink pt-1">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-warm-border accent-teal"
                  />
                  <span>
                    I understand QueueX is an educational OS simulator and agree to the{" "}
                    <Link href="/terms" className="text-teal underline">
                      Terms of Use
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="text-teal underline">
                      Privacy Notice
                    </Link>
                    .
                  </span>
                </label>

                {error && (
                  <div className="rounded-lg border border-status-critical/30 bg-status-critical-soft px-3 py-2 text-xs text-status-critical">
                    {error}
                  </div>
                )}

                <button type="submit" disabled={loading} className="qx-btn-primary w-full py-2.5">
                  {loading ? "Creating account..." : "Create Account"}
                </button>
              </form>

              <p className="text-center text-xs text-muted-ink">
                Already have an account?{" "}
                <Link href="/login" className="font-semibold text-teal hover:underline">
                  Sign In
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
