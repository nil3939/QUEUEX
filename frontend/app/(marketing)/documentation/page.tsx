import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Documentation",
};

const SECTIONS = [
  {
    title: "1. Quick Start",
    body: "Visit /demo for an instant guest session or create an account at /sign-up to save personal simulation history, run Auto Run (5 policies × 50 repetitions), export CSV audit logs, and join Operator-managed shared lab sessions.",
  },
  {
    title: "2. Seeded Replay vs Live Simulation",
    body: "Seeded Replay generates a deterministic source workload once from (seed, users, workload_size) and deep-copies it for every run so all five policies compete fairly. Only completed Seeded Replay runs can be added to the comparison table. Live Simulation generates packets continuously on the fly and is labeled Current Run Only.",
  },
  {
    title: "3. Bandwidth & Derived Buffer Slots",
    body: "Slot capacity is always derived automatically by the backend: total = bandwidth ÷ 5, reserved = max(1, round(0.20 × total)), normal = total − reserved. 100 Mbps → 20 (4 EMG, 16 normal), 50 Mbps → 10 (2 EMG, 8 normal), 25 Mbps → 5 (1 EMG, 4 normal), 10 Mbps → 2 (1 EMG, 1 normal).",
  },
  {
    title: "4. Emergency Detection & Manual Override",
    body: "Automatic emergency detection requires BOTH: type in {hospital, fire, police, emergency_search} AND (deadline − now <= 5). The lane stays active for 60 ticks and auto-revokes. Admin-only manual testing uses token EMG-2026; wrong tokens return HTTP 403 and log a DENY event.",
  },
  {
    title: "5. Roles & Access Levels",
    body: "Public sign-up always assigns the User role. Operators manage shared lab sessions and join codes. Admins oversee accounts, promote/demote Operators (with mandatory audit logs and last-Admin protection), and inspect system health.",
  },
  {
    title: "6. Troubleshooting (API Offline / WS Disconnected / 403)",
    body: "If the connection badge shows Disconnected or Reconnecting, verify the FastAPI backend is running on NEXT_PUBLIC_QUEUEX_API_URL and CORS_ORIGINS includes your frontend origin. On reconnect, QueueX automatically sends last_seq to replay missed events without duplicates. A 403 response indicates your verified role does not permit that action.",
  },
];

export default function DocumentationPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <header className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-teal">Documentation</span>
        <h1 className="text-3xl font-bold text-charcoal">QueueX User &amp; Technical Guide</h1>
        <p className="text-muted-ink">
          Reference notes for running simulations, reading metrics, and managing lab sessions.
        </p>
      </header>

      <div className="space-y-4">
        {SECTIONS.map((s) => (
          <section key={s.title} className="qx-card p-6 space-y-2">
            <h2 className="text-base font-bold text-charcoal">{s.title}</h2>
            <p className="text-sm text-muted-ink leading-relaxed">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
