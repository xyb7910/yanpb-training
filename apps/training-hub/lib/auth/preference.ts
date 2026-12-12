import { cookies } from "next/headers";

const key = "yanpb-workspace";
export async function preferredOrg(userId: string) {
  const value = (await cookies()).get(key)?.value;
  return value?.startsWith(userId + ":") ? value.slice(userId.length + 1) : undefined;
}

// Only a sorting preference. All permissions still come from active memberships and RLS.
export async function rememberOrg(userId: string, orgId: string) {
  (await cookies()).set(key, userId + ":" + orgId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
