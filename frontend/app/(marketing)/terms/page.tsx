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
          laboratory demonstrations. It must not be represented as a production network router,
          real Wi-Fi speed measurement tool, intrusion detection system, or hardware resource controller.
        </p>
        <p>
          Demo Role views (User, Operator, Admin) and the Protection Access Matrix are educational
          simulations of OS access-control concepts and do not represent production authentication.
        </p>
      </div>
    </div>
  );
}
