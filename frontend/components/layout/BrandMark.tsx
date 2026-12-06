import Link from "next/link";

export function BrandMark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group focus:outline-none">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal text-white font-bold text-sm tracking-tight shadow-sm group-hover:bg-teal-hover transition">
        QX
      </span>
      <span className="flex flex-col leading-tight">
        <span className="font-bold text-charcoal tracking-tight text-base">QueueX</span>
        {!compact && (
          <span className="text-[11px] text-muted-ink">
            Adaptive Packet Scheduling &amp; Starvation Prevention
          </span>
        )}
      </span>
    </Link>
  );
}
