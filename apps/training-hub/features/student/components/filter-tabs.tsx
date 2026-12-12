import Link from "next/link";
import { cn } from "@yanpb/ui";

export type FilterTab = {
  value: string;
  label: string;
  href: string;
  active: boolean;
};

/** 服务端渲染的筛选标签（用链接保留 searchParams，无需客户端状态）。 */
export function FilterTabs({ tabs, ariaLabel = "筛选" }: { tabs: FilterTab[]; ariaLabel?: string }) {
  return (
    <nav aria-label={ariaLabel} className="flex flex-wrap items-center gap-1.5">
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "rounded-md border px-3 py-1.5 text-xs transition-colors",
            tab.active
              ? "border-primary bg-primary/10 font-medium text-primary"
              : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
