-- 0403_storage_exports.sql
-- 阶段：Phase 5 — 导出文件私有 bucket（exports）
-- 依赖：0012
--
-- 路径约定：exports/{user_id}/{yyyy-mm}/{file}
-- 兼容策略：storage schema 仅存在于 Supabase；PGlite 下整块跳过。
-- 可见性：仅本人；平台 admin/support 可读全部（排障/合规导出）。

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'exports',
      'exports',
      false,
      52428800,
      array[
        'text/csv',
        'application/json',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ]
    )
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists exports_select_self on storage.objects;
    create policy exports_select_self on storage.objects
      for select to authenticated
      using (
        bucket_id = 'exports'
        and (
          (storage.foldername(name))[1] = (select auth.uid())::text
          or app_private.is_platform_admin()
          or app_private.is_support()
        )
      );

    drop policy if exists exports_insert_self on storage.objects;
    create policy exports_insert_self on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'exports'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );

    drop policy if exists exports_delete_self on storage.objects;
    create policy exports_delete_self on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'exports'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
end
$$;

-- 过期导出清理占位：由外部定时任务调用（存储对象删除需要 service_role 或 storage API）
comment on schema app_private is '内部 schema：权限判定函数、限流、审计保留、额度接口；不对外暴露';
