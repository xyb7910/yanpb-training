-- 0002_core_helpers.sql
-- 阶段：Phase 1 — 通用触发器函数与注册钩子
-- 依赖：0001
--
-- 关键安全规则：
--   * handle_new_user() 只写 id / display_name，绝不写任何角色（注册零权限）；
--   * display_name 取 raw_user_meta_data->>'display_name'，否则邮箱前缀，兜底 '用户'；
--   * 触发器本身在 0003（profiles 建表后）创建，避免函数体引用尚不存在的表。

create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
security invoker
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

create or replace function app_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  if v_display_name is null then
    v_display_name := nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '');
  end if;

  if v_display_name is null or v_display_name = '' then
    v_display_name := '用户';
  end if;

  v_display_name := left(v_display_name, 40);

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end
$$;

revoke all on function app_private.handle_new_user() from public, anon, authenticated;
