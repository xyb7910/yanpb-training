-- 0301_rls_contests.sql
-- 阶段：Phase 4 — 比赛可见性判定 + RLS + 授权
-- 依赖：0300
--
-- 榜单可见性 scoreboard_visibility：
--   public       → 所有登录用户可读；
--   participants → 任务接收人 + 教练/管理员；
--   coaches      → 仅教练/管理员；
--   hidden       → 仅教练/管理员（冻结场景）。
-- 冻结：未确认成绩时，freeze_seconds 窗口内的事件对非教练不可见；
--       确认成绩后全量可见。

create or replace function app_private.can_view_contest(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.contest_configs c
    where c.assignment_id = p_assignment_id
      and (
        app_private.can_manage_assignment(c.assignment_id)
        or app_private.can_review_assignment(c.assignment_id)
        or c.scoreboard_visibility = 'public'
        or (
          c.scoreboard_visibility = 'participants'
          and app_private.is_assignment_recipient(c.assignment_id)
        )
      )
  )
$$;

create or replace function app_private.is_contest_event_visible(
  p_assignment_id uuid,
  p_created_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_visible boolean;
  v_confirmed timestamptz;
  v_freeze_seconds integer;
  v_due_at timestamptz;
begin
  if app_private.can_manage_assignment(p_assignment_id)
     or app_private.can_review_assignment(p_assignment_id) then
    return true;
  end if;
  if not app_private.can_view_contest(p_assignment_id) then
    return false;
  end if;

  select c.score_confirmed_at, c.freeze_seconds, a.due_at
  into v_confirmed, v_freeze_seconds, v_due_at
  from training.contest_configs c
  join training.assignments a on a.id = c.assignment_id
  where c.assignment_id = p_assignment_id;

  if v_confirmed is not null then
    return true;
  end if;
  if coalesce(v_freeze_seconds, 0) <= 0 then
    return true;
  end if;
  if p_created_at is null then
    return true;
  end if;

  v_visible := p_created_at <= coalesce(v_due_at, now()) - make_interval(secs => v_freeze_seconds);
  return v_visible;
end
$$;

revoke all on function app_private.can_view_contest(uuid) from public, anon;
revoke all on function app_private.is_contest_event_visible(uuid, timestamptz) from public, anon;
grant execute on function app_private.can_view_contest(uuid) to authenticated, service_role;
grant execute on function app_private.is_contest_event_visible(uuid, timestamptz) to authenticated, service_role;

/* -------------------------------- RLS ------------------------------------ */

alter table training.contest_configs enable row level security;
alter table training.contest_score_events enable row level security;

create policy contest_configs_select on training.contest_configs
  for select to authenticated
  using (
    app_private.can_view_contest(assignment_id)
    or app_private.can_manage_assignment(assignment_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy contest_configs_insert_manager on training.contest_configs
  for insert to authenticated
  with check (
    app_private.can_manage_assignment(assignment_id)
    and score_confirmed_at is null
  );

create policy contest_configs_update_manager on training.contest_configs
  for update to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    and score_confirmed_at is null
  )
  with check (
    app_private.can_manage_assignment(assignment_id)
    and score_confirmed_at is null
  );

create policy contest_score_events_select on training.contest_score_events
  for select to authenticated
  using (
    app_private.is_contest_event_visible(assignment_id, created_at)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

/* ------------------------------- grants ---------------------------------- */

grant select, insert on training.contest_configs to authenticated;
grant update (
  duration_seconds, scoring_mode, penalty_seconds, scoreboard_visibility, freeze_seconds, rules_md
) on training.contest_configs to authenticated;

grant select on training.contest_score_events to authenticated;
