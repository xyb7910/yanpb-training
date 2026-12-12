import type { Invite } from "@yanpb/database-types";
import { toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import type { QueryResult } from "@/features/orgs/queries";

export type InviteListItem = { invite: Invite; classLabel: string | null };

/** Invites of one organization, newest first (RLS limits coaches to their own). */
export async function listOrgInvites(orgId: string): Promise<QueryResult<InviteListItem[]>> {
  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("invites")
    .select("*")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return { ok: false, message: toUserMessage(error) };

  const invites = data ?? [];
  const classIds = Array.from(
    new Set(
      invites
        .map((invite) => invite.class_id)
        .filter((classId): classId is string => typeof classId === "string"),
    ),
  );

  const classLabels = new Map<string, string>();
  if (classIds.length > 0) {
    const { data: classes } = await supabase
      .from("classes")
      .select("id, name, code")
      .in("id", classIds);
    for (const classRow of classes ?? []) {
      classLabels.set(classRow.id, `${classRow.name}（${classRow.code}）`);
    }
  }

  return {
    ok: true,
    data: invites.map((invite) => ({
      invite,
      classLabel: invite.class_id ? (classLabels.get(invite.class_id) ?? null) : null,
    })),
  };
}
