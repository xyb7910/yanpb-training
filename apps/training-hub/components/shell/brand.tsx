import Link from "next/link";
import { cn } from "@yanpb/ui";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex shrink-0 items-center gap-2", className)}
      aria-label="Yanpb Training Hub 首页"
    >
      <svg
        className="max-[370px]:w-7"
        width="38"
        height="34"
        viewBox="0 0 42 36"
        fill="currentColor"
        aria-hidden
      >
        <path d="M1 31 17 3h8L9 31Z" className="text-primary" />
        <path d="M13 31 26 8l15 23H30L26 23l-5 8Z" />
      </svg>
      {!compact && (
        <span className="text-[15px] min-[371px]:text-[17px] font-extrabold tracking-[-.04em] sm:text-[19px]">
          Yanpb <span className="font-medium tracking-tight">Training Hub</span>
        </span>
      )}
    </Link>
  );
}
