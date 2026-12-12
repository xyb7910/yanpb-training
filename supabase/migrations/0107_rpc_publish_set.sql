-- 0107_rpc_publish_set.sql
-- 阶段：Phase 2 — 题单版本发布 RPC
-- 依赖：0105 / 0106
--
-- 事务内职责：
--   1. 校验调用者对该题单有管理权；
--   2. 找到最新 draft 版本，对 sections+items 计算规范化 JSON 的 sha256；
--   3. 将旧的 published 版本归档（unique 语义：一个题单只有一个当前发布版本）；
--   4. 冻结当前草稿为 published，更新 training_sets.latest_version_id；
--   5. 写审计。重复发布（无 draft）直接拒绝。

create or replace function training.publish_training_set_version(
  p_set_id uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version training.training_set_versions%rowtype;
  v_checksum text;
  v_org_id uuid;
  v_uid uuid := app_private.current_user_id();
begin
  if not app_private.can_manage_training_set(p_set_id) then
    raise exception '没有权限发布该题单版本' using errcode = '42501';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception '版本说明不能超过 500 个字符' using errcode = '22023';
  end if;

  select ts.org_id into v_org_id
  from training.training_sets ts
  where ts.id = p_set_id;

  select v.* into v_version
  from training.training_set_versions v
  where v.training_set_id = p_set_id
    and v.status = 'draft'
  order by v.version_no desc
  limit 1;

  if not found then
    raise exception '没有可发布的草稿版本' using errcode = '22023';
  end if;

  -- 规范化内容快照 → checksum（sections/items 按 sort_order 排序）
  select app_private.sha256_hex(
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'problem_id', oi.problem_id,
          'item_type', oi.item_type,
          'sort_order', oi.sort_order,
          'section', oi.section_title
        )
        order by oi.sort_order, oi.problem_id
      ),
      '[]'::jsonb
    )::text
  )
  into v_checksum
  from (
    select
      i.problem_id,
      i.item_type,
      i.sort_order,
      coalesce(sec.title, '') as section_title
    from training.training_set_items i
    left join training.training_set_sections sec on sec.id = i.section_id
    where i.version_id = v_version.id
  ) oi;

  -- 归档旧发布版本（触发器只允许 published → archived 且内容不变）
  update training.training_set_versions
  set status = 'archived'
  where training_set_id = p_set_id
    and status = 'published';

  update training.training_set_versions
  set status = 'published',
      published_at = now(),
      checksum = v_checksum,
      note = coalesce(p_note, note)
  where id = v_version.id;

  update training.training_sets
  set latest_version_id = v_version.id
  where id = p_set_id;

  perform app_private.write_audit(
    v_org_id,
    'training_set.version_published',
    'training_set_versions',
    v_version.id,
    null,
    jsonb_build_object(
      'training_set_id', p_set_id,
      'version_no', v_version.version_no,
      'checksum', v_checksum,
      'published_by', v_uid
    )
  );

  return v_version.id;
end
$$;

revoke all on function training.publish_training_set_version(uuid, text) from public, anon;
grant execute on function training.publish_training_set_version(uuid, text) to authenticated, service_role;
