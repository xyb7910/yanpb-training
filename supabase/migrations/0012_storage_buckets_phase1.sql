-- 0012_storage_buckets_phase1.sql
-- 阶段：Phase 1 — Storage buckets：avatars（公开头像）/ org-assets（机构素材）
-- 依赖：0011
--
-- 兼容策略：storage schema 仅存在于 Supabase；PGlite 等裸 PostgreSQL 下整块跳过。
-- 路径约定：
--   avatars/{user_id}/{file}
--   org-assets/org/{org_id}/{file}

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
      ('org-assets', 'org-assets', true, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists avatars_read on storage.objects;
    create policy avatars_read on storage.objects
      for select to anon, authenticated
      using (bucket_id = 'avatars');

    drop policy if exists avatars_owner_insert on storage.objects;
    create policy avatars_owner_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );

    drop policy if exists avatars_owner_update on storage.objects;
    create policy avatars_owner_update on storage.objects
      for update to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );

    drop policy if exists avatars_owner_delete on storage.objects;
    create policy avatars_owner_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );

    drop policy if exists org_assets_read on storage.objects;
    create policy org_assets_read on storage.objects
      for select to anon, authenticated
      using (bucket_id = 'org-assets');

    drop policy if exists org_assets_manager_insert on storage.objects;
    create policy org_assets_manager_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'org-assets'
        and (storage.foldername(name))[1] = 'org'
        and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
        and app_private.has_org_role(((storage.foldername(name))[2])::uuid, array['owner', 'admin', 'coach'])
      );

    drop policy if exists org_assets_manager_update on storage.objects;
    create policy org_assets_manager_update on storage.objects
      for update to authenticated
      using (
        bucket_id = 'org-assets'
        and (storage.foldername(name))[1] = 'org'
        and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
        and app_private.has_org_role(((storage.foldername(name))[2])::uuid, array['owner', 'admin', 'coach'])
      )
      with check (
        bucket_id = 'org-assets'
        and (storage.foldername(name))[1] = 'org'
        and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
        and app_private.has_org_role(((storage.foldername(name))[2])::uuid, array['owner', 'admin', 'coach'])
      );

    drop policy if exists org_assets_manager_delete on storage.objects;
    create policy org_assets_manager_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'org-assets'
        and (storage.foldername(name))[1] = 'org'
        and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
        and app_private.has_org_role(((storage.foldername(name))[2])::uuid, array['owner', 'admin', 'coach'])
      );
  end if;
end
$$;
