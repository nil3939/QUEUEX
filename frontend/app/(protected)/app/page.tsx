import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { AuthenticatedSimulatorLoader } from "@/components/simulator/AuthenticatedSimulatorLoader";

export const dynamic = "force-dynamic";

export default async function SimulatorAppPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  return (
    <AuthenticatedSimulatorLoader
      token={account.accessToken}
      role={account.role}
    />
  );
}
