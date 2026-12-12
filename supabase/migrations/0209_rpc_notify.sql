-- 0209_rpc_notify.sql
-- 阶段：Phase 3 — 任务发布/关闭、通知已读、凭证 bucket 策略
-- 依赖：0203 / 0205 / 0207 / 0208
--
-- 事务内职责：
--   * publish_assignment：补齐接收人（targets → recipients 去重 + sources）→ draft→published → 批量通知；
--   * close_assignment：published → closed；
--   * mark_notification_read：仅本人，幂等；
--   * submission-evidence bucket 的 storage.objects 策略（依赖 0204 判定函数，因此放在本文件）。

/* ----------------------------- 通知 RLS ---------------------------------- */

alter table training.notifications enable row level security;

create policy notifications_select_self on training.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_self on training.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on training.notifications to authenticated;
grant update (read_at) on training.notifications to authenticated;

/* -------------------------------------------------------------------------- */
/* RPC：发布任务                                                               */
/* -------------------------------------------------------------------------- */

create or replace function training.publish_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_assignment training.assignments%rowtype;
  v_recipient_count integer;
  v_items_total integer;
begin
  if not app_private.can_manage_assignment(p_assignment_id) then
    raise exception '没有权限发布该任务' using errcode = '42501';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = p_assignment_id
  for update;

  if not found then
    raise exception '任务不存在' using errcode = '22023';
  end if;
  if v_assignment.status <> 'draft' then
    if v_assignment.status = 'published' then
      return;
    end if;
    raise exception '只有草稿任务可以发布' using errcode = '22023';
  end if;

  if not exists (
    select 1 from training.assignment_targets t where t.assignment_id = p_assignment_id
  ) then
    raise exception '任务没有发布对象，无法发布' using errcode = '22023';
  end if;

  -- 接收人补齐（同时覆盖「直接插入 draft + targets」的场景）
  insert into training.assignment_recipients (assignment_id, student_id)
  select distinct p_assignment_id, cm.user_id
  from training.assignment_targets t
  join public.class_members cm
    on cm.class_id = t.class_id and cm.role = 'student' and cm.status = 'active'
  join public.organization_members m
    on m.org_id = v_assignment.org_id and m.user_id = cm.user_id and m.status = 'active'
  where t.assignment_id = p_assignment_id and t.target_type = 'class'
  on conflict (assignment_id, student_id) do nothing;

  insert into training.assignment_recipients (assignment_id, student_id)
  select distinct p_assignment_id, t.student_id
  from training.assignment_targets t
  where t.assignment_id = p_assignment_id and t.target_type = 'student'
  on conflict (assignment_id, student_id) do nothing;

  insert into training.assignment_recipient_sources (recipient_id, source_type, class_id)
  select distinct ar.id, 'class', t.class_id
  from training.assignment_targets t
  join public.class_members cm
    on cm.class_id = t.class_id and cm.role = 'student' and cm.status = 'active'
  join training.assignment_recipients ar
    on ar.assignment_id = p_assignment_id and ar.student_id = cm.user_id
  where t.assignment_id = p_assignment_id
    and t.target_type = 'class'
    and not exists (
      select 1 from training.assignment_recipient_sources s
      where s.recipient_id = ar.id
        and s.source_type = 'class'
        and s.class_id = t.class_id
    );

  insert into training.assignment_recipient_sources (recipient_id, source_type, class_id)
  select distinct ar.id, 'direct', null::uuid
  from training.assignment_targets t
  join training.assignment_recipients ar
    on ar.assignment_id = p_assignment_id and ar.student_id = t.student_id
  where t.assignment_id = p_assignment_id
    and t.target_type = 'student'
    and not exists (
      select 1 from training.assignment_recipient_sources s
      where s.recipient_id = ar.id and s.source_type = 'direct'
    );

  select count(*) into v_items_total
  from training.assignment_items
  where assignment_id = p_assignment_id;
  if v_items_total = 0 then
    raise exception '任务没有题目，无法发布' using errcode = '22023';
  end if;

  insert into training.student_task_progress (assignment_id, student_id, items_total)
  select p_assignment_id, ar.student_id, v_items_total
  from training.assignment_recipients ar
  where ar.assignment_id = p_assignment_id
  on conflict (assignment_id, student_id) do nothing;

  update training.assignments
  set status = 'published',
      published_at = coalesce(published_at, now())
  where id = p_assignment_id;

  select count(*) into v_recipient_count
  from training.assignment_recipients ar
  where ar.assignment_id = p_assignment_id;

  insert into training.notifications (user_id, org_id, type, title, body, link_url)
  select
    ar.student_id,
    v_assignment.org_id,
    'assignment_published',
    left('新训练任务：' || v_assignment.title, 120),
    left(coalesce(v_assignment.description, '任务已发布，请在截止时间前完成。'), 1000),
    null
  from training.assignment_recipients ar
  where ar.assignment_id = p_assignment_id
    and not exists (
      select 1
      from training.notifications n
      where n.user_id = ar.student_id
        and n.type = 'assignment_published'
        and n.title = left('新训练任务：' || v_assignment.title, 120)
        and n.created_at > now() - interval '1 minute'
    );

  perform app_private.write_audit(
    v_assignment.org_id,
    'assignment.published',
    'assignments',
    p_assignment_id,
    jsonb_build_object('status', v_assignment.status),
    jsonb_build_object('status', 'published', 'recipients', v_recipient_count)
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* RPC：关闭任务                                                               */
/* -------------------------------------------------------------------------- */

create or replace function training.close_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment training.assignments%rowtype;
begin
  if not app_private.can_manage_assignment(p_assignment_id) then
    raise exception '没有权限关闭该任务' using errcode = '42501';
  end if;

  select a.* into v_assignment
  from training.assignments a
  where a.id = p_assignment_id
  for update;

  if not found then
    raise exception '任务不存在' using errcode = '22023';
  end if;
  if v_assignment.status = 'closed' then
    return;
  end if;
  if v_assignment.status not in ('published', 'draft') then
    raise exception '任务当前状态不允许关闭' using errcode = '22023';
  end if;

  update training.assignments
  set status = 'closed'
  where id = p_assignment_id;

  perform app_private.write_audit(
    v_assignment.org_id,
    'assignment.closed',
    'assignments',
    p_assignment_id,
    jsonb_build_object('status', v_assignment.status),
    jsonb_build_object('status', 'closed')
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* RPC：标记通知已读                                                           */
/* -------------------------------------------------------------------------- */

create or replace function training.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
begin
  update training.notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id and user_id = v_uid;

  if not found then
    raise exception '通知不存在或不属于当前用户' using errcode = '42501';
  end if;
end
$$;

revoke all on function training.publish_assignment(uuid) from public, anon;
revoke all on function training.close_assignment(uuid) from public, anon;
revoke all on function training.mark_notification_read(uuid) from public, anon;

grant execute on function training.publish_assignment(uuid) to authenticated, service_role;
grant execute on function training.close_assignment(uuid) to authenticated, service_role;
grant execute on function training.mark_notification_read(uuid) to authenticated, service_role;

/* -------------------------------------------------------------------------- */
/* Storage：submission-evidence 私有 bucket 策略                              */
/* 路径：submission-evidence/{assignment_id}/{student_id}/{file}              */
/* -------------------------------------------------------------------------- */

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    drop policy if exists submission_evidence_select on storage.objects;
    create policy submission_evidence_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'submission-evidence'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and (
          app_private.can_manage_assignment(case
            when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              then ((storage.foldername(name))[1])::uuid
          end)
          or app_private.can_review_assignment(case
            when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              then ((storage.foldername(name))[1])::uuid
          end)
          or (
            app_private.is_assignment_recipient(case
              when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
                then ((storage.foldername(name))[1])::uuid
            end)
            and (storage.foldername(name))[2] = (select auth.uid())::text
          )
        )
      );

    drop policy if exists submission_evidence_insert on storage.objects;
    create policy submission_evidence_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'submission-evidence'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and app_private.is_assignment_recipient(case
          when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
            then ((storage.foldername(name))[1])::uuid
        end)
        and (storage.foldername(name))[2] = (select auth.uid())::text
      );

    drop policy if exists submission_evidence_delete on storage.objects;
    create policy submission_evidence_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'submission-evidence'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and app_private.is_assignment_recipient(case
          when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
            then ((storage.foldername(name))[1])::uuid
        end)
        and (storage.foldername(name))[2] = (select auth.uid())::text
      );
  end if;
end
$$;
