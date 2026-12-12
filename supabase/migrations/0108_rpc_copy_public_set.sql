-- 0108_rpc_copy_public_set.sql
-- 阶段：Phase 2 — 复制公开题单 RPC
-- 依赖：0102 / 0106 / 0107
--
-- 事务内职责：
--   1. 只允许复制 status='approved' 的上架记录；
--   2. 调用者必须属于某个机构且具备 owner/admin/coach 角色（复制到该机构）；
--   3. 生成独立副本：新 training_set（private） + 新 draft 版本 + sections/items 快照；
--   4. 写 training_set_copies（来源题单/版本/许可快照），并写审计。

create or replace function training.copy_public_training_set(p_publication_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app_private.current_user_id();
  v_pub training.training_set_publications%rowtype;
  v_org_id uuid;
  v_set_id uuid;
  v_version_id uuid;
  v_source_set_id uuid;
begin
  select p.* into v_pub
  from training.training_set_publications p
  where p.id = p_publication_id;

  if not found then
    raise exception '上架记录不存在' using errcode = '22023';
  end if;
  if v_pub.status <> 'approved' then
    raise exception '只有已审核通过的公开题单可以复制' using errcode = '42501';
  end if;

  select ts.id into v_source_set_id
  from training.training_sets ts
  where ts.id = v_pub.training_set_id;

  -- 目标机构：调用者具备管理角色的最近加入机构
  select m.org_id into v_org_id
  from public.organization_members m
  where m.user_id = v_uid
    and m.status = 'active'
    and m.role in ('owner', 'admin', 'coach')
  order by m.joined_at desc
  limit 1;

  if v_org_id is null then
    raise exception '需要先加入机构并具备教练及以上角色才能复制题单' using errcode = '42501';
  end if;

  insert into training.training_sets (org_id, owner_id, title, description, visibility)
  values (v_org_id, v_uid, left(v_pub.title || '（副本）', 120), v_pub.summary, 'private')
  returning id into v_set_id;

  insert into training.training_set_versions (
    training_set_id, version_no, status, title_snapshot, description_snapshot,
    created_by, parent_version_id, note
  )
  select
    v_set_id, 1, 'draft', v.title_snapshot, v.description_snapshot,
    v_uid, v.id, '从公开市场复制'
  from training.training_set_versions v
  where v.id = v_pub.version_id
  returning id into v_version_id;

  if v_version_id is null then
    raise exception '源版本不存在，无法复制' using errcode = '22023';
  end if;

  insert into training.training_set_sections (version_id, title, sort_order)
  select v_version_id, s.title, s.sort_order
  from training.training_set_sections s
  where s.version_id = v_pub.version_id;

  insert into training.training_set_items (version_id, section_id, problem_id, item_type, sort_order, note)
  select
    v_version_id,
    ns.id,
    i.problem_id,
    i.item_type,
    i.sort_order,
    i.note
  from training.training_set_items i
  left join training.training_set_sections os on os.id = i.section_id
  left join training.training_set_sections ns
    on ns.version_id = v_version_id
   and ns.sort_order = os.sort_order
  where i.version_id = v_pub.version_id;

  update training.training_sets
  set latest_version_id = v_version_id
  where id = v_set_id;

  insert into training.training_set_copies (
    source_set_id, source_version_id, target_set_id, copied_by, license_snapshot
  )
  values (
    v_source_set_id, v_pub.version_id, v_set_id, v_uid, v_pub.license
  );

  perform app_private.write_audit(
    v_org_id,
    'training_set.copied',
    'training_sets',
    v_set_id,
    null,
    jsonb_build_object(
      'source_set_id', v_source_set_id,
      'source_version_id', v_pub.version_id,
      'publication_id', p_publication_id,
      'license', v_pub.license
    )
  );

  return v_set_id;
end
$$;

revoke all on function training.copy_public_training_set(uuid) from public, anon;
grant execute on function training.copy_public_training_set(uuid) to authenticated, service_role;
