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
          QueueX opens directly without requiring registration, email addresses, or passwords.
          Each visitor receives an isolated anonymous server-issued session identifier for the active
          browser session so runs do not collide with other visitors.
        </p>
        <p>
          Benchmark entries saved during your session remain private to your session by default.
          Only entries you explicitly choose to publish are shared in anonymized form.
        </p>
        <p>
          QueueX is an educational Operating Systems simulator: it does not capture real network
          packets, inspect personal files, or control physical Wi-Fi or disk hardware.
        </p>
      </div>
    </div>
  );
}
