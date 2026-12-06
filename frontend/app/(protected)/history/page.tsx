import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getVerifiedServerAccount } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const account = await getVerifiedServerAccount();
  if (!account) redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: results } = supabase
    ? await supabase
        .from("simulation_results")
        .select("id, simulation_id, policy, completed, avg_wait, deadline_miss, dropped, combined_score, repetitions, created_at")
        .eq("owner_id", account.id)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [] };

  const rows = results ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-charcoal">Personal Simulation History</h1>
          <p className="text-sm text-muted-ink">
            Only completed results belonging to your account are shown here.
          </p>
        </div>
        <Link href="/app" className="qx-btn-primary">
          New Simulation
        </Link>
      </div>

      <div className="qx-card p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-warm-border text-left text-muted-ink">
              <th className="py-2 pr-3">Policy</th>
              <th className="py-2 pr-3">Completed</th>
              <th className="py-2 pr-3">Avg Wait</th>
              <th className="py-2 pr-3">Deadline Miss</th>
              <th className="py-2 pr-3">Dropped</th>
              <th className="py-2 pr-3">Combined Score</th>
              <th className="py-2 pr-3">Reps</th>
              <th className="py-2">Recorded</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-subtle-ink">
                  No completed comparison results yet. Complete a Seeded Replay run and click Add Result.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-warm-divider tabular-nums">
                  <td className="py-2 pr-3 font-bold text-charcoal">{r.policy}</td>
                  <td className="py-2 pr-3">{r.completed}</td>
                  <td className="py-2 pr-3">{Number(r.avg_wait).toFixed(1)}</td>
                  <td className="py-2 pr-3">{r.deadline_miss}</td>
                  <td className="py-2 pr-3">{r.dropped}</td>
                  <td className="py-2 pr-3 font-mono font-semibold text-teal">{Number(r.combined_score).toFixed(2)}</td>
                  <td className="py-2 pr-3">{r.repetitions}</td>
                  <td className="py-2 text-muted-ink">{new Date(r.created_at).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
