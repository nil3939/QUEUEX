"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Shield, User as UserIcon, Layers, Activity, History, Settings, Users } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { PlatformRole } from "@/types/queuex";

interface AppShellProps {
  role: PlatformRole;
  fullName: string;
  email?: string;
  children: React.ReactNode;
}

const ROLE_BADGE_STYLES: Record<PlatformRole, string> = {
  admin: "bg-status-critical-soft text-status-critical border-status-critical/30",
  operator: "bg-amberwarm-soft text-amberwarm-burnt border-amberwarm/30",
  user: "bg-teal-soft text-teal border-teal-border",
  guest: "bg-surface text-muted-ink border-warm-border",
};

export function AppShell({ role, fullName, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    {
      href: role === "admin" ? "/dashboard/admin" : role === "operator" ? "/dashboard/operator" : "/dashboard/user",
      label: "Dashboard",
      icon: Layers,
    },
    { href: "/app", label: "Simulator", icon: Activity },
    { href: "/experiments", label: "Experiments", icon: Layers },
    { href: "/benchmarks", label: "Benchmarks", icon: Activity },
    { href: "/history", label: "History", icon: History },
    ...(role === "operator" || role === "admin"
      ? [{ href: "/operator/sessions", label: "Lab Sessions", icon: Users }]
      : []),
    ...(role === "admin"
      ? [
          { href: "/admin/users", label: "Users", icon: Shield },
          { href: "/admin/audit-logs", label: "Audit Logs", icon: Shield },
          { href: "/admin/system-health", label: "System Health", icon: Activity },
        ]
      : []),
    { href: "/profile", label: "Profile", icon: UserIcon },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-ivory flex flex-col">
      <header className="sticky top-0 z-40 border-b border-warm-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-4">
            <BrandMark href="/dashboard" compact />
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${ROLE_BADGE_STYLES[role]}`}
              title="Verified server-side role"
            >
              {role}
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium transition ${
                    active
                      ? "bg-teal-soft text-teal"
                      : "text-muted-ink hover:text-charcoal hover:bg-surface"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline text-xs font-medium text-muted-ink">{fullName}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="qx-btn-secondary py-1.5 px-3 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
