-- 0104_rls_problem_bank.sql
-- 阶段：Phase 2 — 题库 RLS 与授权
-- 依赖：0100 / 0103
--
-- 可见性：
--   * oj_platforms / tags / problem_tags：登录用户可读；匿名仅可读 oj_platforms 与题库检索字段；
--   * problems：全平台共享题库，登录用户可读；匿名可读检索字段（列级授权隐藏 created_by）；
--   * 写入：机构 owner/admin/coach 或平台管理员（can_write_problem_bank）；
--   * 删除：仅平台管理员（优先归档）。
--   * 策略内不做同表子查询，auth.uid() 写为 (select auth.uid())。

alter table training.oj_platforms enable row level security;
alter table training.problems enable row level security;
alter table training.tags enable row level security;
alter table training.problem_tags enable row level security;

/* ----------------------------- oj_platforms ------------------------------ */

create policy oj_platforms_select_all on training.oj_platforms
  for select to anon, authenticated
  using (true);

create policy oj_platforms_insert_admin on training.oj_platforms
  for insert to authenticated
  with check (app_private.is_platform_admin());

create policy oj_platforms_update_admin on training.oj_platforms
  for update to authenticated
  using (app_private.is_platform_admin())
  with check (app_private.is_platform_admin());

create policy oj_platforms_delete_admin on training.oj_platforms
  for delete to authenticated
  using (app_private.is_platform_admin());

/* -------------------------------- problems ------------------------------- */

create policy problems_select_all on training.problems
  for select to anon, authenticated
  using (true);

create policy problems_insert_coach on training.problems
  for insert to authenticated
  with check (
    app_private.can_write_problem_bank()
    and created_by = (select auth.uid())
  );

create policy problems_update_coach on training.problems
  for update to authenticated
  using (app_private.can_write_problem_bank())
  with check (app_private.can_write_problem_bank());

create policy problems_delete_admin on training.problems
  for delete to authenticated
  using (app_private.is_platform_admin());

/* ---------------------------------- tags --------------------------------- */

create policy tags_select_all on training.tags
  for select to anon, authenticated
  using (true);

create policy tags_insert_coach on training.tags
  for insert to authenticated
  with check (app_private.can_write_problem_bank());

create policy tags_update_coach on training.tags
  for update to authenticated
  using (app_private.can_write_problem_bank())
  with check (app_private.can_write_problem_bank());

create policy tags_delete_admin on training.tags
  for delete to authenticated
  using (app_private.is_platform_admin());

/* ------------------------------- problem_tags ---------------------------- */

create policy problem_tags_select_all on training.problem_tags
  for select to anon, authenticated
  using (true);

create policy problem_tags_insert_coach on training.problem_tags
  for insert to authenticated
  with check (app_private.can_write_problem_bank());

create policy problem_tags_delete_coach on training.problem_tags
  for delete to authenticated
  using (app_private.can_write_problem_bank() or app_private.is_platform_admin());

/* -------------------------------- grants --------------------------------- */

grant select on training.oj_platforms to anon, authenticated;
grant insert, update, delete on training.oj_platforms to authenticated;

grant select on training.problems to authenticated;
-- 匿名只暴露题库检索字段（不含 created_by 等内部字段）
grant select (
  id, platform_id, external_id, title, url,
  difficulty_original, difficulty_internal, competition_tags, summary, created_at
) on training.problems to anon;
grant insert, update, delete on training.problems to authenticated;

grant select on training.tags to anon, authenticated;
grant insert, update, delete on training.tags to authenticated;

grant select on training.problem_tags to anon, authenticated;
grant insert, delete on training.problem_tags to authenticated;
