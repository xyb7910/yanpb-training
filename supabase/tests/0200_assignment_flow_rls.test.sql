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

/* ------------------- 任务归档 RPC（0210） --------------------------------- */
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
declare
  v_id uuid;
begin
  v_id := training.create_assignment(jsonb_build_object(
    'org_id', '00000000-0000-0000-0000-000000001001',
    'title', 'A机构待归档任务',
    'assignment_type', 'daily_training',
    'targets', jsonb_build_array(
      jsonb_build_object('target_type', 'student', 'student_id', '00000000-0000-0000-0000-000000000005')
    ),
    'items', jsonb_build_array(
      jsonb_build_object('problem_id', '00000000-0000-0000-0000-000000003002', 'item_type', 'required', 'sort_order', 0)
    )
  ));

  perform set_config('test.archive_id', v_id::text, false);
end
$$;

-- EXECUTE 授权验证：authenticated 可直接执行 can_manage_assignment / has_org_role
do $$
begin
  if not (app_private.can_manage_assignment(current_setting('test.archive_id')::uuid)) then
    raise exception 'T-06: can_manage_assignment 未授予 authenticated 或判定错误';
  end if;
  if not (app_private.has_org_role('00000000-0000-0000-0000-000000001001', array['coach'])) then
    raise exception 'T-06: has_org_role 未授予 authenticated 或判定错误';
  end if;
end
$$;

-- 越权归档（B 机构教练）被拒绝
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);

do $$
begin
  begin
    perform training.archive_assignment(current_setting('test.archive_id')::uuid);
    raise exception 'T-06: 越权失败：B 机构教练可以归档 A 机构任务';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

-- 已发布任务不能直接归档（需先 close）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);

do $$
declare
  v_published uuid;
begin
  select a.id into v_published from training.assignments a where a.title = 'A机构多班训练';

  begin
    perform training.archive_assignment(v_published);
    raise exception 'T-06: 已发布任务可被直接归档（应先 close）';
  exception
    when invalid_parameter_value then null;
  end;
end
$$;

-- 草稿任务归档成功 + 幂等
do $$
begin
  perform training.archive_assignment(current_setting('test.archive_id')::uuid);
  perform training.archive_assignment(current_setting('test.archive_id')::uuid);
end
$$;

do $$
begin
  if not ((select count(*) from training.assignments
           where id = current_setting('test.archive_id')::uuid
             and status = 'archived') = 1) then
    raise exception 'T-06: archive_assignment 未把任务置为 archived';
  end if;
end
$$;

-- 审计留痕（机构 owner/admin 可见；教练无审计读权限，故切换到 owner_a）
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);

do $$
begin
  if not (exists (
    select 1 from training.audit_logs
    where action = 'assignment.archived'
      and object_id = current_setting('test.archive_id')::uuid
  )) then
    raise exception 'T-06: archive_assignment 未写审计';
  end if;
end
$$;

reset role;
