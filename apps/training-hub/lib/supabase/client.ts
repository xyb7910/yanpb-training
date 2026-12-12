import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@yanpb/database-types";
import { getSupabaseEnv } from "@/lib/env";

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** Browser-side Supabase client (singleton). Only use in client components for auth UI / storage / realtime. */
export function createClient() {
  if (client) return client;
  const { url, anonKey } = getSupabaseEnv();
  client = createBrowserClient<Database>(url, anonKey);
  return client;
}
