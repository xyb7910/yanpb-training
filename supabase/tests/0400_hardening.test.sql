-- 0400_hardening.test.sql
-- 覆盖：T-13 审核记录只追加、T-14 审计只读、T-15 平台审核不敢自批、加固检查
--       （全表 RLS、SECURITY DEFINER 固定 search_path、app_private 封禁、限流函数不暴露）。

reset role;

do $$
begin
  if not ((
    select count(*)
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'training')
      and c.relkind = 'r'
      and not c.relrowsecurity
  ) = 0) then
    raise exception 'H-01: RLS 加固失败：存在未启用 RLS 的业务表';
  end if;
end
$$;

do $$
begin
  if not ((
    select count(*)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.prosecdef
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
        where cfg like 'search_path=%'
      )
  ) = 0) then
    raise exception 'H-02: SECURITY DEFINER 加固失败：存在未固定 search_path 的函数';
  end if;
end
$$;

do $$
begin
  if not (has_schema_privilege('anon', 'app_private', 'usage') = false) then
    raise exception 'H-03: app_private 加固失败：anon 仍可访问 app_private';
  end if;
end
$$;

do $$
begin
  if not ((
    select count(*)
    from pg_trigger t
    where not t.tgisinternal
      and t.tgname in (
        'audit_logs_append_only',
        'coach_reviews_append_only',
        'contest_score_events_append_only',
        'training_set_versions_immutable'
      )
  ) = 4) then
    raise exception 'H-04: 只追加/不可变触发器缺失';
  end if;
end
$$;

-- T-13：审核记录不可 UPDATE / DELETE
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  begin
    update training.coach_reviews set decision = 'verified_partial' where true;
    raise exception 'T-13: 审核只追加失败：可以 UPDATE coach_reviews';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

do $$
begin
  begin
    delete from training.coach_reviews where true;
    raise exception 'T-13: 审核只追加失败：可以 DELETE coach_reviews';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-15：普通机构教练不能自行把上架记录改成 rejected/approved（审核状态只能平台审核人改）
do $$
begin
  begin
    update training.training_set_publications
    set status = 'rejected'
    where slug = 'open-training-set';
    raise exception 'T-15: 审核越权失败：机构教练可以改上架审核状态';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 通知仅本人可读
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);

do $$
begin
  if not ((select count(*) from training.notifications
           where user_id = '00000000-0000-0000-0000-000000000006') = 0) then
    raise exception 'H-05: 隐私隔离失败：学生读到了他人通知';
  end if;
end
$$;

-- 限流函数不向客户端暴露（app_private 内部函数）
do $$
begin
  begin
    perform app_private.consume_rate_limit('student:test', 10, 60);
    raise exception 'H-06: 加固失败：authenticated 可以执行 app_private.consume_rate_limit';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 学生不能读审计日志
do $$
begin
  if not ((select count(*) from training.audit_logs) = 0) then
    raise exception 'T-14: 审计可见性失败：学生读到了机构审计日志';
  end if;
end
$$;

-- 平台管理端：staff 可读全部 profiles（profiles 无邮箱等敏感列）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

do $$
begin
  if not ((select count(*) from public.profiles) >= 9) then
    raise exception 'T-15: 平台人员读取 profiles 失败：platform_admin 读不到全量展示名';
  end if;
end
$$;

-- 平台角色 RPC：授予 support → 撤销 support（幂等），均写审计
select public.grant_platform_role('00000000-0000-0000-0000-000000000005', 'support');

do $$
begin
  if not (exists (
    select 1 from public.platform_roles
    where user_id = '00000000-0000-0000-0000-000000000005' and role = 'support'
  )) then
    raise exception 'T-15: grant_platform_role 失败：support 角色未写入';
  end if;
end
$$;

select public.revoke_platform_role('00000000-0000-0000-0000-000000000005', 'support');

do $$
begin
  if not (not exists (
    select 1 from public.platform_roles
    where user_id = '00000000-0000-0000-0000-000000000005' and role = 'support'
  )) then
    raise exception 'T-15: revoke_platform_role 失败：support 角色未撤销';
  end if;
end
$$;

do $$
begin
  if not (exists (
    select 1 from training.audit_logs
    where action in ('platform_role.granted', 'platform_role.revoked')
  )) then
    raise exception 'T-15: 平台角色变更未写审计';
  end if;
end
$$;

-- 非平台管理员不能授予平台角色
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  begin
    perform public.grant_platform_role('00000000-0000-0000-0000-000000000006', 'support');
    raise exception 'T-15: 提权失败：普通教练可以授予平台角色';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 禁止撤销最后一个 platform_admin（当前只有 admin 一个）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

do $$
begin
  begin
    perform public.revoke_platform_role('00000000-0000-0000-0000-000000000001', 'platform_admin');
    raise exception 'T-15: 保护失败：可以撤销最后一个平台管理员';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;
