import { createServerClient as createSsrServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@yanpb/database-types";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/env";

export type SupabaseServerClient = SupabaseClient<Database>;

/**
 * Server-side Supabase client bound to the current request cookies.
 * All reads/writes go through this client so RLS is evaluated with the user's JWT.
 */
export async function createServerClient(): Promise<SupabaseServerClient> {
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabaseEnv();

  return createSsrServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component: cookie writes are ignored. Middleware
          // refreshes sessions, so this is safe.
        }
      },
    },
  });
}

/** Convenience helper for the `training` schema. */
export async function createTrainingClient() {
  const supabase = await createServerClient();
  return supabase.schema("training");
}
