import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { OperatorLabManager } from "@/components/operator/OperatorLabManager";

export const dynamic = "force-dynamic";

export default async function OperatorDashboardPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  if (account.role !== "operator" && account.role !== "admin") {
    return (
      <div className="qx-card p-8 max-w-lg mx-auto space-y-3 border-status-critical/40">
        <h1 className="text-xl font-bold text-status-critical">403 — Access Denied</h1>
        <p className="text-sm text-muted-ink">
          Operator privileges are required to view the Lab Operations dashboard.
        </p>
        <Link href="/dashboard/user" className="qx-btn-primary">
          Return to User Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-charcoal">Operator Lab Dashboard</h1>
          <p className="text-sm text-muted-ink">
            Create and manage shared classroom lab sessions, join codes, and participant membership.
          </p>
        </div>
        <Link href="/app" className="qx-btn-primary">
          Open Personal Simulator
        </Link>
      </div>
      <OperatorLabManager token={account.accessToken} />
    </div>
  );
}
