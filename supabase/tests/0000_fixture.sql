-- supabase/tests/0000_fixture.sql
-- 测试固定装置（fixture）：仅用于 RLS 安全断言。
--
-- 身份（固定 UUID，便于断言引用）：
--   admin   ...0001  平台管理员
--   owner_a ...0002  A 机构 owner
--   coach_a ...0003  A 机构教练（class_a1 instructor）
--   assist_a...0004  A 机构助教（class_a1 assistant）
--   stu_a1  ...0005  A 机构学生（class_a1 + class_a2 → 多班去重场景）
--   stu_a2  ...0006  A 机构学生（class_a1）
--   owner_b ...0007  B 机构 owner
--   coach_b ...0008  B 机构教练（class_b1 instructor）
--   stu_b1  ...0009  B 机构学生（class_b1）
--
-- 注意：本文件以 postgres 身份执行（引导数据），断言文件以 authenticated 身份执行。

do $$
declare
  v_admin uuid := '00000000-0000-0000-0000-000000000001';
  v_owner_a uuid := '00000000-0000-0000-0000-000000000002';
  v_coach_a uuid := '00000000-0000-0000-0000-000000000003';
  v_assist_a uuid := '00000000-0000-0000-0000-000000000004';
  v_stu_a1 uuid := '00000000-0000-0000-0000-000000000005';
  v_stu_a2 uuid := '00000000-0000-0000-0000-000000000006';
  v_owner_b uuid := '00000000-0000-0000-0000-000000000007';
  v_coach_b uuid := '00000000-0000-0000-0000-000000000008';
  v_stu_b1 uuid := '00000000-0000-0000-0000-000000000009';
  v_new_user uuid := '00000000-0000-0000-0000-000000000010';

  v_org_a uuid := '00000000-0000-0000-0000-000000001001';
  v_org_b uuid := '00000000-0000-0000-0000-000000001002';
  v_class_a1 uuid := '00000000-0000-0000-0000-000000002001';
  v_class_a2 uuid := '00000000-0000-0000-0000-000000002002';
  v_class_b1 uuid := '00000000-0000-0000-0000-000000002003';

  v_p1 uuid := '00000000-0000-0000-0000-000000003001';
  v_p2 uuid := '00000000-0000-0000-0000-000000003002';
  v_p3 uuid := '00000000-0000-0000-0000-000000003003';

  v_set_private uuid := '00000000-0000-0000-0000-000000004001';
  v_set_team uuid := '00000000-0000-0000-0000-000000004002';
  v_set_public uuid := '00000000-0000-0000-0000-000000004003';
  v_version_public uuid := '00000000-0000-0000-0000-000000004101';

  v_luogu uuid;
  v_asg_multi uuid;
  v_asg_b uuid;
  v_asg_contest uuid;
  v_item uuid;
  v_item_b uuid;
begin
  /* ------------------------------ 用户 ---------------------------------- */
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_admin, 'admin@test.local', '{"display_name":"平台管理员"}'::jsonb),
    (v_owner_a, 'owner_a@test.local', '{"display_name":"A机构Owner"}'::jsonb),
    (v_coach_a, 'coach_a@test.local', '{"display_name":"A机构教练"}'::jsonb),
    (v_assist_a, 'assist_a@test.local', '{"display_name":"A机构助教"}'::jsonb),
    (v_stu_a1, 'stu_a1@test.local', '{"display_name":"A学生一"}'::jsonb),
    (v_stu_a2, 'stu_a2@test.local', '{"display_name":"A学生二"}'::jsonb),
    (v_owner_b, 'owner_b@test.local', '{"display_name":"B机构Owner"}'::jsonb),
    (v_coach_b, 'coach_b@test.local', '{"display_name":"B机构教练"}'::jsonb),
    (v_stu_b1, 'stu_b1@test.local', '{"display_name":"B学生一"}'::jsonb),
    (v_new_user, 'new_user@test.local', '{"display_name":"待邀请学生"}'::jsonb)
  on conflict (id) do nothing;

  insert into public.platform_roles (user_id, role, note)
  values (v_admin, 'platform_admin', 'fixture bootstrap')
  on conflict (user_id, role) do nothing;

  /* ------------------------ 机构 / 成员 / 班级 -------------------------- */
  insert into public.organizations (id, slug, name, created_by) values
    (v_org_a, 'org-a', 'A 机构', v_owner_a),
    (v_org_b, 'org-b', 'B 机构', v_owner_b)
  on conflict (id) do nothing;

  insert into public.organization_members (org_id, user_id, role, status) values
    (v_org_a, v_owner_a, 'owner', 'active'),
    (v_org_a, v_coach_a, 'coach', 'active'),
    (v_org_a, v_assist_a, 'assistant', 'active'),
    (v_org_a, v_stu_a1, 'student', 'active'),
    (v_org_a, v_stu_a2, 'student', 'active'),
    (v_org_b, v_owner_b, 'owner', 'active'),
    (v_org_b, v_coach_b, 'coach', 'active'),
    (v_org_b, v_stu_b1, 'student', 'active')
  on conflict (org_id, user_id) do nothing;

  insert into public.classes (id, org_id, name, code, created_by) values
    (v_class_a1, v_org_a, 'A-1 班', 'A1', v_coach_a),
    (v_class_a2, v_org_a, 'A-2 班', 'A2', v_coach_a),
    (v_class_b1, v_org_b, 'B-1 班', 'B1', v_coach_b)
  on conflict (id) do nothing;

  insert into public.class_members (class_id, user_id, role, status) values
    (v_class_a1, v_coach_a, 'instructor', 'active'),
    (v_class_a1, v_assist_a, 'assistant', 'active'),
    (v_class_a1, v_stu_a1, 'student', 'active'),
    (v_class_a1, v_stu_a2, 'student', 'active'),
    (v_class_a2, v_stu_a1, 'student', 'active'),
    (v_class_b1, v_coach_b, 'instructor', 'active'),
    (v_class_b1, v_stu_b1, 'student', 'active')
  on conflict (class_id, user_id) do nothing;

  /* ------------------------------ 题库 ---------------------------------- */
  select id into v_luogu from training.oj_platforms where key = 'luogu';

  insert into training.problems (
    id, platform_id, external_id, title, url, difficulty_original, difficulty_internal, created_by
  ) values
    (v_p1, v_luogu, 'P1001', 'A+B Problem', 'https://www.luogu.com.cn/problem/P1001', '入门', 1, v_coach_a),
    (v_p2, v_luogu, 'P1002', '过河卒', 'https://www.luogu.com.cn/problem/P1002', '普及-', 3, v_coach_a),
    (v_p3, v_luogu, 'P1003', '铺地毯', 'https://www.luogu.com.cn/problem/P1003', '普及-', 3, v_coach_b)
  on conflict (id) do nothing;

  /* -------------------------- 题单与公开市场 ---------------------------- */
  insert into training.training_sets (id, org_id, owner_id, title, description, visibility) values
    (v_set_private, v_org_a, v_owner_a, 'A 私有题单', 'fixture private', 'private'),
    (v_set_team, v_org_a, v_owner_a, 'A 团队题单', 'fixture team', 'team'),
    (v_set_public, v_org_a, v_owner_a, 'A 公开题单', 'fixture public', 'public')
  on conflict (id) do nothing;

  insert into training.training_set_versions (
    id, training_set_id, version_no, status, title_snapshot, created_by, published_at, checksum
  ) values
    (gen_random_uuid(), v_set_private, 1, 'draft', 'A 私有题单 v1', v_owner_a, null, null),
    (gen_random_uuid(), v_set_team, 1, 'draft', 'A 团队题单 v1', v_owner_a, null, null),
    (v_version_public, v_set_public, 1, 'draft', 'A 公开题单 v1', v_owner_a, null, null)
  on conflict (id) do nothing;

  insert into training.training_set_sections (id, version_id, title, sort_order)
  values (gen_random_uuid(), v_version_public, '入门', 0)
  on conflict do nothing;

  insert into training.training_set_items (id, version_id, section_id, problem_id, item_type, sort_order)
  select gen_random_uuid(), v_version_public, s.id, v_p1, 'required', 0
  from training.training_set_sections s
  where s.version_id = v_version_public and s.sort_order = 0
  on conflict do nothing;

  -- 先以 draft 写入 sections/items，再冻结为 published（0111 的 INSERT 守卫只允许写 draft 版本）
  update training.training_set_versions
  set status = 'published',
      published_at = now(),
      checksum = 'fixture-checksum'
  where id = v_version_public
    and status = 'draft';

  -- 上架审核守卫要求「平台审核人」身份：fixture 以平台管理员 JWT 身份写入 approved
  perform set_config('request.jwt.claim.sub', v_admin::text, false);

  insert into training.training_set_publications (
    id, training_set_id, version_id, slug, title, summary, category, license,
    status, submitted_at, reviewed_by, reviewed_at
  ) values (
    gen_random_uuid(), v_set_public, v_version_public, 'open-training-set', 'A 公开题单',
    'fixture 已审核公开题单', '入门', 'cc-by-4.0', 'approved', now(), v_admin, now()
  )
  on conflict (id) do nothing;

  /* ---------------------- 任务（走 RPC，覆盖去重逻辑） ------------------ */
  perform set_config('request.jwt.claim.sub', v_coach_a::text, false);

  v_asg_multi := training.create_assignment(jsonb_build_object(
    'org_id', v_org_a::text,
    'title', 'A机构多班训练',
    'description', 'fixture：多班去重',
    'assignment_type', 'daily_training',
    'start_at', (now() - interval '1 day')::text,
    'due_at', (now() + interval '7 days')::text,
    'targets', jsonb_build_array(
      jsonb_build_object('target_type', 'class', 'class_id', v_class_a1::text),
      jsonb_build_object('target_type', 'class', 'class_id', v_class_a2::text)
    ),
    'sections', jsonb_build_array(jsonb_build_object('title', '基础训练', 'sort_order', 0)),
    'items', jsonb_build_array(
      jsonb_build_object('problem_id', v_p1::text, 'section_title', '基础训练', 'item_type', 'required', 'sort_order', 0),
      jsonb_build_object('problem_id', v_p2::text, 'section_title', '基础训练', 'item_type', 'required', 'sort_order', 1)
    ),
    'idempotency_key', 'fixture-multi-class'
  ));
  perform training.publish_assignment(v_asg_multi);

  v_asg_contest := training.create_assignment(jsonb_build_object(
    'org_id', v_org_a::text,
    'title', 'A机构模拟赛',
    'assignment_type', 'contest',
    'start_at', (now() - interval '2 hours')::text,
    'due_at', (now() + interval '1 day')::text,
    'targets', jsonb_build_array(
      jsonb_build_object('target_type', 'student', 'student_id', v_stu_a1::text)
    ),
    'items', jsonb_build_array(
      jsonb_build_object('problem_id', v_p1::text, 'item_type', 'required', 'sort_order', 0, 'points', 100)
    )
  ));
  perform training.publish_assignment(v_asg_contest);

  perform set_config('request.jwt.claim.sub', v_coach_b::text, false);

  v_asg_b := training.create_assignment(jsonb_build_object(
    'org_id', v_org_b::text,
    'title', 'B机构任务',
    'description', 'fixture：跨机构隔离',
    'assignment_type', 'daily_training',
    'due_at', (now() + interval '3 days')::text,
    'targets', jsonb_build_array(
      jsonb_build_object('target_type', 'student', 'student_id', v_stu_b1::text)
    ),
    'items', jsonb_build_array(
      jsonb_build_object('problem_id', v_p3::text, 'item_type', 'required', 'sort_order', 0)
    )
  ));
  perform training.publish_assignment(v_asg_b);

  /* ---------------------------- 模拟赛数据 ------------------------------ */
  insert into training.contest_configs (
    assignment_id, duration_seconds, scoring_mode, penalty_seconds,
    scoreboard_visibility, freeze_seconds
  ) values (v_asg_contest, 7200, 'ioi', 1200, 'hidden', 0)
  on conflict (assignment_id) do nothing;

  insert into training.contest_score_events (
    assignment_id, student_id, event_type, score_delta, reason, created_by
  )
  select v_asg_contest, v_stu_a1, 'score', 100, 'fixture score', v_coach_a
  where not exists (
    select 1 from training.contest_score_events e
    where e.assignment_id = v_asg_contest and e.student_id = v_stu_a1
  );

  /* ------------------------------ 提交 ---------------------------------- */
  select ai.id into v_item
  from training.assignment_items ai
  where ai.assignment_id = v_asg_multi
  order by ai.sort_order
  limit 1;

  insert into training.student_submissions (
    id, org_id, assignment_id, assignment_item_id, student_id, problem_id,
    submission_url, self_reported_result, status
  )
  select '00000000-0000-0000-0000-000000006001'::uuid, v_org_a, v_asg_multi, v_item, v_stu_a2, ai.problem_id,
         'https://www.luogu.com.cn/problem/P1001', 'accepted', 'pending_review'
  from training.assignment_items ai
  where ai.id = v_item
    and not exists (
      select 1 from training.student_submissions s
      where s.id = '00000000-0000-0000-0000-000000006001'
    );

  select ai.id into v_item_b
  from training.assignment_items ai
  where ai.assignment_id = v_asg_b
  order by ai.sort_order
  limit 1;

  insert into training.student_submissions (
    id, org_id, assignment_id, assignment_item_id, student_id, problem_id,
    submission_url, self_reported_result, status
  )
  select '00000000-0000-0000-0000-000000006002'::uuid, v_org_b, v_asg_b, v_item_b, v_stu_b1, ai.problem_id,
         'https://www.luogu.com.cn/problem/P1003', 'accepted', 'pending_review'
  from training.assignment_items ai
  where ai.id = v_item_b
    and not exists (
      select 1 from training.student_submissions s
      where s.id = '00000000-0000-0000-0000-000000006002'
    );

  /* ------------------------------ 通知 ---------------------------------- */
  insert into training.notifications (user_id, org_id, type, title, body, link_url)
  select v_stu_a1, v_org_a, 'system', '学生一的通知', 'fixture', null
  where not exists (
    select 1 from training.notifications n
    where n.user_id = v_stu_a1 and n.title = '学生一的通知'
  );

  insert into training.notifications (user_id, org_id, type, title, body, link_url)
  select v_stu_a2, v_org_a, 'system', '学生二的通知', 'fixture', null
  where not exists (
    select 1 from training.notifications n
    where n.user_id = v_stu_a2 and n.title = '学生二的通知'
  );

  perform set_config('request.jwt.claim.sub', '', false);
end
$$;
