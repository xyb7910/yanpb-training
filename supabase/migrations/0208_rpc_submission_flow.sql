-- 0208_rpc_submission_flow.sql
-- 阶段：Phase 3 — 提交登记 / 审核 / 进度重算
-- 依赖：0202 / 0204 / 0206
--
-- 安全要点：
--   * register_submission：仅任务接收人可写；任务必须 published；逾期按 allow_late/late_until_at 判定；
--     URL 必须命中该题平台 allowed_hosts（防 SSRF）；同凭证重复登记返回既有记录（幂等）；
--     status 恒为 pending_review（学生无法伪造 verified）；
--   * review_submission：can_review_submission 判定；只追加 coach_reviews；更新提交指针/状态；
--     新 verified 提交会把同一题旧的 verified 提交置为 superseded；写审计 + 通知；
--   * recalculate_progress：由 student_submissions 上的触发器调用，客户端无写权限。

/* --------------------------- 进度重算 ------------------------------------ */

create or replace function app_private.recalculate_progress(
  p_assignment_id uuid,
  p_student_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_accepted integer;
  v_pending integer;
  v_ratio numeric(5, 4);
  v_last timestamptz;
begin
  select count(*) into v_total
  from training.assignment_items
  where assignment_id = p_assignment_id;

  select count(distinct s.assignment_item_id) into v_accepted
  from training.student_submissions s
  where s.assignment_id = p_assignment_id
    and s.student_id = p_student_id
    and s.status = 'verified';

  select count(distinct s.assignment_item_id) into v_pending
  from training.student_submissions s
  where s.assignment_id = p_assignment_id
    and s.student_id = p_student_id
    and s.status = 'pending_review';

  select max(s.created_at) into v_last
  from training.student_submissions s
  where s.assignment_id = p_assignment_id
    and s.student_id = p_student_id;

  v_ratio := case
    when v_total > 0 then least(round(v_accepted::numeric / v_total, 4), 1)
    else 0
  end;

  insert into training.student_task_progress (
    assignment_id, student_id, items_total, items_accepted, items_pending_review,
    completion_ratio, last_submission_at
  )
  values (
    p_assignment_id, p_student_id, v_total, v_accepted, v_pending, v_ratio, v_last
  )
  on conflict (assignment_id, student_id) do update
    set items_total = excluded.items_total,
        items_accepted = excluded.items_accepted,
        items_pending_review = excluded.items_pending_review,
        completion_ratio = excluded.completion_ratio,
        last_submission_at = excluded.last_submission_at,
        updated_at = now();

  update training.assignment_recipients ar
  set status = case when v_ratio >= 1 then 'completed' else 'in_progress' end,
      completed_at = case when v_ratio >= 1 then coalesce(ar.completed_at, now()) else null end
  where ar.assignment_id = p_assignment_id
    and ar.student_id = p_student_id
    and ar.status <> 'exempt';
end
$$;

revoke all on function app_private.recalculate_progress(uuid, uuid) from public, anon, authenticated;

create or replace function app_private.trg_recalculate_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.recalculate_progress(new.assignment_id, new.student_id);
  return new;
end
$$;

revoke all on function app_private.trg_recalculate_progress() from public, anon, authenticated;

create trigger student_submissions_recalc_progress
after insert or update of status on training.student_submissions
for each row execute function app_private.trg_recalculate_progress();

/* --------------------------- 提交登记 RPC -------------------------------- */

create or replace function training.register_submission(
  p_assignment_id uuid,
  p_item_id uuid,
  p_url text,
  p_result text,
  p_external_id text default null,
  p_submitted_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_assignment training.assignments%rowtype;
  v_problem_id uuid;
  v_org_id uuid;
  v_hosts text[];
  v_host text;
  v_host_key text;
  v_submitted_at timestamptz;
  v_existing uuid;
  v_id uuid;
  v_url text := btrim(coalesce(p_url, ''));
begin
  if v_url !~* '^https?://' then
    raise exception '提交链接格式不合法（必须为 http/https URL）' using errcode = '22023';
  end if;
  if p_result not in ('accepted', 'partial', 'wrong_answer', 'not_submitted') then
    raise exception '自报结果不合法' using errcode = '22023';
  end if;
  if p_external_id is not null and char_length(p_external_id) > 80 then
    raise exception '提交编号不能超过 80 个字符' using errcode = '22023';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = p_assignment_id;

  if not found then
    raise exception '任务不存在' using errcode = '22023';
  end if;
  if not app_private.is_assignment_recipient(p_assignment_id) then
    raise exception '你不是该任务的接收人，不能登记提交' using errcode = '42501';
  end if;
  if v_assignment.status <> 'published' then
    raise exception '任务未开放提交或已关闭' using errcode = '42501';
  end if;

  v_submitted_at := coalesce(p_submitted_at, now());
  if v_assignment.due_at is not null and v_submitted_at > v_assignment.due_at then
    if not v_assignment.allow_late then
      raise exception '已超过截止时间且该任务不允许逾期提交' using errcode = '42501';
    elsif v_assignment.late_until_at is not null and v_submitted_at > v_assignment.late_until_at then
      raise exception '已超过逾期提交期限' using errcode = '42501';
    end if;
  end if;

  select ai.problem_id into v_problem_id
  from training.assignment_items ai
  where ai.id = p_item_id and ai.assignment_id = p_assignment_id;
  if v_problem_id is null then
    raise exception '题目不属于该任务' using errcode = '22023';
  end if;

  -- URL 域名白名单（防 SSRF / 伪造 OJ 链接）
  select op.allowed_hosts into v_hosts
  from training.assignment_items ai
  join training.problems p on p.id = ai.problem_id
  join training.oj_platforms op on op.id = p.platform_id
  where ai.id = p_item_id;

  v_host_key := split_part(split_part(v_url, '://', 2), '/', 1);
  v_host := lower(split_part(v_host_key, ':', 1));

  if array_length(v_hosts, 1) is not null and not (v_host = any (v_hosts)) then
    raise exception '提交链接域名 % 不在该 OJ 平台允许列表内', v_host using errcode = '22023';
  end if;

  -- 同一凭证重复登记：返回既有记录（幂等）
  select s.id into v_existing
  from training.student_submissions s
  where s.assignment_item_id = p_item_id
    and s.student_id = v_uid
    and s.submission_url = v_url;
  if v_existing is not null then
    return v_existing;
  end if;

  v_org_id := v_assignment.org_id;

  insert into training.student_submissions (
    org_id, assignment_id, assignment_item_id, student_id, problem_id,
    submission_url, submission_external_id, self_reported_result, submitted_at
  )
  values (
    v_org_id, p_assignment_id, p_item_id, v_uid, v_problem_id,
    v_url, p_external_id, p_result, v_submitted_at
  )
  returning id into v_id;

  perform app_private.write_audit(
    v_org_id,
    'submission.registered',
    'student_submissions',
    v_id,
    null,
    jsonb_build_object(
      'assignment_id', p_assignment_id,
      'assignment_item_id', p_item_id,
      'self_reported_result', p_result
    )
  );

  return v_id;
end
$$;

/* ----------------------------- 审核 RPC ---------------------------------- */

create or replace function training.review_submission(
  p_submission_id uuid,
  p_decision text,
  p_score numeric default null,
  p_comment text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_submission training.student_submissions%rowtype;
  v_assignment training.assignments%rowtype;
  v_review_id uuid;
  v_new_status text;
  v_superseded integer := 0;
begin
  if p_decision not in ('verified_accepted', 'verified_partial', 'rejected') then
    raise exception '审核结论不合法' using errcode = '22023';
  end if;
  if p_comment is not null and char_length(p_comment) > 1000 then
    raise exception '审核评语不能超过 1000 个字符' using errcode = '22023';
  end if;
  if p_score is not null and (p_score < 0 or p_score > 9999) then
    raise exception '分数超出允许范围' using errcode = '22023';
  end if;

  select s.* into v_submission
  from training.student_submissions s
  where s.id = p_submission_id;
  if not found then
    raise exception '提交不存在' using errcode = '22023';
  end if;
  if v_submission.status = 'superseded' then
    raise exception '该提交已被更新的提交替代' using errcode = '22023';
  end if;
  if not app_private.can_review_submission(p_submission_id) then
    raise exception '没有权限审核该提交' using errcode = '42501';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = v_submission.assignment_id;

  -- 审核记录只追加
  insert into training.coach_reviews (submission_id, reviewer_id, decision, score, comment)
  values (p_submission_id, v_uid, p_decision, p_score, p_comment)
  returning id into v_review_id;

  v_new_status := case when p_decision = 'rejected' then 'rejected' else 'verified' end;

  update training.student_submissions
  set status = v_new_status,
      current_review_id = v_review_id
  where id = p_submission_id;

  -- 新 verified 提交生效时，同一题旧的 verified 提交置为 superseded（历史保留）
  if v_new_status = 'verified' then
    update training.student_submissions
    set status = 'superseded'
    where assignment_item_id = v_submission.assignment_item_id
      and student_id = v_submission.student_id
      and id <> p_submission_id
      and status = 'verified';
    get diagnostics v_superseded = row_count;
  end if;

  perform app_private.enqueue_notification(
    v_submission.student_id,
    v_assignment.org_id,
    'submission_reviewed',
    '训练任务审核结果',
    '「' || v_assignment.title || '」的提交已审核：' || p_decision,
    null
  );

  perform app_private.write_audit(
    v_assignment.org_id,
    'submission.reviewed',
    'coach_reviews',
    v_review_id,
    jsonb_build_object('submission_status', v_submission.status),
    jsonb_build_object(
      'decision', p_decision,
      'score', p_score,
      'submission_id', p_submission_id,
      'superseded', v_superseded
    )
  );

  return v_review_id;
end
$$;

revoke all on function training.register_submission(uuid, uuid, text, text, text, timestamptz) from public, anon;
revoke all on function training.review_submission(uuid, text, numeric, text) from public, anon;

grant execute on function training.register_submission(uuid, uuid, text, text, text, timestamptz)
  to authenticated, service_role;
grant execute on function training.review_submission(uuid, text, numeric, text)
  to authenticated, service_role;
