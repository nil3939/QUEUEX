import Link from "next/link";
import { Eye } from "lucide-react";

export function DemoRoleBanner({ role }: { role: "User" | "Operator" | "Admin" }) {
  return (
    <div className="rounded-card border border-amberwarm/40 bg-amberwarm-soft/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-charcoal">
      <div className="flex items-center gap-2">
        <Eye className="h-4 w-4 text-amberwarm-burnt shrink-0" />
        <span>
          <strong>Demo Role View — {role}:</strong> Role switching is an educational demonstration,
          not production account authentication.
        </span>
      </div>
      <div className="flex gap-1.5">
        <Link
          href="/dashboard/user"
          className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
            role === "User" ? "bg-teal text-white border-teal" : "bg-card border-warm-border"
          }`}
        >
          User
        </Link>
        <Link
          href="/dashboard/operator"
          className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
            role === "Operator" ? "bg-teal text-white border-teal" : "bg-card border-warm-border"
          }`}
        >
          Operator
        </Link>
        <Link
          href="/dashboard/admin"
          className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
            role === "Admin" ? "bg-teal text-white border-teal" : "bg-card border-warm-border"
          }`}
        >
          Admin
        </Link>
      </div>
    </div>
  );
}
