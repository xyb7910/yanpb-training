-- 0207_rpc_create_assignment.sql
-- 阶段：Phase 3 — 创建训练任务 RPC（targets → 接收人去重 → 多来源 → 题目快照 → 进度初始化）
-- 依赖：0201 / 0204 / 0205
--
-- p_payload 结构（jsonb）：
--   {
--     "org_id": uuid,                       -- 必填
--     "title": text,                        -- 必填
--     "description": text,
--     "assignment_type": "daily_training" | "special_training" | "intensive_training" | "contest",
--     "source_training_set_id": uuid,
--     "source_version_id": uuid,            -- 缺省取 source_training_set.latest_version_id
--     "start_at": timestamptz, "due_at": timestamptz,
--     "allow_late": boolean, "late_until_at": timestamptz,
--     "targets": [ {"target_type":"class","class_id":uuid} | {"target_type":"student","student_id":uuid} ],
--     "sections": [ {"title": text, "sort_order": int} ],
--     "items": [ {"problem_id": uuid, "section_title": text, "item_type": text,
--                 "sort_order": int, "points": numeric} ],
--     "idempotency_key": text               -- 可选：同一 draft 重试去重
--   }
--
-- 核心不变式（T-10 多班级去重）：
--   同一学生被多个班级目标命中时，assignment_recipients 只写 1 行，
--   assignment_recipient_sources 保留每个班级来源。

create or replace function training.create_assignment(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_org_id uuid;
  v_title text;
  v_description text;
  v_type text;
  v_source_set uuid;
  v_source_version uuid;
  v_start timestamptz;
  v_due timestamptz;
  v_allow_late boolean;
  v_late_until timestamptz;
  v_idem_key text;
  v_assignment_id uuid;
  v_existing uuid;
  v_org_status text;
  v_target record;
  v_item record;
  v_section record;
  v_class_id uuid;
  v_student uuid;
  v_label text;
  v_member_count integer;
  v_section_id uuid;
  v_section_title text;
  v_problem record;
  v_items_total integer;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'p_payload 必须是 JSON 对象' using errcode = '22023';
  end if;

  v_org_id := nullif(btrim(coalesce(p_payload ->> 'org_id', '')), '')::uuid;
  v_title := nullif(btrim(coalesce(p_payload ->> 'title', '')), '');
  v_description := nullif(btrim(coalesce(p_payload ->> 'description', '')), '');
  v_type := coalesce(nullif(btrim(coalesce(p_payload ->> 'assignment_type', '')), ''), 'daily_training');
  v_source_set := nullif(btrim(coalesce(p_payload ->> 'source_training_set_id', '')), '')::uuid;
  v_source_version := nullif(btrim(coalesce(p_payload ->> 'source_version_id', '')), '')::uuid;
  v_start := nullif(btrim(coalesce(p_payload ->> 'start_at', '')), '')::timestamptz;
  v_due := nullif(btrim(coalesce(p_payload ->> 'due_at', '')), '')::timestamptz;
  v_allow_late := case
    when p_payload ? 'allow_late' then coalesce((p_payload ->> 'allow_late')::boolean, true)
    else true
  end;
  v_late_until := nullif(btrim(coalesce(p_payload ->> 'late_until_at', '')), '')::timestamptz;
  v_idem_key := nullif(btrim(coalesce(p_payload ->> 'idempotency_key', '')), '');

  if v_org_id is null then
    raise exception '缺少 org_id' using errcode = '22023';
  end if;
  if not app_private.has_org_role(v_org_id, array['owner', 'admin', 'coach']) then
    raise exception '没有权限在该机构创建任务' using errcode = '42501';
  end if;

  select o.status into v_org_status from public.organizations o where o.id = v_org_id;
  if v_org_status is null then
    raise exception '机构不存在' using errcode = '22023';
  end if;
  if v_org_status = 'suspended' then
    raise exception '机构已被停用，暂不能创建任务' using errcode = '42501';
  end if;

  if v_title is null then
    raise exception '任务标题不能为空' using errcode = '22023';
  end if;
  if v_type not in ('daily_training', 'special_training', 'intensive_training', 'contest') then
    raise exception '任务类型不合法' using errcode = '22023';
  end if;
  if v_due is not null and v_start is not null and v_due <= v_start then
    raise exception '截止时间必须晚于开始时间' using errcode = '22023';
  end if;
  if v_late_until is not null and v_due is not null and v_late_until < v_due then
    raise exception '逾期截止时间不能早于截止时间' using errcode = '22023';
  end if;

  -- 幂等：同一 actor + idempotency_key 直接返回既有任务
  if v_idem_key is not null then
    select al.object_id into v_existing
    from training.audit_logs al
    where al.action = 'assignment.created'
      and al.actor_id = v_uid
      and al.after_summary ->> 'idempotency_key' = v_idem_key
    order by al.created_at desc
    limit 1;
    if v_existing is not null then
      return v_existing;
    end if;
  end if;

  -- 来源题单/版本校验（必须属于本机构且可读）
  if v_source_set is not null then
    if not exists (
      select 1 from training.training_sets ts
      where ts.id = v_source_set and ts.org_id = v_org_id
    ) then
      raise exception '来源题单不属于该机构' using errcode = '22023';
    end if;
    if not app_private.can_read_training_set(v_source_set) then
      raise exception '没有权限读取来源题单' using errcode = '42501';
    end if;
  end if;
  if v_source_version is not null then
    if not exists (
      select 1
      from training.training_set_versions v
      join training.training_sets ts on ts.id = v.training_set_id
      where v.id = v_source_version and ts.org_id = v_org_id
    ) then
      raise exception '来源版本不属于该机构' using errcode = '22023';
    end if;
  elsif v_source_set is not null then
    select ts.latest_version_id into v_source_version
    from training.training_sets ts
    where ts.id = v_source_set;
  end if;

  insert into training.assignments (
    org_id, created_by, title, description, assignment_type,
    source_training_set_id, source_version_id,
    start_at, due_at, allow_late, late_until_at
  )
  values (
    v_org_id, v_uid, v_title, v_description, v_type,
    v_source_set, v_source_version,
    v_start, v_due, v_allow_late, v_late_until
  )
  returning id into v_assignment_id;

  /* ------------------------------ targets ------------------------------- */
  if p_payload ? 'targets' and jsonb_typeof(p_payload -> 'targets') = 'array' then
    for v_target in select value from jsonb_array_elements(p_payload -> 'targets') loop
      if coalesce(v_target.value ->> 'target_type', '') = 'class' then
        v_class_id := nullif(btrim(coalesce(v_target.value ->> 'class_id', '')), '')::uuid;
        if v_class_id is null then
          raise exception '班级目标缺少 class_id' using errcode = '22023';
        end if;
        if not exists (
          select 1 from public.classes c
          where c.id = v_class_id and c.org_id = v_org_id and c.status = 'active'
        ) then
          raise exception '目标班级不存在或不属于该机构' using errcode = '22023';
        end if;
        select c.name into v_label from public.classes c where c.id = v_class_id;
        select count(*) into v_member_count
        from public.class_members cm
        join public.organization_members m
          on m.org_id = v_org_id and m.user_id = cm.user_id and m.status = 'active'
        where cm.class_id = v_class_id and cm.role = 'student' and cm.status = 'active';

        insert into training.assignment_targets (
          assignment_id, target_type, class_id, target_label, member_count_snapshot
        )
        values (v_assignment_id, 'class', v_class_id, left(v_label, 80), v_member_count);
      elsif coalesce(v_target.value ->> 'target_type', '') = 'student' then
        v_student := nullif(btrim(coalesce(v_target.value ->> 'student_id', '')), '')::uuid;
        if v_student is null then
          raise exception '学生目标缺少 student_id' using errcode = '22023';
        end if;
        if not exists (
          select 1 from public.organization_members m
          where m.org_id = v_org_id and m.user_id = v_student
            and m.status = 'active' and m.role = 'student'
        ) then
          raise exception '目标学生不是该机构的有效学生' using errcode = '22023';
        end if;
        select pr.display_name into v_label from public.profiles pr where pr.id = v_student;
        insert into training.assignment_targets (
          assignment_id, target_type, student_id, target_label
        )
        values (v_assignment_id, 'student', v_student, left(v_label, 80));
      else
        raise exception '目标类型不合法' using errcode = '22023';
      end if;
    end loop;
  end if;

  /* ------------------------- sections / items --------------------------- */
  if p_payload ? 'sections' and jsonb_typeof(p_payload -> 'sections') = 'array' then
    for v_section in select value from jsonb_array_elements(p_payload -> 'sections') loop
      insert into training.assignment_sections (assignment_id, title, sort_order)
      values (
        v_assignment_id,
        left(btrim(coalesce(v_section.value ->> 'title', '')), 60),
        coalesce((v_section.value ->> 'sort_order')::integer, 0)
      );
    end loop;
  end if;

  if p_payload ? 'items'
     and jsonb_typeof(p_payload -> 'items') = 'array'
     and jsonb_array_length(p_payload -> 'items') > 0 then
    for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
      select p.id, p.external_id, p.title, p.url, p.difficulty_original, p.difficulty_internal, op.key
      into v_problem
      from training.problems p
      join training.oj_platforms op on op.id = p.platform_id
      where p.id = nullif(btrim(coalesce(v_item.value ->> 'problem_id', '')), '')::uuid;

      if not found then
        raise exception '题目不存在' using errcode = '22023';
      end if;
      if exists (
        select 1 from training.assignment_items ai
        where ai.assignment_id = v_assignment_id and ai.problem_id = v_problem.id
      ) then
        raise exception '任务中题目重复' using errcode = '22023';
      end if;

      v_section_title := nullif(btrim(coalesce(v_item.value ->> 'section_title', '')), '');
      v_section_id := null;
      if v_section_title is not null then
        select s.id into v_section_id
        from training.assignment_sections s
        where s.assignment_id = v_assignment_id and s.title = left(v_section_title, 60)
        order by s.sort_order
        limit 1;
        if v_section_id is null then
          insert into training.assignment_sections (assignment_id, title, sort_order)
          values (
            v_assignment_id,
            left(v_section_title, 60),
            coalesce((
              select max(s.sort_order) + 1
              from training.assignment_sections s
              where s.assignment_id = v_assignment_id
            ), 0)
          )
          returning id into v_section_id;
        end if;
      end if;

      insert into training.assignment_items (
        assignment_id, section_id, problem_id,
        platform_key_snapshot, external_id_snapshot, title_snapshot, url_snapshot, difficulty_snapshot,
        item_type, sort_order, points
      )
      values (
        v_assignment_id,
        v_section_id,
        v_problem.id,
        v_problem.key,
        v_problem.external_id,
        v_problem.title,
        v_problem.url,
        coalesce(v_problem.difficulty_original, v_problem.difficulty_internal::text),
        coalesce(nullif(btrim(coalesce(v_item.value ->> 'item_type', '')), ''), 'required'),
        coalesce((v_item.value ->> 'sort_order')::integer, 0),
        coalesce((v_item.value ->> 'points')::numeric, 0)
      );
    end loop;
  elsif v_source_version is not null then
    -- 从来源版本复制分组 + 题目快照
    insert into training.assignment_sections (assignment_id, title, sort_order)
    select v_assignment_id, s.title, s.sort_order
    from training.training_set_sections s
    where s.version_id = v_source_version;

    insert into training.assignment_items (
      assignment_id, section_id, problem_id,
      platform_key_snapshot, external_id_snapshot, title_snapshot, url_snapshot, difficulty_snapshot,
      item_type, sort_order, points
    )
    select
      v_assignment_id,
      ns.id,
      i.problem_id,
      op.key,
      p.external_id,
      p.title,
      p.url,
      coalesce(p.difficulty_original, p.difficulty_internal::text),
      i.item_type,
      i.sort_order,
      0
    from training.training_set_items i
    join training.problems p on p.id = i.problem_id
    join training.oj_platforms op on op.id = p.platform_id
    left join training.training_set_sections os on os.id = i.section_id
    left join training.assignment_sections ns
      on ns.assignment_id = v_assignment_id
     and ns.sort_order = os.sort_order
    where i.version_id = v_source_version
    order by i.sort_order;
  else
    raise exception '任务至少需要一道题目（items 或来源版本）' using errcode = '22023';
  end if;

  /* ---------------------- recipients（去重）+ sources ------------------- */
  insert into training.assignment_recipients (assignment_id, student_id)
  select distinct v_assignment_id, cm.user_id
  from training.assignment_targets t
  join public.class_members cm
    on cm.class_id = t.class_id and cm.role = 'student' and cm.status = 'active'
  join public.organization_members m
    on m.org_id = v_org_id and m.user_id = cm.user_id and m.status = 'active'
  where t.assignment_id = v_assignment_id and t.target_type = 'class'
  on conflict (assignment_id, student_id) do nothing;

  insert into training.assignment_recipients (assignment_id, student_id)
  select distinct v_assignment_id, t.student_id
  from training.assignment_targets t
  where t.assignment_id = v_assignment_id and t.target_type = 'student'
  on conflict (assignment_id, student_id) do nothing;

  insert into training.assignment_recipient_sources (recipient_id, source_type, class_id)
  select distinct ar.id, 'class', t.class_id
  from training.assignment_targets t
  join public.class_members cm
    on cm.class_id = t.class_id and cm.role = 'student' and cm.status = 'active'
  join training.assignment_recipients ar
    on ar.assignment_id = v_assignment_id and ar.student_id = cm.user_id
  where t.assignment_id = v_assignment_id and t.target_type = 'class';

  insert into training.assignment_recipient_sources (recipient_id, source_type, class_id)
  select distinct ar.id, 'direct', null::uuid
  from training.assignment_targets t
  join training.assignment_recipients ar
    on ar.assignment_id = v_assignment_id and ar.student_id = t.student_id
  where t.assignment_id = v_assignment_id and t.target_type = 'student';

  /* ------------------------- 进度行初始化 ------------------------------- */
  select count(*) into v_items_total
  from training.assignment_items
  where assignment_id = v_assignment_id;

  insert into training.student_task_progress (assignment_id, student_id, items_total)
  select v_assignment_id, ar.student_id, v_items_total
  from training.assignment_recipients ar
  where ar.assignment_id = v_assignment_id
  on conflict (assignment_id, student_id) do nothing;

  perform app_private.write_audit(
    v_org_id,
    'assignment.created',
    'assignments',
    v_assignment_id,
    null,
    jsonb_build_object(
      'title', v_title,
      'assignment_type', v_type,
      'idempotency_key', v_idem_key,
      'source_training_set_id', v_source_set,
      'source_version_id', v_source_version
    )
  );

  return v_assignment_id;
end
$$;

revoke all on function training.create_assignment(jsonb) from public, anon;
grant execute on function training.create_assignment(jsonb) to authenticated, service_role;
