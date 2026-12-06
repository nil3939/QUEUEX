import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Use",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <h1 className="text-3xl font-bold text-charcoal">Terms of Use</h1>
      <div className="qx-card p-6 space-y-4 text-sm text-muted-ink leading-relaxed">
        <p>
          QueueX is provided solely for academic Operating Systems education, experimentation, and
          laboratory demonstrations. It must not be represented or deployed as a production network
          router, intrusion detection system, or real hardware resource controller.
        </p>
        <p>
          Users agree not to abuse rate limits, attempt unauthorized access to other accounts&apos;
          simulations, or bypass role boundaries. Platform administrators may suspend accounts that
          violate lab usage policies; all administrative actions are logged in the audit trail.
        </p>
      </div>
    </div>
  );
}
