import { Avatar, AvatarFallback, AvatarImage } from "@yanpb/ui";
import { initials } from "@/lib/format";

/** Avatar + display name (+ optional secondary line) used across tenant tables. */
export function MemberIdentity({
  name,
  avatarUrl,
  secondary,
}: {
  name: string;
  avatarUrl?: string | null;
  secondary?: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar>
        {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
        <AvatarFallback>{initials(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        {secondary ? <p className="truncate text-xs text-muted-foreground">{secondary}</p> : null}
      </div>
    </div>
  );
}
