import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { AdminConsoleClient } from "@/components/admin/AdminConsoleClient";

export const dynamic = "force-dynamic";

export default async function AdminSystemHealthPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");
  if (account.role !== "admin") {
    return (
      <div className="qx-card p-8 max-w-lg mx-auto space-y-3 border-status-critical/40">
        <h1 className="text-xl font-bold text-status-critical">403 — Access Denied</h1>
        <Link href="/dashboard" className="qx-btn-primary">Return to Dashboard</Link>
      </div>
    );
  }
  return <AdminConsoleClient token={account.accessToken} initialSection="health" />;
}
