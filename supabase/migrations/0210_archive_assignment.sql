-- 0210_archive_assignment.sql
-- 阶段：Phase 3 追加（forward-only） — 任务归档 RPC
-- 依赖：0200（training.assignments）/ 0204（app_private.can_manage_assignment）
--
-- 编号说明（Lead 修正）：archive_assignment 引用 training.assignments（0200 才建），
-- 因此必须使用阶段末尾编号 0210（排在 0209 之后、0300 之前），不能用 0017。
--
-- 背景（应用端实测阻塞）：缺少任务归档入口；本迁移新增 training.archive_assignment(uuid)：
--   * SECURITY DEFINER + set search_path = ''；
--   * 校验 app_private.can_manage_assignment(p_assignment_id)；
--   * 仅 status in ('draft','closed') 可归档（published 必须先 close_assignment）；
--   * 置 status='archived' 并写 training.audit_logs；幂等（已 archived 直接返回）；
--   * revoke from public, anon + grant execute to authenticated。

create or replace function training.archive_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment training.assignments%rowtype;
begin
  if not app_private.can_manage_assignment(p_assignment_id) then
    raise exception '没有权限归档该任务' using errcode = '42501';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = p_assignment_id
  for update;

  if not found then
    raise exception '任务不存在' using errcode = '22023';
  end if;
  if v_assignment.status = 'archived' then
    return; -- 幂等
  end if;
  if v_assignment.status = 'published' then
    raise exception '已发布任务需先关闭（close_assignment）才能归档' using errcode = '22023';
  end if;
  if v_assignment.status not in ('draft', 'closed') then
    raise exception '任务当前状态不允许归档' using errcode = '22023';
  end if;

  update training.assignments
  set status = 'archived'
  where id = p_assignment_id;

  perform app_private.write_audit(
    v_assignment.org_id,
    'assignment.archived',
    'assignments',
    p_assignment_id,
    jsonb_build_object('status', v_assignment.status),
    jsonb_build_object('status', 'archived')
  );
end
$$;

revoke all on function training.archive_assignment(uuid) from public, anon;
grant execute on function training.archive_assignment(uuid) to authenticated, service_role;

comment on function training.archive_assignment(uuid) is '归档任务：仅 draft/closed 可归档（published 需先 close），写审计；幂等';
