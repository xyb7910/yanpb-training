"use server";

import { requireUser, getMyMemberships } from "./session";
import { rememberOrg } from "./preference";
import { isOrgManager } from "@yanpb/auth-helpers";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";

export async function signOutAction(): Promise<void> {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

const destinations = new Set([
  "/coach/analytics",
  "/coach/submissions",
  "/coach/assignments",
  "/coach/assignments/new",
  "/coach/contests",
  "/coach/contests/new",
  "/coach/dashboard",
  "/coach/problems",
  "/coach/training-sets",
]);

export async function switchWorkspace(orgId: string, destination: string) {
  const { user } = await requireUser();
  const selected = (await getMyMemberships()).find((m) => m.orgId === orgId);
  if (!selected) redirect("/workspace");
  await rememberOrg(user.id, selected.orgId);
  if (destinations.has(destination)) {
    if (isOrgManager(selected.role)) redirect(destination);
    if (selected.role === "assistant") {
      redirect(
        destination === "/coach/analytics" || destination === "/coach/contests"
          ? destination
          : "/coach/submissions",
      );
    }
  }
  redirect(`/org/${selected.slug}/dashboard`);
}
