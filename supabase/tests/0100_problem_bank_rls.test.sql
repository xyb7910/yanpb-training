-- 0100_problem_bank_rls.test.sql
-- 覆盖：T-07 公开题单可读、T-08 私有/团队题单不可跨机构读、T-11 已发布版本不可改、匿名只读公开数据。

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);

do $$
begin
  if not ((select count(*) from training.training_sets
           where id = '00000000-0000-0000-0000-000000004001') = 0) then
    raise exception 'T-08: 私有题单泄露：B 机构教练读到了 A 机构私有题单';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.training_sets
           where id = '00000000-0000-0000-0000-000000004002') = 0) then
    raise exception 'T-08: 团队题单泄露：B 机构教练读到了 A 机构团队题单';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.training_sets
           where id = '00000000-0000-0000-0000-000000004003') = 1) then
    raise exception 'T-07: 公开题单不可读：跨机构读不到已审核公开题单';
  end if;
end
$$;

-- 匿名可读 approved 上架记录（仅公开字段）
set role anon;
select set_config('request.jwt.claim.sub', '', false);

do $$
begin
  if not ((select count(*) from training.training_set_publications
           where slug = 'open-training-set') = 1) then
    raise exception 'T-07: 匿名读取失败：approved 上架记录应公开可读';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.training_sets
           where visibility <> 'public') = 0) then
    raise exception 'T-08: 匿名泄露：匿名读到了非 public 题单';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.oj_platforms) >= 8) then
    raise exception 'T-07: 参考数据缺失：匿名应能读到 8 个 OJ 平台';
  end if;
end
$$;

-- 已发布版本不可修改 / 不可删除（教练对其有管理权，仍必须被触发器拒绝）
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  begin
    update training.training_set_versions
    set title_snapshot = '被篡改的标题'
    where id = '00000000-0000-0000-0000-000000004101';
    raise exception 'T-11: 已发布版本不可变失败：published 版本被 UPDATE';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

do $$
begin
  begin
    delete from training.training_set_versions
    where id = '00000000-0000-0000-0000-000000004101';
    raise exception 'T-11: 已发布版本不可变失败：published 版本被 DELETE';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-11 补洞（0111）：向已发布版本 INSERT 分组必须被拒绝
do $$
begin
  begin
    insert into training.training_set_sections (version_id, title, sort_order)
    values ('00000000-0000-0000-0000-000000004101', '非法分组', 99);
    raise exception 'T-11: 已发布版本不可变失败：可向 published 版本 INSERT 分组';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-11 补洞（0111）：向已发布版本 INSERT 题目必须被拒绝
do $$
begin
  begin
    insert into training.training_set_items (version_id, problem_id, item_type, sort_order)
    select '00000000-0000-0000-0000-000000004101'::uuid, p.id, 'required', 99
    from training.problems p
    where p.external_id = 'P1002';
    raise exception 'T-11: 已发布版本不可变失败：可向 published 版本 INSERT 题目';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-11 正例：草稿版本仍可编辑（INSERT 分组 + 题目）
do $$
declare
  v_version uuid;
  v_section uuid;
begin
  select v.id into v_version
  from training.training_set_versions v
  where v.training_set_id = '00000000-0000-0000-0000-000000004002'
    and v.status = 'draft'
  limit 1;

  insert into training.training_set_sections (version_id, title, sort_order)
  values (v_version, '草稿分组', 5)
  returning id into v_section;

  insert into training.training_set_items (version_id, section_id, problem_id, item_type, sort_order)
  select v_version, v_section, p.id, 'required', 5
  from training.problems p
  where p.external_id = 'P1002';

  if v_section is null then
    raise exception 'T-11: 草稿版本编辑失败：无法写入分组';
  end if;
end
$$;

do $$
begin
  if not ((
    select count(*)
    from training.training_set_items i
    join training.training_set_sections s on s.id = i.section_id
    where s.title = '草稿分组' and i.version_id = s.version_id
  ) = 1) then
    raise exception 'T-11: 草稿版本编辑失败：分组内题目未写入';
  end if;
end
$$;

-- 学生不能写入题库（机构角色不足）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);

do $$
begin
  begin
    insert into training.problems (platform_id, external_id, title, url, created_by)
    select id, 'P9999', '非法录入', 'https://www.luogu.com.cn/problem/P9999',
           '00000000-0000-0000-0000-000000000005'
    from training.oj_platforms where key = 'luogu';
    raise exception 'T-08: 越权失败：学生可以写入 problems';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

do $$
begin
  begin
    insert into training.tags (kind, name, slug)
    values ('algorithm', '非法标签', 'illegal-tag');
    raise exception 'T-08: 越权失败：学生可以写入 tags';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

do $$
begin
  if not ((select count(*) from training.problems) >= 3) then
    raise exception 'T-08: 题库共享读取失败：登录学生应能读统一题库';
  end if;
end
$$;

reset role;
