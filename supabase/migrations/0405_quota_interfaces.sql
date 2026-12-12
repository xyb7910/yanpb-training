-- 0405_quota_interfaces.sql
-- 阶段：Phase 5 — 机构额度接口预留 + 最终授权收口
-- 依赖：全部前序迁移
--
-- 说明：计费/额度策略未定（审计报告 G-08），本迁移只做接口占位：
--   * app_private.org_quotas：每机构一行额度上限（默认值可运营调整）；
--   * app_private.get_org_quota()：前端可读的额度视图（SECURITY DEFINER）；
--   * app_private.check_org_quota()：写入前校验占位（默认放行/按默认上限判断）。
-- 不影响现有功能。

create table if not exists app_private.org_quotas (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  member_limit integer not null default 200 check (member_limit > 0),
  class_limit integer not null default 50 check (class_limit > 0),
  monthly_assignment_limit integer not null default 200 check (monthly_assignment_limit > 0),
  storage_bytes_limit bigint not null default 5368709120 check (storage_bytes_limit > 0),
  updated_at timestamptz not null default now()
);

comment on table app_private.org_quotas is '机构额度占位表（定价策略未定，默认值可运营调整）';

alter table app_private.org_quotas enable row level security;
revoke all on table app_private.org_quotas from public, anon, authenticated;

create or replace function app_private.get_org_quota(p_org_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quota jsonb;
begin
  if not exists (select 1 from public.organizations o where o.id = p_org_id) then
    raise exception '机构不存在' using errcode = '22023';
  end if;

  insert into app_private.org_quotas (org_id) values (p_org_id)
  on conflict (org_id) do nothing;

  select jsonb_build_object(
    'org_id', q.org_id,
    'member_limit', q.member_limit,
    'class_limit', q.class_limit,
    'monthly_assignment_limit', q.monthly_assignment_limit,
    'storage_bytes_limit', q.storage_bytes_limit,
    'updated_at', q.updated_at
  )
  into v_quota
  from app_private.org_quotas q
  where q.org_id = p_org_id;

  return v_quota;
end
$$;

create or replace function app_private.check_org_quota(p_org_id uuid, p_kind text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_used bigint;
  v_storage_limit bigint;
begin
  insert into app_private.org_quotas (org_id) values (p_org_id)
  on conflict (org_id) do nothing;

  if p_kind = 'members' then
    select member_limit into v_limit from app_private.org_quotas where org_id = p_org_id;
    select count(*) into v_used
    from public.organization_members m
    where m.org_id = p_org_id and m.status <> 'removed';
    return v_used < v_limit;
  elsif p_kind = 'classes' then
    select class_limit into v_limit from app_private.org_quotas where org_id = p_org_id;
    select count(*) into v_used
    from public.classes c
    where c.org_id = p_org_id and c.status = 'active';
    return v_used < v_limit;
  elsif p_kind = 'assignments_monthly' then
    select monthly_assignment_limit into v_limit from app_private.org_quotas where org_id = p_org_id;
    select count(*) into v_used
    from training.assignments a
    where a.org_id = p_org_id and a.created_at >= date_trunc('month', now());
    return v_used < v_limit;
  elsif p_kind = 'storage' then
    select storage_bytes_limit into v_storage_limit from app_private.org_quotas where org_id = p_org_id;
    -- 占位：真实用量需由 storage 统计同步，首版按未超限处理
    return v_storage_limit > 0;
  else
    raise exception '未知额度类型 %', p_kind using errcode = '22023';
  end if;
end
$$;

revoke all on function app_private.get_org_quota(uuid) from public, anon;
revoke all on function app_private.check_org_quota(uuid, text) from public, anon;
grant execute on function app_private.get_org_quota(uuid) to authenticated, service_role;
grant execute on function app_private.check_org_quota(uuid, text) to authenticated, service_role;

/* -------------------------------------------------------------------------- */
/* 最终授权收口                                                                */
/* -------------------------------------------------------------------------- */

-- service_role：服务端受控路径，需要三 schema 的完整能力
grant all on all tables in schema public to service_role;
grant all on all tables in schema training to service_role;
grant all on all sequences in schema public to service_role;
grant all on all sequences in schema training to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema training to service_role;
grant execute on all functions in schema app_private to service_role;

-- authenticated：public/training 的 RPC 可执行；app_private 仅显式授予的判定函数
grant execute on all functions in schema public to authenticated;
grant execute on all functions in schema training to authenticated;

-- 兜底封禁：app_private 不向 public/anon 暴露，且 authenticated 不得执行未显式授予的内部函数
revoke all on all functions in schema app_private from public, anon;
grant usage on schema app_private to authenticated, service_role;

-- 未来新建对象默认权限（减少遗漏）
alter default privileges in schema public grant execute on functions to authenticated;
alter default privileges in schema training grant execute on functions to authenticated;
alter default privileges in schema app_private revoke execute on functions from public;
