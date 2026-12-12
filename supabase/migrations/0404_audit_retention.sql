-- 0404_audit_retention.sql
-- 阶段：Phase 5 — 审计保留策略（只归档/统计，不物理删除审计）
-- 依赖：0007
--
-- 硬性规则：审计日志不可物理删除（migration-plan §7 / permission-matrix §6）。
-- 本迁移提供：
--   * app_private.audit_retention_runs：保留期执行记录；
--   * app_private.record_audit_retention(retain_days)：统计超过保留期的行数并记录，
--     不做 DELETE；真正的归档由外部作业把数据导出后人工/受控处理。

create table if not exists app_private.audit_retention_runs (
  id uuid primary key default gen_random_uuid(),
  run_by uuid,
  retain_before timestamptz not null,
  eligible_rows bigint not null default 0 check (eligible_rows >= 0),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);

comment on table app_private.audit_retention_runs is '审计保留期执记录（仅统计，不删除审计）';

alter table app_private.audit_retention_runs enable row level security;
revoke all on table app_private.audit_retention_runs from public, anon, authenticated;

create or replace function app_private.record_audit_retention(p_retain_days integer default 365)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz;
  v_count bigint;
begin
  if p_retain_days is null or p_retain_days < 30 then
    raise exception '审计保留期不能少于 30 天' using errcode = '22023';
  end if;

  v_cutoff := now() - make_interval(days => p_retain_days);

  select count(*) into v_count
  from training.audit_logs
  where created_at < v_cutoff;

  insert into app_private.audit_retention_runs (run_by, retain_before, eligible_rows, note)
  values (
    auth.uid(),
    v_cutoff,
    v_count,
    '仅统计可归档行数；审计日志按合规要求不做物理删除'
  );

  return v_count;
end
$$;

revoke all on function app_private.record_audit_retention(integer) from public, anon, authenticated;
grant execute on function app_private.record_audit_retention(integer) to service_role;
