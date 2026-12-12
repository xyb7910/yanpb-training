-- 0303_rpc_contest_confirm.sql
-- 阶段：Phase 4 — 确认成绩 / 冻结榜单 RPC
-- 依赖：0300 / 0301
--
-- confirm_contest_score：聚合已由视图完成；本 RPC 置 score_confirmed_at + 追加 confirm 事件 + 审计；
--                       已确认则拒绝（不可重复确认）。
-- freeze_contest：冻结榜单 → scoreboard_visibility='hidden'，解冻 → 'participants'；
--                 追加 freeze 事件留痕 + 审计。

create or replace function training.confirm_contest_score(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_config training.contest_configs%rowtype;
  v_org_id uuid;
begin
  if not app_private.can_manage_assignment(p_assignment_id) then
    raise exception '没有权限确认该比赛成绩' using errcode = '42501';
  end if;

  select c.* into v_config
  from training.contest_configs c
  where c.assignment_id = p_assignment_id
  for update;

  if not found then
    raise exception '该任务不是模拟赛（缺少比赛配置）' using errcode = '22023';
  end if;
  if v_config.score_confirmed_at is not null then
    raise exception '成绩已确认，不能重复确认' using errcode = '22023';
  end if;

  select a.org_id into v_org_id
  from training.assignments a
  where a.id = p_assignment_id;

  update training.contest_configs
  set score_confirmed_at = now()
  where assignment_id = p_assignment_id;

  insert into training.contest_score_events (
    assignment_id, student_id, event_type, score_delta, penalty_delta, reason, created_by
  )
  select
    p_assignment_id,
    ar.student_id,
    'confirm',
    0,
    0,
    '成绩确认',
    v_uid
  from training.assignment_recipients ar
  where ar.assignment_id = p_assignment_id;

  perform app_private.write_audit(
    v_org_id,
    'contest.score_confirmed',
    'contest_configs',
    v_config.id,
    jsonb_build_object('score_confirmed_at', null),
    jsonb_build_object('confirmed_at', now())
  );
end
$$;

create or replace function training.freeze_contest(p_assignment_id uuid, p_frozen boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_assignment training.assignments%rowtype;
  v_config training.contest_configs%rowtype;
begin
  if not app_private.can_manage_assignment(p_assignment_id) then
    raise exception '没有权限冻结/解冻该比赛榜单' using errcode = '42501';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = p_assignment_id;
  if not found then
    raise exception '任务不存在' using errcode = '22023';
  end if;

  select c.* into v_config
  from training.contest_configs c
  where c.assignment_id = p_assignment_id
  for update;
  if not found then
    raise exception '该任务不是模拟赛（缺少比赛配置）' using errcode = '22023';
  end if;
  if v_config.score_confirmed_at is not null then
    raise exception '成绩已确认，不能冻结/解冻榜单' using errcode = '22023';
  end if;

  insert into training.contest_score_events (
    assignment_id, student_id, event_type, score_delta, penalty_delta, reason, created_by
  )
  select
    p_assignment_id,
    ar.student_id,
    'freeze',
    0,
    0,
    case when p_frozen then '榜单冻结' else '榜单解冻' end,
    v_uid
  from training.assignment_recipients ar
  where ar.assignment_id = p_assignment_id;

  update training.contest_configs
  set scoreboard_visibility = case when p_frozen then 'hidden' else 'participants' end
  where assignment_id = p_assignment_id;

  perform app_private.write_audit(
    v_assignment.org_id,
    case when p_frozen then 'contest.frozen' else 'contest.unfrozen' end,
    'contest_configs',
    v_config.id,
    jsonb_build_object('scoreboard_visibility', v_config.scoreboard_visibility),
    jsonb_build_object('scoreboard_visibility', case when p_frozen then 'hidden' else 'participants' end)
  );
end
$$;

revoke all on function training.confirm_contest_score(uuid) from public, anon;
revoke all on function training.freeze_contest(uuid, boolean) from public, anon;
grant execute on function training.confirm_contest_score(uuid) to authenticated, service_role;
grant execute on function training.freeze_contest(uuid, boolean) to authenticated, service_role;
