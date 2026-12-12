-- 0001_public_tenant_isolation.test.sql
-- 覆盖：T-01 跨机构隔离、T-02 跨班级隔离、T-03 学生越权、T-06 提权、T-14 审计只追加。
-- 每条断言形如：do $$ begin if not (<condition>) then raise exception '<编号>: <说明>'; end if; end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  if not ((select count(*) from public.organizations
           where id = '00000000-0000-0000-0000-000000001002') = 0) then
    raise exception 'T-01: 跨机构隔离失败：A 机构教练读到了 B 机构';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from public.classes
           where id = '00000000-0000-0000-0000-000000002003') = 0) then
    raise exception 'T-01: 跨机构隔离失败：A 机构教练读到了 B 机构班级';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from public.organization_members
           where org_id = '00000000-0000-0000-0000-000000001002') = 0) then
    raise exception 'T-01: 跨机构隔离失败：A 机构教练读到了 B 机构成员名单';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.training_sets
           where id = '00000000-0000-0000-0000-000000004002') = 1) then
    raise exception 'T-01: 本机构团队题单对机构教练应可见';
  end if;
end
$$;

-- 切换为学生 stu_a2（仅 class_a1）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', false);

do $$
begin
  if not ((select count(*) from public.class_members
           where class_id = '00000000-0000-0000-0000-000000002002') = 0) then
    raise exception 'T-02: 跨班级隔离失败：A 学生二读到了未加入班级的名单';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from public.profiles
           where id = '00000000-0000-0000-0000-000000000005') = 0) then
    raise exception 'T-03: profiles 行级策略失败：学生读到了他人档案';
  end if;
end
$$;

-- T-06：普通用户直接插入组织成员（owner）必须被拒绝
do $$
begin
  begin
    insert into public.organization_members (org_id, user_id, role)
    values ('00000000-0000-0000-0000-000000001001',
            '00000000-0000-0000-0000-000000000006',
            'owner');
    raise exception 'T-06: 提权失败：学生可以插入 organization_members(owner)';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-06：学生调用 create_class 必须被拒绝
do $$
begin
  begin
    perform public.create_class('00000000-0000-0000-0000-000000001001', '非法班级', 'X9');
    raise exception 'T-06: 提权失败：学生可以创建班级';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-06：教练调用 change_member_role 授予 owner 必须被拒绝
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  begin
    perform public.change_member_role(
      '00000000-0000-0000-0000-000000001001',
      '00000000-0000-0000-0000-000000000005',
      'owner'
    );
    raise exception 'T-06: 越级授权失败：教练可以授予 owner';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-14：审计日志不可 UPDATE
do $$
begin
  begin
    update training.audit_logs set action = 'tampered' where true;
    raise exception 'T-14: 审计只追加失败：可以 UPDATE audit_logs';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-14：审计日志不可 DELETE
do $$
begin
  begin
    delete from training.audit_logs where true;
    raise exception 'T-14: 审计只追加失败：可以 DELETE audit_logs';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;
