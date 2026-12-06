import { redirect } from "next/navigation";
import { getVerifiedServerAccount } from "@/lib/supabase/server";
import { AuthenticatedSimulatorLoader } from "@/components/simulator/AuthenticatedSimulatorLoader";

export const dynamic = "force-dynamic";

export default async function SpecificSimulationPage({
  params,
}: {
  params: Promise<{ simulationId: string }>;
}) {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");
  const { simulationId } = await params;

  return (
    <AuthenticatedSimulatorLoader
      token={account.accessToken}
      role={account.role}
      simulationId={simulationId}
    />
  );
}
