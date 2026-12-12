-- 0015_platform_roles_rpc.sql
-- 阶段：Phase 1 追加（forward-only） — 平台人员读取策略 + 平台角色管理 RPC
-- 依赖：0007 / 0008 / 0010
--
-- 背景（admin-agent 反馈）：
--   1) 平台管理端与审计页需要读取 display_name/avatar_url；profiles 行策略仍保持「本人」为主，
--      仅追加平台 staff（platform_admin/support）可见。profiles 表没有邮箱等敏感列，安全。
--   2) 平台角色（platform_admin/support）此前只能受控 SQL 写入；现提供受审计的 RPC：
--        public.grant_platform_role(p_user_id uuid, p_role text)
--        public.revoke_platform_role(p_user_id uuid, p_role text)
--      仅 is_platform_admin() 可调用，写 training.audit_logs，禁止撤销最后一个 platform_admin。
--   3) review_publication 保持 platform_admin + support 可审核（0106 已实现，无变更）。

-- 平台人员可读全部 profiles（展示名/头像/bio；不含邮箱，profiles 本无邮箱列）
create policy profiles_select_platform_staff on public.profiles
  for select to authenticated
  using (app_private.is_platform_admin() or app_private.is_support());

/* -------------------------------------------------------------------------- */
/* RPC：授予平台角色                                                           */
/* -------------------------------------------------------------------------- */

create or replace function public.grant_platform_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_inserted integer := 0;
begin
  if not app_private.is_platform_admin() then
    raise exception '只有平台管理员可以授予平台角色' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('platform_admin', 'support') then
    raise exception '平台角色不合法（仅 platform_admin / support）' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_user_id) then
    raise exception '目标用户不存在（需先完成注册）' using errcode = '22023';
  end if;

  insert into public.platform_roles (user_id, role, granted_by, note)
  values (p_user_id, p_role, v_uid, 'grant_platform_role')
  on conflict (user_id, role) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return; -- 幂等：角色已存在，不重复写审计
  end if;

  perform app_private.write_audit(
    null,
    'platform_role.granted',
    'platform_roles',
    p_user_id,
    null,
    jsonb_build_object('role', p_role, 'granted_by', v_uid)
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* RPC：撤销平台角色                                                           */
/* -------------------------------------------------------------------------- */

create or replace function public.revoke_platform_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_deleted integer := 0;
  v_remaining integer := 0;
begin
  if not app_private.is_platform_admin() then
    raise exception '只有平台管理员可以撤销平台角色' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('platform_admin', 'support') then
    raise exception '平台角色不合法（仅 platform_admin / support）' using errcode = '22023';
  end if;

  delete from public.platform_roles
  where user_id = p_user_id and role = p_role;

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    return; -- 幂等：本就没有该角色
  end if;

  if p_role = 'platform_admin' then
    select count(*) into v_remaining
    from public.platform_roles
    where role = 'platform_admin';
    if v_remaining = 0 then
      -- 抛异常会回滚本次 DELETE，保证至少保留一个平台管理员
      raise exception '禁止撤销最后一个平台管理员' using errcode = '42501';
    end if;
  end if;

  perform app_private.write_audit(
    null,
    'platform_role.revoked',
    'platform_roles',
    p_user_id,
    jsonb_build_object('role', p_role),
    jsonb_build_object('role', p_role, 'revoked_by', v_uid)
  );
end
$$;

revoke all on function public.grant_platform_role(uuid, text) from public, anon;
revoke all on function public.revoke_platform_role(uuid, text) from public, anon;
grant execute on function public.grant_platform_role(uuid, text) to authenticated, service_role;
grant execute on function public.revoke_platform_role(uuid, text) to authenticated, service_role;

comment on function public.grant_platform_role(uuid, text) is '平台管理员授予 platform_admin/support；写审计；幂等';
comment on function public.revoke_platform_role(uuid, text) is '平台管理员撤销 platform_admin/support；禁止撤销最后一个 platform_admin；写审计';
