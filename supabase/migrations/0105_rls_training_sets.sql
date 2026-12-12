-- 0105_rls_training_sets.sql
-- 阶段：Phase 2 — 题单/版本/分组/题目 RLS + 发布不可变触发器
-- 依赖：0101–0103
--
-- 不可变双保险：
--   1) 策略：published 版本仍可被 can_manage 读取，但 UPDATE/DELETE 由触发器拦截；
--   2) 触发器：published 行只允许 published → archived 的状态迁移（内容必须完全一致）。
-- 匿名只能读「public 题单 + approved 上架 + published 版本」这条链，靠跨表 EXISTS 策略实现
-- （策略内禁止对同表子查询，跨表 EXISTS 合法）。

alter table training.training_sets enable row level security;
alter table training.training_set_versions enable row level security;
alter table training.training_set_sections enable row level security;
alter table training.training_set_items enable row level security;

/* ------------------------------ training_sets ---------------------------- */

create policy training_sets_select_member on training.training_sets
  for select to authenticated
  using (app_private.can_read_training_set(id));

create policy training_sets_select_public on training.training_sets
  for select to anon
  using (
    visibility = 'public'
    and exists (
      select 1
      from training.training_set_publications p
      where p.training_set_id = training_sets.id
        and p.status = 'approved'
    )
  );

create policy training_sets_insert_manager on training.training_sets
  for insert to authenticated
  with check (
    app_private.has_org_role(org_id, array['owner', 'admin', 'coach'])
    and owner_id = (select auth.uid())
  );

create policy training_sets_update_manager on training.training_sets
  for update to authenticated
  using (app_private.can_manage_training_set(id))
  with check (app_private.can_manage_training_set(id));

/* -------------------------- training_set_versions ------------------------ */

create policy training_set_versions_select_member on training.training_set_versions
  for select to authenticated
  using (app_private.can_read_training_set_version(id));

create policy training_set_versions_select_public on training.training_set_versions
  for select to anon
  using (
    status = 'published'
    and exists (
      select 1
      from training.training_set_publications p
      where p.version_id = training_set_versions.id
        and p.status = 'approved'
    )
  );

create policy training_set_versions_insert_manager on training.training_set_versions
  for insert to authenticated
  with check (
    app_private.can_manage_training_set(training_set_id)
    and created_by = (select auth.uid())
  );

create policy training_set_versions_update_manager on training.training_set_versions
  for update to authenticated
  using (app_private.can_manage_training_set_version(id))
  with check (app_private.can_manage_training_set_version(id));

create policy training_set_versions_delete_manager on training.training_set_versions
  for delete to authenticated
  using (app_private.can_manage_training_set_version(id));

/* --------------------------- sections / items ---------------------------- */

create policy training_set_sections_select_member on training.training_set_sections
  for select to authenticated
  using (app_private.can_read_training_set_version(version_id));

create policy training_set_sections_select_public on training.training_set_sections
  for select to anon
  using (
    exists (
      select 1
      from training.training_set_versions v
      where v.id = training_set_sections.version_id
    )
  );

create policy training_set_sections_insert_manager on training.training_set_sections
  for insert to authenticated
  with check (app_private.can_manage_training_set_version(version_id));

create policy training_set_sections_update_manager on training.training_set_sections
  for update to authenticated
  using (app_private.can_manage_training_set_version(version_id))
  with check (app_private.can_manage_training_set_version(version_id));

create policy training_set_sections_delete_manager on training.training_set_sections
  for delete to authenticated
  using (app_private.can_manage_training_set_version(version_id));

create policy training_set_items_select_member on training.training_set_items
  for select to authenticated
  using (app_private.can_read_training_set_version(version_id));

create policy training_set_items_select_public on training.training_set_items
  for select to anon
  using (
    exists (
      select 1
      from training.training_set_versions v
      where v.id = training_set_items.version_id
    )
  );

create policy training_set_items_insert_manager on training.training_set_items
  for insert to authenticated
  with check (app_private.can_manage_training_set_version(version_id));

create policy training_set_items_update_manager on training.training_set_items
  for update to authenticated
  using (app_private.can_manage_training_set_version(version_id))
  with check (app_private.can_manage_training_set_version(version_id));

create policy training_set_items_delete_manager on training.training_set_items
  for delete to authenticated
  using (app_private.can_manage_training_set_version(version_id));

/* --------------------------- 发布不可变触发器 ---------------------------- */

create or replace function app_private.guard_published_version_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'published' then
      raise exception '已发布题单版本不可删除（不可变历史）' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.status = 'published' then
    -- 唯一允许的迁移：published → archived，且其余字段完全不变
    if new.status = 'archived' and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
      return new;
    end if;
    raise exception '已发布题单版本不可修改（不可变历史）' using errcode = '42501';
  end if;

  return new;
end
$$;

revoke all on function app_private.guard_published_version_immutable() from public, anon, authenticated;

create trigger training_set_versions_immutable
before update or delete on training.training_set_versions
for each row execute function app_private.guard_published_version_immutable();

create or replace function app_private.guard_version_child_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version_id uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    select v.status into v_status
    from training.training_set_versions v
    where v.id = old.version_id;
    if v_status = 'published' then
      raise exception '已发布版本的题单内容不可删除（不可变历史）' using errcode = '42501';
    end if;
    return old;
  end if;

  select v.status into v_status
  from training.training_set_versions v
  where v.id = new.version_id;
  if v_status = 'published' then
    raise exception '已发布版本的题单内容不可修改（不可变历史）' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and new.version_id is distinct from old.version_id then
    select v.status into v_status
    from training.training_set_versions v
    where v.id = old.version_id;
    if v_status = 'published' then
      raise exception '已发布版本的题单内容不可移动（不可变历史）' using errcode = '42501';
    end if;
  end if;

  return new;
end
$$;

revoke all on function app_private.guard_version_child_mutation() from public, anon, authenticated;

create trigger training_set_sections_immutable
before update or delete on training.training_set_sections
for each row execute function app_private.guard_version_child_mutation();

create trigger training_set_items_immutable
before update or delete on training.training_set_items
for each row execute function app_private.guard_version_child_mutation();

/* -------------------------------- grants --------------------------------- */

grant select on training.training_sets to anon, authenticated;
grant insert on training.training_sets to authenticated;
grant update (title, description, visibility, status) on training.training_sets to authenticated;

grant select on training.training_set_versions to anon, authenticated;
grant insert on training.training_set_versions to authenticated;
grant update (title_snapshot, description_snapshot, note, parent_version_id)
  on training.training_set_versions to authenticated;
grant delete on training.training_set_versions to authenticated;

grant select on training.training_set_sections to anon, authenticated;
grant insert, update, delete on training.training_set_sections to authenticated;

grant select on training.training_set_items to anon, authenticated;
grant insert, update, delete on training.training_set_items to authenticated;
