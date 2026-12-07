import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { BenchmarkLeaderboardClient } from "@/components/benchmarks/BenchmarkLeaderboardClient";

export const dynamic = "force-dynamic";

export default async function BenchmarksPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  return <BenchmarkLeaderboardClient token={account.accessToken} />;
}
