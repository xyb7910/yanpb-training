-- 0204_perm_functions_assignments.sql
-- 阶段：Phase 3 — 任务/提交审核判定函数
-- 依赖：0200–0203
--
-- 判定链：policy → app_private 函数（SECURITY DEFINER 绕过 RLS）→ 表，
-- 避免策略内同表子查询导致的 RLS 递归。
-- 班级/授权两路来源均覆盖：机构角色 (owner/admin/coach) 或目标班级的 instructor/assistant。

create or replace function app_private.assignment_org_id(p_assignment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.org_id from training.assignments a where a.id = p_assignment_id
$$;

create or replace function app_private.is_assignment_recipient(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.assignment_recipients ar
    where ar.assignment_id = p_assignment_id
      and ar.student_id = (select auth.uid())
  )
$$;

create or replace function app_private.can_manage_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.assignments a
    where a.id = p_assignment_id
      and (
        app_private.has_org_role(a.org_id, array['owner', 'admin', 'coach'])
        or app_private.is_platform_admin()
      )
  )
$$;

create or replace function app_private.can_review_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.assignments a
    where a.id = p_assignment_id
      and (
        app_private.has_org_role(a.org_id, array['owner', 'admin', 'coach'])
        or app_private.is_platform_admin()
      )
  )
  or exists (
    select 1
    from training.assignment_targets t
    join training.assignments a on a.id = t.assignment_id
    join public.class_members cm
      on cm.class_id = t.class_id
     and cm.user_id = (select auth.uid())
     and cm.status = 'active'
     and cm.role in ('instructor', 'assistant')
    join public.organization_members m
      on m.org_id = a.org_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where t.assignment_id = p_assignment_id
      and t.target_type = 'class'
  )
$$;

create or replace function app_private.can_review_submission(p_submission_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.student_submissions s
    join training.assignments a on a.id = s.assignment_id
    where s.id = p_submission_id
      and (
        app_private.has_org_role(a.org_id, array['owner', 'admin', 'coach'])
        or app_private.is_platform_admin()
        or exists (
          select 1
          from training.assignment_recipients ar
          join public.class_members stu_cm
            on stu_cm.user_id = ar.student_id
           and stu_cm.status = 'active'
           and stu_cm.role = 'student'
          join public.classes c on c.id = stu_cm.class_id and c.org_id = a.org_id
          join public.class_members rev_cm
            on rev_cm.class_id = stu_cm.class_id
           and rev_cm.user_id = (select auth.uid())
           and rev_cm.status = 'active'
           and rev_cm.role in ('instructor', 'assistant')
          where ar.assignment_id = a.id
            and ar.student_id = s.student_id
        )
      )
  )
$$;

create or replace function app_private.is_draft_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.assignments a
    where a.id = p_assignment_id
      and a.status = 'draft'
  )
$$;

create or replace function app_private.is_notification_owner(p_notification_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.notifications n
    where n.id = p_notification_id
      and n.user_id = (select auth.uid())
  )
$$;

revoke all on function app_private.assignment_org_id(uuid) from public, anon;
revoke all on function app_private.is_assignment_recipient(uuid) from public, anon;
revoke all on function app_private.can_manage_assignment(uuid) from public, anon;
revoke all on function app_private.can_review_assignment(uuid) from public, anon;
revoke all on function app_private.can_review_submission(uuid) from public, anon;
revoke all on function app_private.is_draft_assignment(uuid) from public, anon;
revoke all on function app_private.is_notification_owner(uuid) from public, anon;

grant execute on function app_private.assignment_org_id(uuid) to authenticated, service_role;
grant execute on function app_private.is_assignment_recipient(uuid) to authenticated, service_role;
grant execute on function app_private.can_manage_assignment(uuid) to authenticated, service_role;
grant execute on function app_private.can_review_assignment(uuid) to authenticated, service_role;
grant execute on function app_private.can_review_submission(uuid) to authenticated, service_role;
grant execute on function app_private.is_draft_assignment(uuid) to authenticated, service_role;
grant execute on function app_private.is_notification_owner(uuid) to authenticated, service_role;
