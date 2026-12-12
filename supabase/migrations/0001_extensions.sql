-- 0001_extensions.sql
-- 阶段：Phase 1 — 扩展、schema、角色与 Auth 桩兜底
-- 依赖：无
--
-- 说明：
--   * gen_random_uuid() 为 PostgreSQL 13+ 内置，不依赖 pgcrypto；
--   * pgcrypto / pg_trgm / citext 为可选扩展，用 DO + exception 包裹，
--     以便在缺少扩展的环境（PGlite WASM）也能重放成功；
--   * 本文件不修改 auth.* 结构：仅当 auth schema 完全不存在（裸 PostgreSQL 15+）时
--     创建最小 Auth 桩，避免覆盖 Supabase 官方 auth.uid() 实现；
--   * anon/authenticated/service_role 角色在 Supabase 中已存在；裸库中按需创建。

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'auth') then
    create schema auth;
  end if;
end
$$;

-- Auth 桩：仅在裸 PostgreSQL 上生效（Supabase 上 auth.users 已存在，整块跳过）
do $$
begin
  if to_regclass('auth.users') is null then
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
  end if;
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    execute $sql$
      create function auth.uid() returns uuid
      language sql
      stable
      as $body$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $body$
    $sql$;
  end if;
end
$$;

-- 角色兜底（Supabase 已存在 → no-op）
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

-- 可选扩展：缺失时跳过（不阻断迁移）
do $$
begin
  begin
    create extension if not exists pgcrypto;
  exception
    when others then
      raise notice '0001: pgcrypto 不可用，已跳过（gen_random_uuid 为内置函数）';
  end;

  begin
    create extension if not exists pg_trgm;
  exception
    when others then
      raise notice '0001: pg_trgm 不可用，已跳过（成员搜索索引降级）';
  end;

  begin
    create extension if not exists citext;
  exception
    when others then
      raise notice '0001: citext 不可用，已跳过（邀请码哈希使用 text）';
  end;
end
$$;

-- 内部 schema：权限判定函数、内部 RPC、限流、审计保留等，不对外暴露
create schema if not exists app_private;
revoke all on schema app_private from public;
