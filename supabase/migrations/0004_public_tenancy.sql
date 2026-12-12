-- 0004_public_tenancy.sql
-- 阶段：Phase 1 — public.organizations / public.organization_members
-- 依赖：0003
--
-- 安全要点：
--   * organizations 是租户边界；slug 格式 CHECK；
--   * organization_members 唯一 (org_id, user_id)；角色变更只走 RPC 并写审计；
--   * 机构状态 suspended 的写限制由 RPC 判定（策略内不做同表子查询，避免 RLS 递归）。

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  logo_url text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.organizations is '机构（租户边界），slug 用于 /org/{slug}';

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function app_private.set_updated_at();

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'coach', 'assistant', 'student')),
  status text not null default 'active' check (status in ('active', 'invited', 'removed')),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (org_id, user_id)
);

comment on table public.organization_members is '机构成员与机构角色；写入只经 SECURITY DEFINER RPC';

create index if not exists organization_members_user_idx on public.organization_members (user_id);
create index if not exists organization_members_org_role_idx on public.organization_members (org_id, role);
create index if not exists organization_members_active_idx
  on public.organization_members (org_id, user_id) where status = 'active';
