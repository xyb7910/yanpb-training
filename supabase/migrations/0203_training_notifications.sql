-- 0203_training_notifications.sql
-- 阶段：Phase 3 — 站内通知
-- 依赖：0200
--
-- 安全要点：
--   * 仅本人可读；标记已读走 mark_notification_read RPC；
--   * 写入只经 SECURITY DEFINER（RPC / 触发器），客户端无 INSERT 权限。

create table if not exists training.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  org_id uuid references public.organizations (id) on delete set null,
  type text not null check (char_length(btrim(type)) between 1 and 40),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text check (body is null or char_length(body) <= 1000),
  link_url text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table training.notifications is '站内通知；仅本人可读，写入只经 RPC/触发器';

create index if not exists notifications_user_read_created_idx
  on training.notifications (user_id, read_at, created_at desc);
create index if not exists notifications_org_idx
  on training.notifications (org_id) where org_id is not null;

/* 内部通知写入助手（SECURITY DEFINER，只授予内部调用，不暴露给 authenticated） */
create or replace function app_private.enqueue_notification(
  p_user_id uuid,
  p_org_id uuid,
  p_type text,
  p_title text,
  p_body text default null,
  p_link_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into training.notifications (user_id, org_id, type, title, body, link_url)
  values (p_user_id, p_org_id, p_type, left(p_title, 120), p_body, p_link_url)
  returning id into v_id;
  return v_id;
end
$$;

revoke all on function app_private.enqueue_notification(uuid, uuid, text, text, text, text)
  from public, anon, authenticated;
