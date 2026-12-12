-- 0011_grants_and_exposure.sql
-- 阶段：Phase 1 — schema 权限、表/函数 GRANT、app_private 封禁、PostgREST 暴露
-- 依赖：0009–0010
--
-- 规范：
--   * 显式逐表 GRANT（不使用 grant all to authenticated）；
--   * UPDATE 使用列级授权，角色/状态/租户键列不可由客户端直接改；
--   * app_private 对 anon 完全封禁；仅 RLS 需要的判定函数授予 authenticated；
--   * training schema 加入 PostgREST exposed schemas（config.toml + authenticator GUC）。

/* ------------------------------- schema ---------------------------------- */

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema training to anon, authenticated, service_role;
grant usage on schema app_private to authenticated, service_role;

revoke create on schema public, training from public, anon, authenticated;
revoke all on schema app_private from public, anon;

-- PostgREST 暴露：训练业务 schema 必须出现在 db_schemas 中（MR-03）
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_schemas = ''public,training''';
  end if;
end
$$;

/* ------------------------------- public ---------------------------------- */

grant select on public.profiles to authenticated;
grant insert on public.profiles to authenticated;
grant update (display_name, real_name, avatar_url, bio, locale, timezone) on public.profiles to authenticated;

grant select on public.platform_roles to authenticated;

grant select on public.organizations to authenticated;
grant update (name, description, logo_url) on public.organizations to authenticated;

grant select on public.organization_members to authenticated;

grant select, insert on public.classes to authenticated;
grant update (name, code, description, term, status) on public.classes to authenticated;
grant select on public.class_members to authenticated;
grant select on public.invites to authenticated;

-- service_role 走服务端受控路径（绕过 RLS），需要完整表权限
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

/* ------------------------------- training -------------------------------- */

-- 审计日志：只有机构管理员/平台角色可见（RLS），任何客户端都不可写
alter table training.audit_logs enable row level security;

create policy audit_logs_select_managers on training.audit_logs
  for select to authenticated
  using (
    app_private.has_org_role(org_id, array['owner', 'admin'])
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

grant select on training.audit_logs to authenticated;

/* ------------------------------ app_private ------------------------------ */

alter default privileges in schema app_private revoke execute on functions from public;

-- 兜底：public schema 的所有 RPC 默认拒绝匿名调用，仅 authenticated/service_role
revoke all on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

revoke all on all functions in schema app_private from public, anon;
