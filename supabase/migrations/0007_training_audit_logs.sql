-- 0007_training_audit_logs.sql
-- 阶段：Phase 1 — training schema 与只追加审计日志
-- 依赖：0004
--
-- 安全要点：
--   * training schema 承载全部业务表，PostgREST 暴露（config.toml [api].schemas）；
--   * audit_logs 只追加：无 UPDATE/DELETE 权限 + 触发器二次拦截（防 SECURITY DEFINER 误用）；
--   * 同一函数 app_private.reject_mutation() 复用于 coach_reviews / contest_score_events。

create schema if not exists training;

create or replace function app_private.reject_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception '只追加对象 %.% 不允许 % 操作', tg_table_schema, tg_table_name, tg_op
    using errcode = '42501';
end
$$;

revoke all on function app_private.reject_mutation() from public, anon, authenticated;

create table if not exists training.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  object_type text check (object_type is null or char_length(object_type) <= 60),
  object_id uuid,
  before_summary jsonb,
  after_summary jsonb,
  ip_hash text,
  ua_hash text,
  created_at timestamptz not null default now()
);

comment on table training.audit_logs is '安全审计日志（只追加）；写入只经 SECURITY DEFINER 函数';

create index if not exists audit_logs_org_created_idx on training.audit_logs (org_id, created_at desc);
create index if not exists audit_logs_actor_created_idx on training.audit_logs (actor_id, created_at desc);
create index if not exists audit_logs_action_created_idx on training.audit_logs (action, created_at desc);

create trigger audit_logs_append_only
before update or delete on training.audit_logs
for each row execute function app_private.reject_mutation();
