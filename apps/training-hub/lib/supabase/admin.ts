import { createClient } from "@supabase/supabase-js";
import type { Database } from "@yanpb/database-types";
import { getServiceRoleKey, getSupabaseEnv } from "@/lib/env";

/**
 * Service-role client. Use ONLY in server code for operations that legitimately
 * need to bypass RLS (platform admin audit views, storage housekeeping, migrations
 * helpers). Every call site must document why elevated access is required and must
 * perform an explicit authorization check before using it.
 */
export function createAdminClient() {
  const { url } = getSupabaseEnv();
  return createClient<Database>(url, getServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
