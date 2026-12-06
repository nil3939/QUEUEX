import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BookOpen, History, Play } from "lucide-react";
import { createSupabaseServerClient, getVerifiedServerAccount } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function UserDashboardPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  const supabase = await createSupabaseServerClient();
  let simulations: Array<{ id: string; title: string; status: string; mode: string; created_at: string }> = [];
  let resultsCount = 0;

  if (supabase) {
    const [{ data: sims }, { count }] = await Promise.all([
      supabase
        .from("simulations")
        .select("id, title, status, mode, created_at")
        .eq("owner_id", account.id)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("simulation_results")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", account.id),
    ]);
    simulations = sims ?? [];
    resultsCount = count ?? 0;
  }

  return (
    <div className="space-y-6">
      <div className="qx-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-charcoal">Welcome, {account.fullName}</h1>
          <p className="text-sm text-muted-ink">
            Personal QueueX workspace · All records below are scoped strictly to your account via RLS.
          </p>
        </div>
        <Link href="/app" className="qx-btn-primary">
          <Play className="h-4 w-4" />
          New Simulation
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="qx-card p-5 space-y-1">
          <span className="text-xs font-medium text-muted-ink">Personal Simulations</span>
          <div className="text-2xl font-bold text-charcoal tabular-nums">{simulations.length}</div>
        </div>
        <div className="qx-card p-5 space-y-1">
          <span className="text-xs font-medium text-muted-ink">Saved Comparison Results</span>
          <div className="text-2xl font-bold text-teal tabular-nums">{resultsCount}</div>
        </div>
        <div className="qx-card p-5 space-y-1">
          <span className="text-xs font-medium text-muted-ink">Verified Access Level</span>
          <div className="text-2xl font-bold uppercase text-amberwarm-burnt">{account.role}</div>
        </div>
      </div>

      <section className="qx-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-charcoal">Recent Personal Simulations</h2>
          <Link href="/history" className="text-xs font-semibold text-teal hover:underline inline-flex items-center gap-1">
            <History className="h-3.5 w-3.5" /> View Full History
          </Link>
        </div>
        {simulations.length === 0 ? (
          <div className="rounded-lg border border-warm-border bg-surface/50 p-6 text-center space-y-2">
            <p className="text-sm font-medium text-charcoal">No saved simulations yet</p>
            <p className="text-xs text-muted-ink">
              Launch the simulator to run FCFS, SJF, RR, Priority, or ASPS on your own isolated engine.
            </p>
            <Link href="/app" className="qx-btn-primary inline-flex mt-2">
              <Activity className="h-4 w-4" /> Open Simulator
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-warm-divider">
            {simulations.map((sim) => (
              <div key={sim.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-semibold text-charcoal">{sim.title}</div>
                  <div className="text-xs text-muted-ink">
                    Mode: {sim.mode} · Status: {sim.status} · {new Date(sim.created_at).toLocaleString()}
                  </div>
                </div>
                <Link href={`/simulator/${sim.id}`} className="qx-btn-secondary py-1 px-3 text-xs">
                  Open
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Link href="/algorithms" className="qx-card p-5 hover:border-teal transition flex items-start gap-3">
          <BookOpen className="h-5 w-5 text-teal shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-charcoal text-sm">Scheduling Algorithms Reference</h3>
            <p className="text-xs text-muted-ink">Review FCFS, SJF, RR, Priority, and the exact ASPS v2 equation.</p>
          </div>
        </Link>
        <Link href="/os-concepts" className="qx-card p-5 hover:border-teal transition flex items-start gap-3">
          <Activity className="h-5 w-5 text-amberwarm-burnt shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-charcoal text-sm">OS Lab Concepts</h3>
            <p className="text-xs text-muted-ink">Bounded buffers, Banker&apos;s safety, page replacement, and disk scheduling.</p>
          </div>
        </Link>
      </section>
    </div>
  );
}
