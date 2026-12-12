-- 0500_invite_flow.test.sql
-- 覆盖：T-12 邀请码攻击（伪造码 / 明文不落库 / 次数上限 / 正常兑换）与 T-06 邀请兑换不产生角色提权。

set role authenticated;

/* ------------------- owner_a 创建一次邀请码（一次性返回明文） ---------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

do $$
declare
  v_code text;
begin
  v_code := public.create_invite(
    '00000000-0000-0000-0000-000000001001',
    'org',
    'student',
    null,
    1,
    now() + interval '1 day'
  );

  if v_code is null or char_length(v_code) <> 64 then
    raise exception 'T-12: create_invite 返回值异常（应为 64 hex 明文码）';
  end if;

  -- 明文码只用于本次测试兑换（跨语句传递）
  perform set_config('test.invite_code', v_code, false);
end
$$;

-- 明文不落库：只存 SHA-256（64 hex）
do $$
begin
  if not ((select code_hash from public.invites
           order by created_at desc limit 1) ~ '^[0-9a-f]{64}$') then
    raise exception 'T-12: 邀请码哈希格式异常';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from public.invites
           where code_hash = current_setting('test.invite_code', true)) = 0) then
    raise exception 'T-12: 明文邀请码被落库';
  end if;
end
$$;

/* ------------------- 待邀请用户：伪造码必须失败 ---------------------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000010', false);

do $$
begin
  begin
    perform public.redeem_invite('not-a-real-invite-code');
    raise exception 'T-12: 伪造邀请码兑换成功';
  exception
    when invalid_parameter_value then null;
  end;
end
$$;

/* ------------------- 正常兑换：加入机构 + 班级关系 ------------------------- */
do $$
declare
  v_org uuid;
begin
  v_org := public.redeem_invite(current_setting('test.invite_code', true));

  if v_org is distinct from '00000000-0000-0000-0000-000000001001'::uuid then
    raise exception 'T-12: 兑换返回的 org_id 不正确';
  end if;
end
$$;

do $$
begin
  if not (exists (
    select 1 from public.organization_members
    where org_id = '00000000-0000-0000-0000-000000001001'
      and user_id = '00000000-0000-0000-0000-000000000010'
      and status = 'active'
      and role = 'student'
  )) then
    raise exception 'T-12: 邀请兑换未创建机构成员关系';
  end if;
end
$$;

/* ------------------- 审计留痕（机构管理员可见） ---------------------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

do $$
begin
  if not (exists (
    select 1 from training.audit_logs
    where action = 'invite.redeemed'
  )) then
    raise exception 'T-12: 邀请兑换未写审计';
  end if;
end
$$;

/* ------------------- 超过次数上限必须失败（max_uses=1） -------------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000010', false);
do $$
begin
  begin
    perform public.redeem_invite(current_setting('test.invite_code', true));
    raise exception 'T-12: 超次数邀请码仍可兑换';
  exception
    when invalid_parameter_value then null;
  end;
end
$$;

/* ------------------- 邀请码撤销：非管理者被拒、管理者成功 ------------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

do $$
declare
  v_id uuid;
begin
  perform public.create_invite(
    '00000000-0000-0000-0000-000000001001',
    'org',
    'student',
    null,
    1,
    now() + interval '1 day'
  );

  select i.id into v_id
  from public.invites i
  order by i.created_at desc
  limit 1;

  perform set_config('test.invite_id', v_id::text, false);
end
$$;

-- 非管理者（B 机构教练）尝试撤销 A 机构邀请码：RLS 过滤 → 0 行，不报错
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);

do $$
begin
  update public.invites
  set revoked_at = now()
  where id = current_setting('test.invite_id')::uuid;

  if found then
    raise exception 'T-12: 非管理者可以撤销邀请码';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

do $$
begin
  if not ((select count(*) from public.invites
           where id = current_setting('test.invite_id')::uuid
             and revoked_at is null) = 1) then
    raise exception 'T-12: 非管理者撤销操作污染了邀请码状态';
  end if;
end
$$;

-- 管理者撤销：成功（只允许写 revoked_at）
update public.invites
set revoked_at = now()
where id = current_setting('test.invite_id')::uuid;

do $$
begin
  if not ((select count(*) from public.invites
           where id = current_setting('test.invite_id')::uuid
             and revoked_at is not null) = 1) then
    raise exception 'T-12: 管理者撤销邀请码失败';
  end if;
end
$$;

-- 撤销后不可再次修改（using 要求 revoked_at is null）
do $$
begin
  update public.invites
  set revoked_at = now()
  where id = current_setting('test.invite_id')::uuid;

  if found then
    raise exception 'T-12: 已撤销邀请码仍可再次修改';
  end if;
end
$$;

reset role;
