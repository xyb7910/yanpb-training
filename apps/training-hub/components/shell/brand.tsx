import Link from "next/link";
import { cn } from "@yanpb/ui";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      className={cn("group inline-flex items-center gap-2.5", className)}
      aria-label="Yanpb Training Hub 首页"
    >
      <span className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-sm">
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" aria-hidden="true">
          <path
            d="M5 17.5 12 5l7 12.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M8.4 15.4h7.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-bold sm:text-base tracking-tight">Yanpb Training Hub</span>
          <span className="mt-1 hidden sm:block text-[10px] tracking-wide text-muted-foreground">
            Competitive Programming
          </span>
        </span>
      ) : null}
    </Link>
  );
}
