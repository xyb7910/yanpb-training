import Link from "next/link";
import { Button, Input } from "@yanpb/ui";
import { ORG_ROLE_LABELS, ORG_ROLES, type OrgRoleName } from "@yanpb/shared-types";

/**
 * Server-rendered GET filter (no client JS): search + role filter, paging is
 * preserved via the URL and re-queried on the server.
 */
export function MembersFilter({
  basePath,
  q,
  role,
}: {
  basePath: string;
  q?: string;
  role?: OrgRoleName;
}) {
  const hasFilters = Boolean(q) || Boolean(role);

  return (
    <form method="get" action={basePath} className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <label htmlFor="member-search" className="text-xs font-medium text-muted-foreground">
          搜索成员
        </label>
        <Input
          id="member-search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="按昵称搜索"
          className="h-9 w-52"
          maxLength={120}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="member-role" className="text-xs font-medium text-muted-foreground">
          角色
        </label>
        <select
          id="member-role"
          name="role"
          defaultValue={role ?? ""}
          className="flex h-9 w-36 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <option value="">全部角色</option>
          {ORG_ROLES.map((option) => (
            <option key={option} value={option}>
              {ORG_ROLE_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="secondary" size="sm">
        筛选
      </Button>
      {hasFilters ? (
        <Button asChild variant="ghost" size="sm">
          <Link href={basePath}>重置</Link>
        </Button>
      ) : null}
    </form>
  );
}
