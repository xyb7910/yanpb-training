-- 0200_assignment_flow_rls.test.sql
-- 覆盖：T-10 多班接收人去重、T-03 学生越权读、T-04 学生伪造成绩、T-05 教练越权审核、通知已读。

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

-- T-10：同一学生被两个班级目标命中 → 接收人 1 行
do $$
begin
  if not ((
    select count(*)
    from training.assignment_recipients ar
    join training.assignments a on a.id = ar.assignment_id
    where a.title = 'A机构多班训练'
      and ar.student_id = '00000000-0000-0000-0000-000000000005'
  ) = 1) then
    raise exception 'T-10: 多班去重失败：同一学生存在多条接收记录';
  end if;
end
$$;

-- T-10：多来源追溯 → 该学生 2 条来源（class_a1 + class_a2）
do $$
begin
  if not ((
    select count(*)
    from training.assignment_recipient_sources s
    join training.assignment_recipients ar on ar.id = s.recipient_id
    join training.assignments a on a.id = ar.assignment_id
    where a.title = 'A机构多班训练'
      and ar.student_id = '00000000-0000-0000-0000-000000000005'
  ) = 2) then
    raise exception 'T-10: 多来源追溯失败：同一学生应保留 2 条班级来源';
  end if;
end
$$;

do $$
begin
  if not ((
    select count(*)
    from training.assignment_recipients ar
    join training.assignments a on a.id = ar.assignment_id
    where a.title = 'A机构多班训练'
  ) = 2) then
    raise exception 'T-10: 接收人总数错误：A1+A2 班去重后应为 2 人';
  end if;
end
$$;

do $$
begin
  if not ((
    select count(*)
    from training.assignment_targets t
    join training.assignments a on a.id = t.assignment_id
    where a.title = 'A机构多班训练' and t.target_type = 'class'
  ) = 2) then
    raise exception 'T-10: 目标快照数量错误：应为 2 个班级目标';
  end if;
end
$$;

-- 学生 stu_a1：只能看到自己的接收记录，看不到同班他人提交
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);

do $$
begin
  if not ((select count(*) from training.student_submissions
           where student_id = '00000000-0000-0000-0000-000000000006') = 0) then
    raise exception 'T-03: 学生越权读取：读到了同班他人的提交';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.assignments
           where title = 'B机构任务') = 0) then
    raise exception 'T-03: 学生越权读取：读到了他机构任务';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.student_task_progress
           where student_id = '00000000-0000-0000-0000-000000000006') = 0) then
    raise exception 'T-03: 学生越权读取：读到了他人任务进度';
  end if;
end
$$;

-- T-04：学生直接 UPDATE status='verified' 必须被拒绝
do $$
begin
  begin
    update training.student_submissions
    set status = 'verified'
    where student_id = '00000000-0000-0000-0000-000000000005';
    raise exception 'T-04: 伪造成绩失败：学生可以 UPDATE 提交状态';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-04：学生 INSERT 带 verified 的提交必须被拒绝
do $$
begin
  begin
    insert into training.student_submissions (
      org_id, assignment_id, assignment_item_id, student_id, problem_id,
      submission_url, self_reported_result, status
    )
    select ai.org_id_placeholder, ai.assignment_id, ai.id, ai.student_id_placeholder,
           ai.problem_id, 'https://www.luogu.com.cn/problem/P1001', 'accepted', 'verified'
    from (
      select a.org_id as org_id_placeholder, ai.assignment_id, ai.id,
             '00000000-0000-0000-0000-000000000005'::uuid as student_id_placeholder,
             ai.problem_id
      from training.assignment_items ai
      join training.assignments a on a.id = ai.assignment_id
      where a.title = 'A机构多班训练'
      limit 1
    ) ai;
    raise exception 'T-04: 伪造成绩失败：学生可以插入 verified 提交';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-05：B 机构教练审核 A 机构提交必须被拒绝
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);

do $$
begin
  begin
    perform training.review_submission(
      '00000000-0000-0000-0000-000000006001',
      'verified_accepted',
      100,
      '越权审核'
    );
    raise exception 'T-05: 教练越权审核失败：B 机构教练审核了 A 机构提交';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- T-05 正例：A 机构教练可以审核本机构提交，且审核记录追加成功
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
declare
  v_review uuid;
begin
  v_review := training.review_submission(
    '00000000-0000-0000-0000-000000006001',
    'verified_accepted',
    100,
    '审核通过'
  );

  if v_review is null then
    raise exception 'T-05: 授权教练审核失败：本机构教练无法审核提交';
  end if;
end
$$;

do $$
begin
  if not ((select count(*) from training.coach_reviews) >= 1) then
    raise exception 'T-05: 审核记录未追加';
  end if;
end
$$;

-- 通知已读：仅本人可标记，且幂等
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', false);

do $$
declare
  v_notification uuid;
begin
  select n.id into v_notification
  from training.notifications n
  where n.user_id = '00000000-0000-0000-0000-000000000005'
  limit 1;

  perform training.mark_notification_read(v_notification);
  perform training.mark_notification_read(v_notification);
end
$$;

do $$
begin
  if not ((select count(*) from training.notifications
           where user_id = '00000000-0000-0000-0000-000000000005'
             and read_at is not null) >= 1) then
    raise exception 'T-13: 通知已读失败：mark_notification_read 未生效';
  end if;
end
$$;

reset role;
