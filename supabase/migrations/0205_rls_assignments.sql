-- 0205_rls_assignments.sql
-- 阶段：Phase 3 — 任务/目标/接收人/快照 RLS 与授权
-- 依赖：0201 / 0204
--
-- 可见性：
--   * 学生：仅自己作为接收人的任务（assignment_recipients 命中）；
--   * 教练/助教/机构管理员：授权班级或本机构任务（can_manage / can_review）；
--   * 目标/接收人/来源：接收人可读自己任务的记录，管理者/审核者可读全部；
--   * 题目快照：任务未发布（draft）时仅管理者可编辑，发布后快照冻结。

alter table training.assignments enable row level security;
alter table training.assignment_targets enable row level security;
alter table training.assignment_recipients enable row level security;
alter table training.assignment_recipient_sources enable row level security;
alter table training.assignment_sections enable row level security;
alter table training.assignment_items enable row level security;

/* ------------------------------- assignments ----------------------------- */

create policy assignments_select on training.assignments
  for select to authenticated
  using (
    app_private.is_assignment_recipient(id)
    or app_private.can_manage_assignment(id)
    or app_private.can_review_assignment(id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy assignments_insert_manager on training.assignments
  for insert to authenticated
  with check (
    app_private.has_org_role(org_id, array['owner', 'admin', 'coach'])
    and created_by = (select auth.uid())
  );

create policy assignments_update_manager on training.assignments
  for update to authenticated
  using (app_private.can_manage_assignment(id) and status <> 'archived')
  with check (app_private.can_manage_assignment(id));

/* ---------------------------- assignment_targets ------------------------- */

create policy assignment_targets_select on training.assignment_targets
  for select to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_assignment_recipient(assignment_id)
    or app_private.is_platform_admin()
  );

/* -------------------------- assignment_recipients ------------------------ */

create policy assignment_recipients_select on training.assignment_recipients
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_platform_admin()
  );

/* ---------------------- assignment_recipient_sources --------------------- */

-- 跨表 EXISTS：内层 assignment_recipients 的 RLS 生效，学生只能看到自己的来源行
create policy assignment_recipient_sources_select on training.assignment_recipient_sources
  for select to authenticated
  using (
    exists (
      select 1
      from training.assignment_recipients ar
      where ar.id = assignment_recipient_sources.recipient_id
    )
  );

/* --------------------------- sections / items ---------------------------- */

create policy assignment_sections_select on training.assignment_sections
  for select to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_assignment_recipient(assignment_id)
    or app_private.is_platform_admin()
  );

create policy assignment_sections_insert_draft on training.assignment_sections
  for insert to authenticated
  with check (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

create policy assignment_sections_update_draft on training.assignment_sections
  for update to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  )
  with check (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

create policy assignment_sections_delete_draft on training.assignment_sections
  for delete to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

create policy assignment_items_select on training.assignment_items
  for select to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    or app_private.can_review_assignment(assignment_id)
    or app_private.is_assignment_recipient(assignment_id)
    or app_private.is_platform_admin()
  );

create policy assignment_items_insert_draft on training.assignment_items
  for insert to authenticated
  with check (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

create policy assignment_items_update_draft on training.assignment_items
  for update to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  )
  with check (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

create policy assignment_items_delete_draft on training.assignment_items
  for delete to authenticated
  using (
    app_private.can_manage_assignment(assignment_id)
    and app_private.is_draft_assignment(assignment_id)
  );

/* -------------------------------- grants --------------------------------- */

grant select, insert on training.assignments to authenticated;
grant update (
  title, description, assignment_type, source_training_set_id, source_version_id,
  start_at, due_at, allow_late, late_until_at
) on training.assignments to authenticated;

grant select on training.assignment_targets to authenticated;
grant select on training.assignment_recipients to authenticated;
grant select on training.assignment_recipient_sources to authenticated;

grant select, insert, update, delete on training.assignment_sections to authenticated;
grant select, insert, update, delete on training.assignment_items to authenticated;
