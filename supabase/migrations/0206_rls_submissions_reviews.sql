-- 0206_rls_submissions_reviews.sql
-- 阶段：Phase 3 — 提交/审核/进度 RLS 与授权
-- 依赖：0202 / 0204
--
-- 关键安全设计：
--   * student_submissions / student_task_progress / coach_reviews 对客户端**只授予 SELECT**；
--     所有写入走 SECURITY DEFINER RPC（register_submission / review_submission）或触发器；
--   * 学生只能读自己的提交与他人的？——不：学生只能读自己的，不能读同班他人的；
--   * 审核记录只追加：无 UPDATE/DELETE 策略，且触发器拒绝；
--   * 因此 T-04「学生伪造 verified」在权限层就直接 42501，无需依赖策略过滤。

alter table training.student_submissions enable row level security;
alter table training.coach_reviews enable row level security;
alter table training.student_task_progress enable row level security;

create policy student_submissions_select on training.student_submissions
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or app_private.can_review_submission(id)
    or app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy coach_reviews_select on training.coach_reviews
  for select to authenticated
  using (
    exists (
      select 1
      from training.student_submissions s
      where s.id = coach_reviews.submission_id
    )
  );

create policy student_task_progress_select on training.student_task_progress
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

grant select on training.student_submissions to authenticated;
grant select on training.coach_reviews to authenticated;
grant select on training.student_task_progress to authenticated;
