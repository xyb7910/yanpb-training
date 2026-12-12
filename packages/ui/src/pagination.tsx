import Link from "next/link";
import { cn } from "./lib/cn";

export function Pagination({
  page,
  totalPages,
  hrefFor,
  className,
}: {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
  className?: string;
}) {
  if (totalPages <= 1) return null;

  const pages: number[] = [];
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  for (let i = start; i <= end; i += 1) pages.push(i);

  const linkClass =
    "inline-flex h-8 min-w-8 items-center justify-center rounded-md border border-border px-2 text-xs transition-colors hover:bg-muted";

  return (
    <nav aria-label="分页" className={cn("flex items-center justify-center gap-1.5", className)}>
      <Link
        href={hrefFor(Math.max(1, page - 1))}
        aria-disabled={page <= 1}
        className={cn(linkClass, page <= 1 && "pointer-events-none opacity-40")}
      >
        上一页
      </Link>
      {pages[0] !== undefined && pages[0] > 1 ? <span className="px-1 text-xs text-muted-foreground">…</span> : null}
      {pages.map((p) => (
        <Link
          key={p}
          href={hrefFor(p)}
          aria-current={p === page ? "page" : undefined}
          className={cn(linkClass, p === page && "border-primary bg-primary/10 text-primary")}
        >
          {p}
        </Link>
      ))}
      {pages[pages.length - 1] !== undefined && pages[pages.length - 1]! < totalPages ? (
        <span className="px-1 text-xs text-muted-foreground">…</span>
      ) : null}
      <Link
        href={hrefFor(Math.min(totalPages, page + 1))}
        aria-disabled={page >= totalPages}
        className={cn(linkClass, page >= totalPages && "pointer-events-none opacity-40")}
      >
        下一页
      </Link>
    </nav>
  );
}
