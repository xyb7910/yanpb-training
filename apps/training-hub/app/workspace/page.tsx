import { redirect } from "next/navigation";
import { requireUser, resolveHomePath } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export default async function WorkspacePage() {
  await requireUser();
  redirect(await resolveHomePath());
}
