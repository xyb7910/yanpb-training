import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** `/org/[orgSlug]` has no screen of its own; open the overview. */
export default async function OrgIndexPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/org/${orgSlug}/dashboard`);
}
