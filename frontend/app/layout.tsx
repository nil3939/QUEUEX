import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "QueueX — Adaptive Packet Scheduling & Starvation Prevention Simulator",
    template: "%s | QueueX",
  },
  description:
    "Interactive Operating Systems learning & simulation platform for FCFS, SJF, Round Robin, Priority, and ASPS packet scheduling, bounded buffers, Banker's deadlock detection, page replacement, and disk scheduling.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  openGraph: {
    title: "QueueX — Operating Systems Scheduling & Starvation Prevention Platform",
    description:
      "Explore deterministic OS scheduling, ASPS starvation prevention, emergency lanes, Banker's algorithm, and multi-user lab sessions.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ivory text-charcoal antialiased">
        {children}
      </body>
    </html>
  );
}
