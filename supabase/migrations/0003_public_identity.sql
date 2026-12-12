-- 0003_public_identity.sql
-- 阶段：Phase 1 — public.profiles / public.platform_roles
-- 依赖：0002
--
-- 安全要点：
--   * profiles 与 auth.users 1:1（on delete cascade）；
--   * platform_roles 只能由受控 SQL / service_role 写入，无任何客户端写策略；
--   * 注册触发器在此创建（profiles 已存在）。

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 40),
  real_name text check (real_name is null or char_length(real_name) <= 40),
  avatar_url text,
  bio text check (bio is null or char_length(bio) <= 300),
  locale text not null default 'zh-CN',
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is '全平台唯一业务用户档案，与 auth.users 1:1，不含任何角色字段';

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function app_private.set_updated_at();

create trigger on_auth_user_created
after insert on auth.users
for each row execute function app_private.handle_new_user();

create table if not exists public.platform_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('platform_admin', 'support')),
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 200),
  unique (user_id, role)
);

comment on table public.platform_roles is '平台级岗位（platform_admin/support），只允许受控 SQL 或一次性 bootstrap 写入';

create index if not exists platform_roles_role_idx on public.platform_roles (role);
create index if not exists platform_roles_user_idx on public.platform_roles (user_id);
