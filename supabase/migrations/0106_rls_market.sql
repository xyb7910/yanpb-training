-- 0106_rls_market.sql
-- 阶段：Phase 2 — 公开市场 RLS、上架审核 RPC、市场检索 RPC
-- 依赖：0102 / 0105
--
-- 安全要点：
--   * publications：approved 对所有人（含匿名）可读；本机构管理者可读自己的；
--     只有平台 admin/support 能改 status → approved/rejected（触发器等二道拦截）；
--   * favorites：仅本人；
--   * copies：只有可读源/目标题单的人可见；写入只经 copy_public_training_set；
--   * list_marketplace 为 SECURITY DEFINER RPC，只返回 approved 上架的公开字段（含作者展示名）。

alter table training.training_set_publications enable row level security;
alter table training.training_set_favorites enable row level security;
alter table training.training_set_copies enable row level security;

/* ------------------------- training_set_publications --------------------- */

create policy training_set_publications_select_public on training.training_set_publications
  for select to anon, authenticated
  using (status = 'approved');

create policy training_set_publications_select_manager on training.training_set_publications
  for select to authenticated
  using (
    app_private.can_manage_training_set(training_set_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

create policy training_set_publications_insert_manager on training.training_set_publications
  for insert to authenticated
  with check (
    app_private.can_manage_training_set(training_set_id)
    and status in ('draft', 'pending_review')
  );

create policy training_set_publications_update_manager on training.training_set_publications
  for update to authenticated
  using (
    app_private.can_manage_training_set(training_set_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  )
  with check (
    app_private.can_manage_training_set(training_set_id)
    or app_private.is_platform_admin()
    or app_private.is_support()
  );

/* -------------------------- training_set_favorites ----------------------- */

create policy training_set_favorites_select_self on training.training_set_favorites
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy training_set_favorites_insert_self on training.training_set_favorites
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and app_private.can_read_training_set(training_set_id)
  );

create policy training_set_favorites_delete_self on training.training_set_favorites
  for delete to authenticated
  using (user_id = (select auth.uid()));

/* --------------------------- training_set_copies ------------------------- */

create policy training_set_copies_select on training.training_set_copies
  for select to authenticated
  using (
    app_private.can_read_training_set(source_set_id)
    or app_private.can_read_training_set(target_set_id)
    or app_private.is_platform_admin()
  );

/* --------------------- 上架审核状态变更触发器（防自批） ------------------- */

create or replace function app_private.guard_publication_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_staff boolean := app_private.is_platform_admin() or app_private.is_support();
begin
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending_review') and not v_is_staff then
      raise exception '上架记录初始状态只能为 draft 或 pending_review' using errcode = '42501';
    end if;
    return new;
  end if;

  if (
    (new.status in ('approved', 'rejected') and old.status is distinct from new.status)
    or new.reviewed_by is distinct from old.reviewed_by
    or new.reviewed_at is distinct from old.reviewed_at
  ) and not v_is_staff then
    raise exception '只有平台审核人可以审批上架记录' using errcode = '42501';
  end if;

  return new;
end
$$;

revoke all on function app_private.guard_publication_review() from public, anon, authenticated;

create trigger training_set_publications_guard_review
before insert or update on training.training_set_publications
for each row execute function app_private.guard_publication_review();

/* -------------------------------------------------------------------------- */
/* RPC：上架审核                                                               */
/* -------------------------------------------------------------------------- */

create or replace function public.review_publication(
  p_publication_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pub training.training_set_publications%rowtype;
  v_org_id uuid;
begin
  if not (app_private.is_platform_admin() or app_private.is_support()) then
    raise exception '只有平台管理员/支持可以审核上架记录' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception '审核结论必须为 approved 或 rejected' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception '审核备注不能超过 500 个字符' using errcode = '22023';
  end if;

  select p.* into v_pub
  from training.training_set_publications p
  where p.id = p_publication_id
  for update;

  if not found then
    raise exception '上架记录不存在' using errcode = '22023';
  end if;
  if v_pub.status <> 'pending_review' then
    raise exception '只有待审核记录可以审核' using errcode = '22023';
  end if;

  select ts.org_id into v_org_id
  from training.training_sets ts
  where ts.id = v_pub.training_set_id;

  update training.training_set_publications
  set status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = p_note
  where id = p_publication_id;

  perform app_private.write_audit(
    v_org_id,
    'publication.reviewed',
    'training_set_publications',
    p_publication_id,
    jsonb_build_object('status', v_pub.status),
    jsonb_build_object('status', p_decision)
  );
end
$$;

/* -------------------------------------------------------------------------- */
/* RPC：市场检索（匿名可调用，只返回 approved 上架的公开字段）                  */
/* -------------------------------------------------------------------------- */

create or replace function training.list_marketplace(
  p_query text default null,
  p_category text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_items jsonb;
  v_total bigint;
begin
  select count(*)
  into v_total
  from training.training_set_publications p
  where p.status = 'approved'
    and (v_category is null or p.category = v_category)
    and (
      v_query is null
      or p.title ilike '%' || v_query || '%'
      or coalesce(p.summary, '') ilike '%' || v_query || '%'
    );

  select coalesce(jsonb_agg(item order by updated_at desc), '[]'::jsonb)
  into v_items
  from (
    select jsonb_build_object(
        'publication_id', p.id,
        'training_set_id', p.training_set_id,
        'version_id', p.version_id,
        'slug', p.slug,
        'title', p.title,
        'summary', p.summary,
        'category', p.category,
        'license', p.license,
        'updated_at', p.updated_at,
        'author_display_name', coalesce(pr.display_name, '未知作者')
      ) as item,
      p.updated_at
    from training.training_set_publications p
    join training.training_sets ts on ts.id = p.training_set_id
    left join public.profiles pr on pr.id = ts.owner_id
    where p.status = 'approved'
      and (v_category is null or p.category = v_category)
      and (
        v_query is null
        or p.title ilike '%' || v_query || '%'
        or coalesce(p.summary, '') ilike '%' || v_query || '%'
      )
    order by p.updated_at desc
    limit v_limit
    offset v_offset
  ) sub;

  return jsonb_build_object('items', v_items, 'total', v_total);
end
$$;

/* -------------------------------- grants --------------------------------- */

grant select on training.training_set_publications to anon, authenticated;
grant insert on training.training_set_publications to authenticated;
grant update (title, summary, category, status, submitted_at, review_note)
  on training.training_set_publications to authenticated;

grant select, insert, delete on training.training_set_favorites to authenticated;

grant select on training.training_set_copies to authenticated;

revoke all on function public.review_publication(uuid, text, text) from public, anon;
grant execute on function public.review_publication(uuid, text, text) to authenticated, service_role;

revoke all on function training.list_marketplace(text, text, integer, integer) from public;
grant execute on function training.list_marketplace(text, text, integer, integer) to anon, authenticated, service_role;
