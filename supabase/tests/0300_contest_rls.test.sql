-- 0300_contest_rls.test.sql
-- 覆盖：T-16 榜单可见性（hidden）、成绩事件只追加、学生不能确认成绩、确认后不可重复确认。

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);

-- hidden 榜单：学生不可见成绩事件
do $$
begin
  if not ((select count(*) from training.contest_score_events) = 0) then
    raise exception 'T-16: 榜单可见性失败：hidden 榜单对学生可见';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.contest_configs) = 0) then
    raise exception 'T-16: 榜单可见性失败：hidden 比赛配置对学生可见';
  end if;
end
$$;

-- 学生不能写入成绩事件（只追加 + 无 INSERT 授权）
do $$
begin
  begin
    insert into training.contest_score_events (assignment_id, student_id, event_type, score_delta)
    select a.id, '00000000-0000-0000-0000-000000000005', 'adjust', 999
    from training.assignments a
    where a.title = 'A机构模拟赛';
    raise exception 'T-16: 成绩越权失败：学生可以 INSERT contest_score_events';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 学生不能确认成绩
do $$
declare
  v_assignment uuid;
begin
  select a.id into v_assignment from training.assignments a where a.title = 'A机构模拟赛';

  begin
    perform training.confirm_contest_score(v_assignment);
    raise exception 'T-16: 越权失败：学生可以确认比赛成绩';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 学生不能改成绩事件
do $$
begin
  begin
    update training.contest_score_events set score_delta = 999 where true;
    raise exception 'T-16: 只追加失败：学生可以 UPDATE contest_score_events';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 教练可见 hidden 榜单（授权范围）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
begin
  if not ((select count(*) from training.contest_score_events) >= 1) then
    raise exception 'T-16: 榜单可见性失败：教练看不到 hidden 榜单';
  end if;
end
$$;

-- 教练确认成绩成功
do $$
declare
  v_assignment uuid;
begin
  select a.id into v_assignment from training.assignments a where a.title = 'A机构模拟赛';
  perform training.confirm_contest_score(v_assignment);
end
$$;

do $$
begin
  if not (exists (
    select 1 from training.contest_configs c
    join training.assignments a on a.id = c.assignment_id
    where a.title = 'A机构模拟赛' and c.score_confirmed_at is not null
  )) then
    raise exception 'T-16: 成绩确认失败：score_confirmed_at 未写入';
  end if;
end
$$;

-- 重复确认必须被拒绝
do $$
declare
  v_assignment uuid;
begin
  select a.id into v_assignment from training.assignments a where a.title = 'A机构模拟赛';

  begin
    perform training.confirm_contest_score(v_assignment);
    raise exception 'T-16: 重复确认失败：成绩可以重复确认';
  exception
    when invalid_parameter_value then null;
  end;
end
$$;

reset role;
