-- 0006_public_invites.sql
-- 阶段：Phase 1 — public.invites
-- 依赖：0005
--
-- 安全要点：
--   * 明文邀请码绝不落库：只存 SHA-256（code_hash）与前 4 位提示（code_hint）；
--   * 兑换只经 public.redeem_invite()，RPC 内校验过期 / 次数 / 撤销 / 范围；
--   * 唯一 code_hash 防止撞码。

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  scope text not null check (scope in ('org', 'class')),
  class_id uuid references public.classes (id) on delete cascade,
  role text not null,
  code_hash text not null unique
    check (char_length(code_hash) = 64),
  code_hint text not null check (char_length(code_hint) between 1 and 8),
  created_by uuid not null references public.profiles (id) on delete restrict,
  expires_at timestamptz not null,
  max_uses integer not null default 1 check (max_uses between 1 and 500),
  used_count integer not null default 0 check (used_count >= 0),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invites_scope_class_check check (scope <> 'class' or class_id is not null),
  constraint invites_used_within_max check (used_count <= max_uses)
);

comment on table public.invites is '邀请码（仅哈希存储）；scope=class 时 class_id 必填';

create index if not exists invites_org_created_idx on public.invites (org_id, created_at desc);
create index if not exists invites_expires_idx on public.invites (expires_at);
create index if not exists invites_class_idx on public.invites (class_id) where class_id is not null;
