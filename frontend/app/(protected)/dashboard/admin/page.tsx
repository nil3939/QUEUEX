import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { AdminConsoleClient } from "@/components/admin/AdminConsoleClient";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  if (account.role !== "admin") {
    return (
      <div className="qx-card p-8 max-w-lg mx-auto space-y-3 border-status-critical/40">
        <h1 className="text-xl font-bold text-status-critical">403 — Admin Access Required</h1>
        <p className="text-sm text-muted-ink">
          Only verified Admin accounts may view platform oversight, manage roles, or inspect global audit logs.
        </p>
        <Link href="/dashboard" className="qx-btn-primary">
          Return to My Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="qx-card p-6">
        <h1 className="text-2xl font-bold text-charcoal">Admin Oversight Console</h1>
        <p className="text-sm text-muted-ink">
          Live platform metrics, account role governance, audit logs, and FastAPI/Supabase health.
        </p>
      </div>
      <AdminConsoleClient token={account.accessToken} initialSection="overview" />
    </div>
  );
}
