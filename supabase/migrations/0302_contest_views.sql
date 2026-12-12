-- 0302_contest_views.sql
-- 阶段：Phase 4 — 榜单与班级完成率视图
-- 依赖：0300 / 0301
--
-- 规范：
--   * 视图一律 security_invoker = true（PG15+），底层表 RLS 对调用者生效，禁止 definer 视图绕过 RLS；
--   * 展示名通过 app_private.profile_display_name()（SECURITY DEFINER，仅暴露 display_name 一列）
--     获取，避免放宽 profiles 行级策略；
--   * 榜单字段与 database.types.ts 的 ContestScoreboardRow 对齐；
--   * 冻结/确认逻辑由 contest_score_events 的 RLS（is_contest_event_visible）保证，
--     视图天然只聚合可见事件。

create or replace function app_private.profile_display_name(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select pr.display_name from public.profiles pr where pr.id = p_user_id
$$;

revoke all on function app_private.profile_display_name(uuid) from public, anon;
grant execute on function app_private.profile_display_name(uuid) to authenticated, service_role;

create or replace view training.v_contest_scoreboard
with (security_invoker = true) as
select
  e.assignment_id,
  e.student_id,
  app_private.profile_display_name(e.student_id) as display_name,
  coalesce(sum(e.score_delta), 0)::numeric(10, 2) as total_score,
  coalesce(sum(e.penalty_delta), 0)::integer as total_penalty,
  count(*) filter (where e.event_type = 'score' and e.score_delta > 0)::integer as solved_count,
  max(e.created_at) as last_event_at
from training.contest_score_events e
group by e.assignment_id, e.student_id;

comment on view training.v_contest_scoreboard is '模拟赛榜单（事件聚合）；SECURITY INVOKER，受 contest_score_events RLS 过滤';

create or replace view training.v_class_assignment_completion
with (security_invoker = true) as
select
  c.id as class_id,
  c.name as class_name,
  a.id as assignment_id,
  count(distinct cm.user_id)::integer as student_count,
  count(distinct cm.user_id) filter (where ar.status = 'completed')::integer as completed_count,
  case
    when count(distinct cm.user_id) = 0 then 0::numeric(5, 4)
    else least(
      (
        count(distinct cm.user_id) filter (where ar.status = 'completed')
      )::numeric / count(distinct cm.user_id),
      1
    )::numeric(5, 4)
  end as completion_ratio
from public.classes c
join training.assignment_targets t
  on t.target_type = 'class' and t.class_id = c.id
join training.assignments a on a.id = t.assignment_id
left join public.class_members cm
  on cm.class_id = c.id and cm.role = 'student' and cm.status = 'active'
left join training.assignment_recipients ar
  on ar.assignment_id = a.id and ar.student_id = cm.user_id
group by c.id, c.name, a.id;

comment on view training.v_class_assignment_completion is '班级任务完成率（SECURITY INVOKER，受底层 RLS 过滤）';

grant select on training.v_contest_scoreboard to authenticated;
grant select on training.v_class_assignment_completion to authenticated;
