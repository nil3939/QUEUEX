"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Eye, FlaskConical, History, Layers, Trophy } from "lucide-react";
import { useState } from "react";
import { BrandMark } from "./BrandMark";
import type { PlatformRole } from "@/types/queuex";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [demoRole, setDemoRole] = useState<PlatformRole>(() => {
    if (pathname.startsWith("/dashboard/admin")) return "admin";
    if (pathname.startsWith("/dashboard/operator")) return "operator";
    return "user";
  });

  const navItems = [
    { href: "/app", label: "Simulator", icon: Activity },
    { href: "/experiments", label: "Experiments", icon: FlaskConical },
    { href: "/benchmarks", label: "Benchmarks", icon: Trophy },
    { href: "/history", label: "Session History", icon: History },
    { href: `/dashboard/${demoRole === "guest" ? "user" : demoRole}`, label: "Demo Role View", icon: Layers },
  ];

  function handleRoleChange(nextRole: PlatformRole) {
    setDemoRole(nextRole);
    if (pathname.startsWith("/dashboard")) {
      router.push(`/dashboard/${nextRole}`);
    }
  }

  return (
    <div className="min-h-screen bg-ivory flex flex-col">
      <header className="sticky top-0 z-40 border-b border-warm-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-4">
            <BrandMark href="/" compact />
          </div>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Simulator navigation">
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

          <div className="flex items-center gap-2">
            <label htmlFor="shell-demo-role" className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-ink">
              <Eye className="h-3.5 w-3.5 text-teal" />
              Demo Role:
            </label>
            <select
              id="shell-demo-role"
              value={demoRole}
              onChange={(e) => handleRoleChange(e.target.value as PlatformRole)}
              className="qx-input py-1 px-2 text-xs font-semibold"
              title="Role switching is an educational demonstration, not production account authentication."
            >
              <option value="user">User (Demo)</option>
              <option value="operator">Operator (Demo)</option>
              <option value="admin">Admin (Demo)</option>
            </select>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
