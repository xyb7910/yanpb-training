-- 0010_rpc_org_tenant.sql
-- 阶段：Phase 1 — 机构/成员/班级/邀请 RPC（SECURITY DEFINER + 事务内审计）
-- 依赖：0008–0009
--
-- 统一规范：security definer + set search_path = '' + 函数内二次权限校验 +
--           显式 grant execute to authenticated / revoke from public, anon。
-- 层级规则（permission-matrix.md §5.3）：
--   * coach 只能管理 assistant/student；
--   * admin 不能管理 owner 与其他 admin，不能授予 owner；
--   * 只有 owner 能转移所有权（transfer_ownership）；
--   * 任何角色都不能给自己改角色（防自我提权）。

/* -------------------------------------------------------------------------- */
/* 机构                                                                        */
/* -------------------------------------------------------------------------- */

create or replace function public.create_organization(
  p_name text,
  p_slug text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_id uuid;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception '机构名称长度必须为 1-80 个字符' using errcode = '22023';
  end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,39}$' then
    raise exception '机构标识必须为 3-40 位小写字母、数字或连字符' using errcode = '22023';
  end if;
  if p_description is not null and char_length(p_description) > 500 then
    raise exception '机构简介不能超过 500 个字符' using errcode = '22023';
  end if;

  begin
    insert into public.organizations (slug, name, description, created_by)
    values (v_slug, v_name, p_description, v_uid)
    returning id into v_id;
  exception
    when unique_violation then
      raise exception '机构标识 % 已被占用', v_slug using errcode = '23505';
  end;

  insert into public.organization_members (org_id, user_id, role, status)
  values (v_id, v_uid, 'owner', 'active');

  perform app_private.write_audit(
    v_id,
    'org.created',
    'organizations',
    v_id,
    null,
    jsonb_build_object('name', v_name, 'slug', v_slug)
  );

  return v_id;
end
$$;

create or replace function public.set_organization_status(p_org_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_status text;
begin
  if not app_private.is_platform_admin() then
    raise exception '只有平台管理员可以变更机构状态' using errcode = '42501';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception '机构状态不合法' using errcode = '22023';
  end if;

  select o.status into v_old_status from public.organizations o where o.id = p_org_id;
  if v_old_status is null then
    raise exception '机构不存在' using errcode = '22023';
  end if;
  if v_old_status = p_status then
    return;
  end if;

  update public.organizations set status = p_status where id = p_org_id;

  perform app_private.write_audit(
    p_org_id,
    'org.status_changed',
    'organizations',
    p_org_id,
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_status)
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* 邀请码                                                                      */
/* -------------------------------------------------------------------------- */

create or replace function public.create_invite(
  p_org_id uuid,
  p_scope text,
  p_role text,
  p_class_id uuid default null,
  p_max_uses integer default 1,
  p_expires_at timestamptz default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_caller_role text;
  v_code text;
  v_hash text;
  v_expires_at timestamptz;
  v_invite_id uuid;
begin
  select m.role into v_caller_role
  from public.organization_members m
  where m.org_id = p_org_id
    and m.user_id = v_uid
    and m.status = 'active';

  if v_caller_role is null or v_caller_role not in ('owner', 'admin', 'coach') then
    raise exception '没有权限创建该机构的邀请码' using errcode = '42501';
  end if;

  if p_scope not in ('org', 'class') then
    raise exception '邀请范围不合法' using errcode = '22023';
  end if;
  if p_max_uses is null or p_max_uses < 1 or p_max_uses > 500 then
    raise exception '邀请码可用次数必须为 1-500' using errcode = '22023';
  end if;

  if p_scope = 'org' then
    if p_role not in ('admin', 'coach', 'assistant', 'student') then
      raise exception '机构邀请角色不合法' using errcode = '22023';
    end if;
    if p_role in ('admin', 'coach') and v_caller_role not in ('owner', 'admin') then
      raise exception '只有 owner/admin 可以邀请管理员或教练' using errcode = '42501';
    end if;
  else
    if p_class_id is null then
      raise exception '班级邀请必须指定班级' using errcode = '22023';
    end if;
    if p_role not in ('instructor', 'assistant', 'student') then
      raise exception '班级邀请角色不合法' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.classes c
      where c.id = p_class_id and c.org_id = p_org_id and c.status = 'active'
    ) then
      raise exception '目标班级不存在或已归档' using errcode = '22023';
    end if;
  end if;

  v_expires_at := coalesce(p_expires_at, now() + interval '7 days');
  if v_expires_at <= now() then
    raise exception '邀请码过期时间必须晚于当前时间' using errcode = '22023';
  end if;
  if v_expires_at > now() + interval '90 days' then
    raise exception '邀请码最长有效期为 90 天' using errcode = '22023';
  end if;

  -- 高熵随机码：两个 UUIDv4 拼接 = 64 hex 字符（256 bit 随机性），只存哈希
  v_code := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_hash := app_private.sha256_hex(v_code);

  insert into public.invites (
    org_id, scope, class_id, role, code_hash, code_hint, created_by, expires_at, max_uses
  )
  values (
    p_org_id, p_scope, p_class_id, p_role, v_hash, left(v_code, 4), v_uid, v_expires_at, p_max_uses
  )
  returning id into v_invite_id;

  perform app_private.write_audit(
    p_org_id,
    'invite.created',
    'invites',
    v_invite_id,
    null,
    jsonb_build_object('scope', p_scope, 'role', p_role, 'class_id', p_class_id, 'max_uses', p_max_uses)
  );

  -- 明文邀请码只在本次调用返回一次
  return v_code;
end
$$;

create or replace function public.redeem_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_inv public.invites%rowtype;
  v_org_role text;
begin
  if p_code is null or btrim(p_code) = '' then
    raise exception '邀请码无效或已失效' using errcode = '22023';
  end if;

  select i.* into v_inv
  from public.invites i
  where i.code_hash = app_private.sha256_hex(btrim(p_code))
  for update;

  if not found then
    raise exception '邀请码无效或已失效' using errcode = '22023';
  end if;
  if v_inv.revoked_at is not null
     or v_inv.expires_at <= now()
     or v_inv.used_count >= v_inv.max_uses then
    raise exception '邀请码无效或已失效' using errcode = '22023';
  end if;

  if v_inv.scope = 'class' then
    if not exists (
      select 1 from public.classes c
      where c.id = v_inv.class_id and c.org_id = v_inv.org_id and c.status = 'active'
    ) then
      raise exception '邀请码目标班级已失效' using errcode = '22023';
    end if;
    v_org_role := case v_inv.role
      when 'instructor' then 'coach'
      when 'assistant' then 'assistant'
      else 'student'
    end;
  else
    v_org_role := v_inv.role;
  end if;

  insert into public.organization_members as m (org_id, user_id, role, status)
  values (v_inv.org_id, v_uid, v_org_role, 'active')
  on conflict (org_id, user_id) do update
    set status = 'active',
        removed_at = null,
        role = case
          when m.status = 'active'
               and app_private.role_rank(m.role) >= app_private.role_rank(excluded.role)
            then m.role
          else excluded.role
        end;

  if v_inv.scope = 'class' then
    insert into public.class_members as cm (class_id, user_id, role, status)
    values (v_inv.class_id, v_uid, v_inv.role, 'active')
    on conflict (class_id, user_id) do update
      set status = 'active',
          role = excluded.role;
  end if;

  update public.invites set used_count = used_count + 1 where id = v_inv.id;

  perform app_private.write_audit(
    v_inv.org_id,
    'invite.redeemed',
    'invites',
    v_inv.id,
    null,
    jsonb_build_object('user_id', v_uid, 'scope', v_inv.scope, 'role', v_inv.role)
  );

  return v_inv.org_id;
end
$$;

/* -------------------------------------------------------------------------- */
/* 机构成员管理                                                                */
/* -------------------------------------------------------------------------- */

create or replace function public.change_member_role(p_org_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_caller_role text;
  v_target_role text;
begin
  if p_role not in ('owner', 'admin', 'coach', 'assistant', 'student') then
    raise exception '角色不合法' using errcode = '22023';
  end if;
  if p_role = 'owner' then
    raise exception '转移所有权请使用 transfer_ownership' using errcode = '42501';
  end if;
  if p_user_id = v_uid then
    raise exception '不能修改自己的机构角色' using errcode = '42501';
  end if;

  select m.role into v_caller_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = v_uid and m.status = 'active';
  if v_caller_role is null then
    raise exception '你不是该机构的有效成员' using errcode = '42501';
  end if;

  select m.role into v_target_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = p_user_id and m.status = 'active';
  if v_target_role is null then
    raise exception '目标用户不是该机构的有效成员' using errcode = '22023';
  end if;

  if v_caller_role = 'owner' then
    if v_target_role = 'owner' then
      raise exception '不能修改 owner 角色，请使用 transfer_ownership' using errcode = '42501';
    end if;
  elsif v_caller_role = 'admin' then
    if v_target_role in ('owner', 'admin') then
      raise exception '管理员不能管理 owner 或其他管理员' using errcode = '42501';
    end if;
  elsif v_caller_role = 'coach' then
    if v_target_role not in ('assistant', 'student') or p_role not in ('assistant', 'student') then
      raise exception '教练只能管理助教与学生' using errcode = '42501';
    end if;
  else
    raise exception '没有权限修改机构角色' using errcode = '42501';
  end if;

  if v_target_role = p_role then
    return;
  end if;

  update public.organization_members
  set role = p_role
  where org_id = p_org_id and user_id = p_user_id;

  perform app_private.write_audit(
    p_org_id,
    'org.member.role_changed',
    'organization_members',
    p_user_id,
    jsonb_build_object('role', v_target_role),
    jsonb_build_object('role', p_role)
  );
end
$$;

create or replace function public.remove_member(p_org_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_caller_role text;
  v_target_role text;
begin
  if p_user_id = v_uid then
    raise exception '不能移除自己；如要退出机构请联系 owner' using errcode = '42501';
  end if;

  select m.role into v_caller_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = v_uid and m.status = 'active';
  if v_caller_role is null then
    raise exception '你不是该机构的有效成员' using errcode = '42501';
  end if;

  select m.role into v_target_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = p_user_id and m.status = 'active';
  if v_target_role is null then
    raise exception '目标用户不是该机构的有效成员' using errcode = '22023';
  end if;

  if v_caller_role = 'owner' then
    if v_target_role = 'owner' then
      raise exception '不能移除 owner，请使用 transfer_ownership' using errcode = '42501';
    end if;
  elsif v_caller_role = 'admin' then
    if v_target_role in ('owner', 'admin') then
      raise exception '管理员不能移除 owner 或其他管理员' using errcode = '42501';
    end if;
  elsif v_caller_role = 'coach' then
    if v_target_role not in ('assistant', 'student') then
      raise exception '教练只能移除助教与学生' using errcode = '42501';
    end if;
  else
    raise exception '没有权限移除成员' using errcode = '42501';
  end if;

  update public.organization_members
  set status = 'removed', removed_at = now()
  where org_id = p_org_id and user_id = p_user_id;

  update public.class_members cm
  set status = 'removed'
  where cm.user_id = p_user_id
    and cm.class_id in (select c.id from public.classes c where c.org_id = p_org_id);

  perform app_private.write_audit(
    p_org_id,
    'org.member.removed',
    'organization_members',
    p_user_id,
    jsonb_build_object('role', v_target_role),
    null
  );
end
$$;

create or replace function public.transfer_ownership(p_org_id uuid, p_new_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_caller_role text;
  v_target_role text;
begin
  select m.role into v_caller_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = v_uid and m.status = 'active';
  if v_caller_role is distinct from 'owner' then
    raise exception '只有现任 owner 可以转移所有权' using errcode = '42501';
  end if;
  if p_new_owner_id = v_uid then
    raise exception '新 owner 不能是自己' using errcode = '22023';
  end if;

  select m.role into v_target_role
  from public.organization_members m
  where m.org_id = p_org_id and m.user_id = p_new_owner_id and m.status = 'active';
  if v_target_role is null then
    raise exception '目标用户不是该机构的有效成员' using errcode = '22023';
  end if;

  update public.organization_members set role = 'admin'
  where org_id = p_org_id and user_id = v_uid;

  update public.organization_members set role = 'owner'
  where org_id = p_org_id and user_id = p_new_owner_id;

  perform app_private.write_audit(
    p_org_id,
    'org.ownership.transferred',
    'organization_members',
    p_new_owner_id,
    jsonb_build_object('owner_id', v_uid),
    jsonb_build_object('owner_id', p_new_owner_id)
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* 班级                                                                        */
/* -------------------------------------------------------------------------- */

create or replace function public.create_class(
  p_org_id uuid,
  p_name text,
  p_code text,
  p_description text default null,
  p_term text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_code text := btrim(coalesce(p_code, ''));
  v_org_status text;
  v_id uuid;
begin
  if not app_private.has_org_role(p_org_id, array['owner', 'admin', 'coach']) then
    raise exception '没有权限在该机构创建班级' using errcode = '42501';
  end if;

  select o.status into v_org_status from public.organizations o where o.id = p_org_id;
  if v_org_status is null then
    raise exception '机构不存在' using errcode = '22023';
  end if;
  if v_org_status = 'suspended' then
    raise exception '机构已被停用，暂不能创建班级' using errcode = '42501';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception '班级名称长度必须为 1-60 个字符' using errcode = '22023';
  end if;
  if char_length(v_code) < 1 or char_length(v_code) > 20 then
    raise exception '班级短码长度必须为 1-20 个字符' using errcode = '22023';
  end if;
  if p_description is not null and char_length(p_description) > 300 then
    raise exception '班级简介不能超过 300 个字符' using errcode = '22023';
  end if;

  begin
    insert into public.classes (org_id, name, code, description, term, created_by)
    values (p_org_id, v_name, v_code, p_description, p_term, v_uid)
    returning id into v_id;
  exception
    when unique_violation then
      raise exception '该机构下班级短码 % 已被占用', v_code using errcode = '23505';
  end;

  perform app_private.write_audit(
    p_org_id,
    'class.created',
    'classes',
    v_id,
    null,
    jsonb_build_object('name', v_name, 'code', v_code)
  );

  return v_id;
end
$$;

create or replace function public.add_class_member(p_class_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_target_org_role text;
begin
  if p_role not in ('instructor', 'assistant', 'student') then
    raise exception '班级角色不合法' using errcode = '22023';
  end if;
  if not app_private.can_manage_class(p_class_id) then
    raise exception '没有权限管理该班级成员' using errcode = '42501';
  end if;

  select c.org_id into v_org_id from public.classes c where c.id = p_class_id;
  if v_org_id is null then
    raise exception '班级不存在' using errcode = '22023';
  end if;

  select m.role into v_target_org_role
  from public.organization_members m
  where m.org_id = v_org_id and m.user_id = p_user_id and m.status = 'active';
  if v_target_org_role is null then
    raise exception '目标用户不是该机构的有效成员' using errcode = '22023';
  end if;

  if p_role = 'instructor' and v_target_org_role not in ('owner', 'admin', 'coach') then
    raise exception '班级讲师必须同时具备机构角色 owner/admin/coach' using errcode = '42501';
  end if;
  if p_role = 'assistant' and v_target_org_role not in ('owner', 'admin', 'coach', 'assistant') then
    raise exception '班级助教必须同时具备机构教练或助教角色' using errcode = '42501';
  end if;
  if p_role = 'student' and v_target_org_role <> 'student' then
    raise exception '班级学生必须同时是机构学生' using errcode = '42501';
  end if;

  insert into public.class_members as cm (class_id, user_id, role, status)
  values (p_class_id, p_user_id, p_role, 'active')
  on conflict (class_id, user_id) do update
    set status = 'active',
        role = excluded.role;

  perform app_private.write_audit(
    v_org_id,
    'class.member.added',
    'class_members',
    p_user_id,
    null,
    jsonb_build_object('class_id', p_class_id, 'role', p_role)
  );
end
$$;

create or replace function public.remove_class_member(p_class_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_old_role text;
begin
  if not app_private.can_manage_class(p_class_id) then
    raise exception '没有权限管理该班级成员' using errcode = '42501';
  end if;

  select c.org_id into v_org_id from public.classes c where c.id = p_class_id;
  select cm.role into v_old_role
  from public.class_members cm
  where cm.class_id = p_class_id and cm.user_id = p_user_id and cm.status = 'active';
  if v_old_role is null then
    raise exception '目标用户不在该班级中' using errcode = '22023';
  end if;

  update public.class_members
  set status = 'removed'
  where class_id = p_class_id and user_id = p_user_id;

  perform app_private.write_audit(
    v_org_id,
    'class.member.removed',
    'class_members',
    p_user_id,
    jsonb_build_object('class_id', p_class_id, 'role', v_old_role),
    null
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* 平台角色查询（前端展示级）                                                  */
/* -------------------------------------------------------------------------- */

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.is_platform_admin()
$$;

create or replace function public.get_my_platform_roles()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(pr.role order by pr.role), '{}'::text[])
  from public.platform_roles pr
  where pr.user_id = (select auth.uid())
$$;

/* -------------------------------------------------------------------------- */
/* 授权                                                                        */
/* -------------------------------------------------------------------------- */

revoke all on function public.create_organization(text, text, text) from public, anon;
revoke all on function public.set_organization_status(uuid, text) from public, anon;
revoke all on function public.create_invite(uuid, text, text, uuid, integer, timestamptz) from public, anon;
revoke all on function public.redeem_invite(text) from public, anon;
revoke all on function public.change_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.transfer_ownership(uuid, uuid) from public, anon;
revoke all on function public.create_class(uuid, text, text, text, text) from public, anon;
revoke all on function public.add_class_member(uuid, uuid, text) from public, anon;
revoke all on function public.remove_class_member(uuid, uuid) from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.get_my_platform_roles() from public, anon;

grant execute on function public.create_organization(text, text, text) to authenticated, service_role;
grant execute on function public.set_organization_status(uuid, text) to authenticated, service_role;
grant execute on function public.create_invite(uuid, text, text, uuid, integer, timestamptz) to authenticated, service_role;
grant execute on function public.redeem_invite(text) to authenticated, service_role;
grant execute on function public.change_member_role(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.remove_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated, service_role;
grant execute on function public.create_class(uuid, text, text, text, text) to authenticated, service_role;
grant execute on function public.add_class_member(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.remove_class_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.is_platform_admin() to authenticated, service_role;
grant execute on function public.get_my_platform_roles() to authenticated, service_role;
