-- 0009_rls_public.sql
-- 阶段：Phase 1 — public 7 张表启用 RLS 与策略
-- 依赖：0008
--
-- 规范：
--   * 默认拒绝：未命中策略 = select 返回 0 行 / 写操作抛 42501；
--   * 策略内 auth.uid() 一律写成 (select auth.uid())；
--   * 策略内不做同表子查询（判定委托 app_private SECURITY DEFINER 函数）；
--   * profiles.select 仅本人（同机构展示名通过视图/RPC 提供，不放宽行策略）；
--   * 角色字段无任何 UPDATE 策略；写只经 RPC。

alter table public.profiles enable row level security;
alter table public.platform_roles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.invites enable row level security;

/* ------------------------------- profiles -------------------------------- */

create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

/* ----------------------------- platform_roles ---------------------------- */

create policy platform_roles_select_staff on public.platform_roles
  for select to authenticated
  using (app_private.is_platform_admin() or app_private.is_support());

/* ----------------------------- organizations ----------------------------- */

create policy organizations_select_member on public.organizations
  for select to authenticated
  using (
    app_private.is_org_member(id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy organizations_update_manager on public.organizations
  for update to authenticated
  using (app_private.has_org_role(id, array['owner', 'admin']))
  with check (app_private.has_org_role(id, array['owner', 'admin']));

/* -------------------------- organization_members ------------------------- */

create policy organization_members_select_member on public.organization_members
  for select to authenticated
  using (
    app_private.is_org_member(org_id)
    or user_id = (select auth.uid())
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

/* --------------------------------- classes -------------------------------- */

create policy classes_select on public.classes
  for select to authenticated
  using (
    app_private.is_class_member(id)
    or app_private.can_review_class(id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy classes_insert_manager on public.classes
  for insert to authenticated
  with check (
    app_private.has_org_role(org_id, array['owner', 'admin', 'coach'])
    and created_by = (select auth.uid())
  );

create policy classes_update_manager on public.classes
  for update to authenticated
  using (app_private.can_manage_class(id))
  with check (app_private.can_manage_class(id));

/* ------------------------------ class_members ----------------------------- */

create policy class_members_select on public.class_members
  for select to authenticated
  using (
    app_private.is_class_member(class_id)
    or app_private.can_review_class(class_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

/* --------------------------------- invites -------------------------------- */

create policy invites_select_managers on public.invites
  for select to authenticated
  using (
    app_private.has_org_role(org_id, array['owner', 'admin'])
    or created_by = (select auth.uid())
    or app_private.is_platform_admin()
    or app_private.is_support()
  );
