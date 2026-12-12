-- 0005_public_classes.sql
-- 阶段：Phase 1 — public.classes / public.class_members
-- 依赖：0004
--
-- 安全要点：
--   * classes 唯一 (org_id, code)；
--   * class_members 唯一 (class_id, user_id)；成员必须是同机构 active 成员（RPC 强制）；
--   * 班级角色不放大机构角色：instructor 必须同时具备机构角色 owner/admin/coach。

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  code text not null check (char_length(btrim(code)) between 1 and 20),
  description text check (description is null or char_length(description) <= 300),
  term text check (term is null or char_length(term) <= 40),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);

comment on table public.classes is '班级（机构内分组），唯一 (org_id, code)';

create trigger classes_set_updated_at
before update on public.classes
for each row execute function app_private.set_updated_at();

create index if not exists classes_org_status_idx on public.classes (org_id, status);

create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('instructor', 'assistant', 'student')),
  status text not null default 'active' check (status in ('active', 'invited', 'removed')),
  joined_at timestamptz not null default now(),
  unique (class_id, user_id)
);

comment on table public.class_members is '班级成员与班级角色；写入只经 SECURITY DEFINER RPC';

create index if not exists class_members_user_idx on public.class_members (user_id);
create index if not exists class_members_class_role_idx on public.class_members (class_id, role);
create index if not exists class_members_active_idx
  on public.class_members (class_id, user_id) where status = 'active';
