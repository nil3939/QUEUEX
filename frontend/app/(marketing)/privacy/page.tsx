import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Notice",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <h1 className="text-3xl font-bold text-charcoal">Privacy Notice</h1>
      <div className="qx-card p-6 space-y-4 text-sm text-muted-ink leading-relaxed">
        <p>
          QueueX is an educational Operating Systems simulator. Account authentication is managed
          by Supabase Auth, and application records (profiles, simulations, run events, results,
          and shared lab memberships) are stored in Supabase PostgreSQL protected by Row Level
          Security (RLS).
        </p>
        <p>
          Your personal simulations and history are visible only to your account and authorized
          platform administrators for operational oversight. Guest demo sessions are temporary and
          isolated from registered user accounts.
        </p>
        <p>
          QueueX does not store plaintext passwords, does not capture real network traffic, and
          never exposes private email addresses in public pages.
        </p>
      </div>
    </div>
  );
}
