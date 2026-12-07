"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { BrandMark } from "./BrandMark";

const NAV_LINKS = [
  { href: "/about", label: "About" },
  { href: "/features", label: "Features" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/algorithms", label: "Algorithms" },
  { href: "/os-concepts", label: "OS Concepts" },
  { href: "/experiments", label: "Experiments" },
  { href: "/documentation", label: "Docs" },
  { href: "/demo", label: "Demo" },
];

export function PublicHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-warm-border bg-card/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <BrandMark compact />

        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-teal-soft text-teal"
                    : "text-muted-ink hover:text-charcoal hover:bg-surface"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:flex items-center gap-2.5">
          <Link href="/login" className="qx-btn-secondary py-1.5 px-3.5 text-sm">
            Login
          </Link>
          <Link href="/sign-up" className="qx-btn-primary py-1.5 px-3.5 text-sm">
            Get Started
          </Link>
        </div>

        <button
          type="button"
          className="lg:hidden inline-flex items-center justify-center rounded-lg border border-warm-border p-2 text-charcoal hover:bg-surface"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="lg:hidden border-t border-warm-border bg-card px-4 py-3 space-y-1">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-charcoal hover:bg-surface"
            >
              {item.label}
            </Link>
          ))}
          <div className="flex gap-2 pt-3 border-t border-warm-divider">
            <Link href="/login" onClick={() => setOpen(false)} className="qx-btn-secondary flex-1">
              Login
            </Link>
            <Link href="/sign-up" onClick={() => setOpen(false)} className="qx-btn-primary flex-1">
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
