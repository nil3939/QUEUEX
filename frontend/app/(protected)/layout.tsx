import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getVerifiedServerAccount, isSupabaseServerConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseServerConfigured()) {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center px-4 py-12">
        <div className="qx-card max-w-lg p-8 space-y-4">
          <h1 className="text-xl font-bold text-charcoal">Supabase Configuration Required</h1>
          <p className="text-sm text-muted-ink leading-relaxed">
            Protected dashboards require real Supabase Auth and PostgreSQL credentials. QueueX does
            not fabricate fake login sessions or sample account data.
          </p>
          <p className="text-xs text-muted-ink bg-surface border border-warm-border rounded-lg p-3 font-mono">
            Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in
            frontend/.env.local, apply supabase/migrations/*.sql, and restart Next.js.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link href="/demo" className="qx-btn-primary">
              Try Live Guest Demo
            </Link>
            <Link href="/" className="qx-btn-secondary">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const account = await getVerifiedServerAccount();
  if (!account) {
    redirect("/login");
  }

  if (account.accountStatus === "suspended") {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center px-4 py-12">
        <div className="qx-card max-w-md p-8 space-y-3 border-status-critical/40">
          <h1 className="text-xl font-bold text-status-critical">Account Suspended</h1>
          <p className="text-sm text-muted-ink">
            Your QueueX account has been suspended by an administrator. Protected simulator and
            dashboard actions are disabled.
          </p>
          <Link href="/" className="qx-btn-secondary">
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <AppShell role={account.role} fullName={account.fullName} email={account.email}>
      {children}
    </AppShell>
  );
}
