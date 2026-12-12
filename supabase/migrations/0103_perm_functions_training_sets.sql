-- 0103_perm_functions_training_sets.sql
-- 阶段：Phase 2 — 题单可见性/管理权判定函数
-- 依赖：0100–0102
--
-- can_read_training_set 三档语义（permission-matrix.md §3.2）：
--   private → 作者本人；机构 owner/admin 可读机构资产；
--   team    → 同机构 active 成员；
--   public  → 同机构成员 OR 存在 approved 上架记录（其余人仅能读已审核发布版本）。
-- 平台 admin/support 可读全部（用于审核/排障）。

create or replace function app_private.training_set_org(p_set_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ts.org_id from training.training_sets ts where ts.id = p_set_id
$$;

create or replace function app_private.can_read_training_set(p_set_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.training_sets ts
    where ts.id = p_set_id
      and (
        ts.owner_id = (select auth.uid())
        or app_private.is_platform_admin()
        or app_private.is_support()
        or (ts.visibility = 'team' and app_private.is_org_member(ts.org_id))
        or (ts.visibility = 'private' and app_private.has_org_role(ts.org_id, array['owner', 'admin']))
        or (
          ts.visibility = 'public'
          and (
            app_private.is_org_member(ts.org_id)
            or exists (
              select 1
              from training.training_set_publications p
              where p.training_set_id = ts.id
                and p.status = 'approved'
            )
          )
        )
      )
  )
$$;

create or replace function app_private.can_manage_training_set(p_set_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.training_sets ts
    where ts.id = p_set_id
      and (
        ts.owner_id = (select auth.uid())
        or app_private.has_org_role(ts.org_id, array['owner', 'admin', 'coach'])
        or app_private.is_platform_admin()
      )
  )
$$;

create or replace function app_private.can_read_training_set_version(p_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.training_set_versions v
    where v.id = p_version_id
      and app_private.can_read_training_set(v.training_set_id)
      and (
        v.status <> 'draft'
        or app_private.can_manage_training_set(v.training_set_id)
      )
  )
$$;

create or replace function app_private.can_manage_training_set_version(p_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from training.training_set_versions v
    where v.id = p_version_id
      and app_private.can_manage_training_set(v.training_set_id)
  )
$$;

create or replace function app_private.can_write_problem_bank()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.is_platform_admin()
  or exists (
    select 1
    from public.organization_members m
    where m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'coach')
  )
$$;

revoke all on function app_private.training_set_org(uuid) from public, anon;
revoke all on function app_private.can_read_training_set(uuid) from public, anon;
revoke all on function app_private.can_manage_training_set(uuid) from public, anon;
revoke all on function app_private.can_read_training_set_version(uuid) from public, anon;
revoke all on function app_private.can_manage_training_set_version(uuid) from public, anon;
revoke all on function app_private.can_write_problem_bank() from public, anon;

grant execute on function app_private.training_set_org(uuid) to authenticated, service_role;
grant execute on function app_private.can_read_training_set(uuid) to authenticated, service_role;
grant execute on function app_private.can_manage_training_set(uuid) to authenticated, service_role;
grant execute on function app_private.can_read_training_set_version(uuid) to authenticated, service_role;
grant execute on function app_private.can_manage_training_set_version(uuid) to authenticated, service_role;
grant execute on function app_private.can_write_problem_bank() to authenticated, service_role;
