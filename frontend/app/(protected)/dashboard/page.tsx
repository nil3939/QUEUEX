import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardRedirectPage() {
  const account = await getVerifiedServerAccount();
  if (!account) {
    redirect("/login");
  }
  if (account.role === "admin") {
    redirect("/dashboard/admin");
  }
  if (account.role === "operator") {
    redirect("/dashboard/operator");
  }
  redirect("/dashboard/user");
}
