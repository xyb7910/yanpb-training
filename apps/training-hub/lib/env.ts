/**
 * Environment access. Values are read lazily so that `next build` can succeed
 * without production credentials (pages that hit the database opt into dynamic
 * rendering and fail with a clear message at request time, never at build time).
 */

export type SupabaseEnv = {
  url: string;
  anonKey: string;
};

let cached: SupabaseEnv | null = null;

export function getSupabaseEnv(): SupabaseEnv {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "缺少 Supabase 环境变量：NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY。请复制 apps/training-hub/.env.example 为 .env.local 并填写。",
    );
  }

  cached = { url, anonKey };
  return cached;
}

export function hasSupabaseEnv(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function getServiceRoleKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error("缺少 SUPABASE_SERVICE_ROLE_KEY（仅服务端使用）。");
  }
  return key;
}

export function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}
