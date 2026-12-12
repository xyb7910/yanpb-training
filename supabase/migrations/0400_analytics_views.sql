-- 0400_analytics_views.sql
-- 阶段：Phase 5 — 统计视图（仅机构内可见，不跨租户聚合）
-- 依赖：0201 / 0202 / 0205 / 0206
--
-- 规范：所有视图 security_invoker = true，底层表 RLS 对调用者生效；
--       不做跨租户聚合，不暴露他人隐私字段。

create or replace view training.v_org_assignment_overview
with (security_invoker = true) as
select
  a.org_id,
  a.id as assignment_id,
  a.title,
  a.assignment_type,
  a.status,
  a.due_at,
  count(distinct ar.student_id)::integer as recipient_count,
  count(distinct ar.student_id) filter (where ar.status = 'completed')::integer as completed_count,
  case
    when count(distinct ar.student_id) = 0 then 0::numeric(5, 4)
    else least(
      (
        count(distinct ar.student_id) filter (where ar.status = 'completed')
      )::numeric / count(distinct ar.student_id),
      1
    )::numeric(5, 4)
  end as completion_ratio,
  count(s.id)::integer as submission_count
from training.assignments a
left join training.assignment_recipients ar on ar.assignment_id = a.id
left join training.student_submissions s on s.assignment_id = a.id
group by a.org_id, a.id, a.title, a.assignment_type, a.status, a.due_at;

comment on view training.v_org_assignment_overview is '机构任务总览（完成率/提交量）；SECURITY INVOKER';

create or replace view training.v_student_training_overview
with (security_invoker = true) as
select
  ar.student_id,
  a.id as assignment_id,
  a.org_id,
  a.title,
  a.due_at,
  ar.status as recipient_status,
  coalesce(p.items_total, 0) as items_total,
  coalesce(p.items_accepted, 0) as items_accepted,
  coalesce(p.items_pending_review, 0) as items_pending_review,
  coalesce(p.completion_ratio, 0)::numeric(5, 4) as completion_ratio,
  p.last_submission_at
from training.assignment_recipients ar
join training.assignments a on a.id = ar.assignment_id
left join training.student_task_progress p
  on p.assignment_id = ar.assignment_id and p.student_id = ar.student_id;

comment on view training.v_student_training_overview is '学生任务进度总览（本人/教练可见）；SECURITY INVOKER';

grant select on training.v_org_assignment_overview to authenticated;
grant select on training.v_student_training_overview to authenticated;
