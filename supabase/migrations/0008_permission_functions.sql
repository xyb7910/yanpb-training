-- 0008_permission_functions.sql
-- 阶段：Phase 1 — app_private 权限判定函数（身份/租户/班级）
-- 依赖：0003–0007
--
-- 实现规范（permission-matrix.md §3.1）：
--   * 全部 SECURITY DEFINER + set search_path = '' + 全限定表名；
--   * 函数体只读、无动态 SQL；
--   * revoke from public, anon；grant execute to authenticated（策略内需要 EXECUTE）；
--   * 下游阶段函数（can_read_training_set / is_assignment_recipient / can_view_contest 等）
--     依赖后续表，按 migration-plan §3 在 0103 / 0204 / 0301 创建。
--
-- 说明：以下辅助函数（current_user_id / write_audit / sha256_hex / role_rank）只供
-- SECURITY DEFINER RPC 内部调用，**不授予 authenticated**，避免伪造审计或提权。

create or replace function app_private.current_user_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '未登录：需要有效的用户会话' using errcode = '42501';
  end if;
  return v_uid;
end
$$;

create or replace function app_private.sha256_hex(p_input text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p_input, ''), 'UTF8')), 'hex')
$$;

create or replace function app_private.role_rank(p_role text)
returns integer
language sql
immutable
as $$
  select case p_role
    when 'owner' then 50
    when 'admin' then 40
    when 'coach' then 30
    when 'assistant' then 20
    when 'student' then 10
    else 0
  end
$$;

create or replace function app_private.write_audit(
  p_org_id uuid,
  p_action text,
  p_object_type text,
  p_object_id uuid,
  p_before jsonb default null,
  p_after jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into training.audit_logs (org_id, actor_id, action, object_type, object_id, before_summary, after_summary)
  values (p_org_id, auth.uid(), p_action, p_object_type, p_object_id, p_before, p_after)
  returning id into v_id;
  return v_id;
end
$$;

revoke all on function app_private.current_user_id() from public, anon, authenticated;
revoke all on function app_private.sha256_hex(text) from public, anon, authenticated;
revoke all on function app_private.role_rank(text) from public, anon, authenticated;
revoke all on function app_private.write_audit(uuid, text, text, uuid, jsonb, jsonb) from public, anon, authenticated;

/* -------------------------------------------------------------------------- */
/* 平台角色                                                                    */
/* -------------------------------------------------------------------------- */

create or replace function app_private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_roles pr
    where pr.user_id = (select auth.uid())
      and pr.role = 'platform_admin'
  )
$$;

create or replace function app_private.is_support()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_roles pr
    where pr.user_id = (select auth.uid())
      and pr.role = 'support'
  )
$$;

/* -------------------------------------------------------------------------- */
/* 机构与班级                                                                  */
/* -------------------------------------------------------------------------- */

create or replace function app_private.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.org_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
$$;

create or replace function app_private.has_org_role(p_org_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.org_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  )
$$;

create or replace function app_private.is_class_member(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_members cm
    join public.classes c on c.id = cm.class_id
    join public.organization_members m
      on m.org_id = c.org_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
  )
$$;

create or replace function app_private.is_class_student(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_members cm
    join public.classes c on c.id = cm.class_id
    join public.organization_members m
      on m.org_id = c.org_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role = 'student'
  )
$$;

create or replace function app_private.can_manage_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and exists (
        select 1
        from public.organization_members m
        where m.org_id = c.org_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
          and m.role in ('owner', 'admin', 'coach')
      )
  )
  or exists (
    select 1
    from public.class_members cm
    join public.classes c on c.id = cm.class_id
    join public.organization_members m
      on m.org_id = c.org_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role = 'instructor'
  )
$$;

create or replace function app_private.can_review_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and exists (
        select 1
        from public.organization_members m
        where m.org_id = c.org_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
          and m.role in ('owner', 'admin', 'coach')
      )
  )
  or exists (
    select 1
    from public.class_members cm
    join public.classes c on c.id = cm.class_id
    join public.organization_members m
      on m.org_id = c.org_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role in ('instructor', 'assistant')
  )
$$;

create or replace function app_private.user_org_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.org_id), '{}'::uuid[])
  from public.organization_members m
  where m.user_id = (select auth.uid())
    and m.status = 'active'
$$;

create or replace function app_private.current_org_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.user_org_ids()
$$;

/* -------------------------------------------------------------------------- */
/* 授权：仅策略需要的判定函数可被 authenticated 直接调用                        */
/* -------------------------------------------------------------------------- */

revoke all on function app_private.is_platform_admin() from public, anon;
revoke all on function app_private.is_support() from public, anon;
revoke all on function app_private.is_org_member(uuid) from public, anon;
revoke all on function app_private.has_org_role(uuid, text[]) from public, anon;
revoke all on function app_private.is_class_member(uuid) from public, anon;
revoke all on function app_private.is_class_student(uuid) from public, anon;
revoke all on function app_private.can_manage_class(uuid) from public, anon;
revoke all on function app_private.can_review_class(uuid) from public, anon;
revoke all on function app_private.user_org_ids() from public, anon;
revoke all on function app_private.current_org_ids() from public, anon;

grant execute on function app_private.is_platform_admin() to authenticated, service_role;
grant execute on function app_private.is_support() to authenticated, service_role;
grant execute on function app_private.is_org_member(uuid) to authenticated, service_role;
grant execute on function app_private.has_org_role(uuid, text[]) to authenticated, service_role;
grant execute on function app_private.is_class_member(uuid) to authenticated, service_role;
grant execute on function app_private.is_class_student(uuid) to authenticated, service_role;
grant execute on function app_private.can_manage_class(uuid) to authenticated, service_role;
grant execute on function app_private.can_review_class(uuid) to authenticated, service_role;
grant execute on function app_private.user_org_ids() to authenticated, service_role;
grant execute on function app_private.current_org_ids() to authenticated, service_role;
