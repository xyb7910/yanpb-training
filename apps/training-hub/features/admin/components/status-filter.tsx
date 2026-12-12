import Link from "next/link";
import { cn } from "@yanpb/ui";

export type StatusFilterOption = { value: string; label: string };

/**
 * Server-rendered status filter pills. Using links keeps the list page a pure
 * server component while still preserving the other query params.
 */
export function StatusFilter({
  options,
  current,
  hrefFor,
}: {
  options: StatusFilterOption[];
  current: string;
  hrefFor: (value: string) => string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="list" aria-label="状态筛选">
      {options.map((option) => {
        const active = option.value === current;
        return (
          <Link
            key={option.value}
            href={hrefFor(option.value)}
            role="listitem"
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs transition-colors",
              active
                ? "border-primary bg-primary/10 font-medium text-primary"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}
