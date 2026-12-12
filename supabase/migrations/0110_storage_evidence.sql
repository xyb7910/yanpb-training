-- 0110_storage_evidence.sql
-- 阶段：Phase 2 — 提交凭证私有 bucket
-- 依赖：0012
--
-- 路径约定：submission-evidence/{assignment_id}/{student_id}/{file}
-- 兼容策略：storage schema 仅存在于 Supabase；PGlite 下整块跳过。
-- 注意：本迁移只创建私有 bucket；对象访问策略依赖 assignments 相关判定函数，
--       在 0209_rpc_notify.sql（0204 之后）追加，避免函数未创建时策略解析失败。

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'submission-evidence',
      'submission-evidence',
      false,
      10485760,
      array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
    )
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$$;
