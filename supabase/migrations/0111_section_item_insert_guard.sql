-- 0111_section_item_insert_guard.sql
-- 阶段：Phase 2 追加（forward-only） — 题单分组/题目 INSERT 不可变补洞
-- 依赖：0101（建表）/ 0105（UPDATE·DELETE 守卫）
--
-- 编号说明：Lead 建议编号 0016，但按「文件名顺序重放」时 0016 会排在 0100/0101（建表）之前，
-- 触发器和表引用都会失败。为保证空库顺序重放成立，本迁移使用 Phase 2 末尾编号 0111
-- （排在 0110 之后、0200 之前），仍为 forward-only 新增，不改动已提交的 0105。
--
-- 背景（coach-a 实测反馈）：0105 的 guard_version_child_mutation 只拦 UPDATE / DELETE，
-- 因此向已发布版本（status='published'）的 training_set_sections / training_set_items
-- **直接 INSERT** 仍会被允许，破坏「已发布版本不可变」的安全承诺（T-11）。
--
-- 本迁移补三个守卫（不改 0105）：
--   1) BEFORE INSERT：所属 version 的 status 必须为 'draft'，否则 RAISE 42501
--      —— published / archived 版本禁止新增分组或题目；
--   2) INSERT：items.section_id 必须属于同一个 version（禁止借用已发布版本的分组）；
--   3) UPDATE（可选加固）：修改 items.section_id / version_id 时仍校验同版本。
--
-- 兼容性：既有合法写入路径（copy_public_training_set / 教练草稿编辑 / fixture）
-- 都只写 draft 版本；发布流程先写 draft，再由 publish_training_set_version 冻结为 published。

/* -------------------------------------------------------------------------- */
/* INSERT 守卫：只能写草稿版本                                                 */
/* -------------------------------------------------------------------------- */

create or replace function app_private.guard_version_child_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_section_version uuid;
begin
  select v.status into v_status
  from training.training_set_versions v
  where v.id = new.version_id;

  if v_status is null then
    raise exception '题目分组/题目所属版本不存在' using errcode = '42501';
  end if;
  if v_status <> 'draft' then
    raise exception '只能向草稿版本写入题目分组或题目（当前版本状态：%）', v_status
      using errcode = '42501';
  end if;

  -- items：section_id 必须属于同一个 version（禁止指向已发布版本的分组）
  -- 注意：必须用嵌套 IF，不能在同一 SQL 表达式里访问 new.section_id，
  -- 否则在 sections 表上触发时记录没有 section_id 字段会报 "record new has no field section_id"。
  if tg_table_name = 'training_set_items' then
    if new.section_id is not null then
      select s.version_id into v_section_version
      from training.training_set_sections s
      where s.id = new.section_id;

      if v_section_version is null or v_section_version <> new.version_id then
        raise exception '题目所属分组必须与题目属于同一版本' using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end
$$;

revoke all on function app_private.guard_version_child_insert() from public, anon, authenticated;
grant execute on function app_private.guard_version_child_insert() to service_role;

create trigger training_set_sections_insert_draft
before insert on training.training_set_sections
for each row execute function app_private.guard_version_child_insert();

create trigger training_set_items_insert_draft
before insert on training.training_set_items
for each row execute function app_private.guard_version_child_insert();

/* -------------------------------------------------------------------------- */
/* UPDATE 守卫（可选加固）：改 section_id/version_id 时仍需同版本               */
/* -------------------------------------------------------------------------- */

create or replace function app_private.guard_item_section_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section_version uuid;
begin
  if new.section_id is null then
    return new;
  end if;

  select s.version_id into v_section_version
  from training.training_set_sections s
  where s.id = new.section_id;

  if v_section_version is null or v_section_version <> new.version_id then
    raise exception '题目所属分组必须与题目属于同一版本' using errcode = '42501';
  end if;

  return new;
end
$$;

revoke all on function app_private.guard_item_section_version() from public, anon, authenticated;
grant execute on function app_private.guard_item_section_version() to service_role;

create trigger training_set_items_section_version_guard
before update of section_id, version_id on training.training_set_items
for each row execute function app_private.guard_item_section_version();
