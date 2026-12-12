-- 0016_invite_revoke.sql
-- 阶段：Phase 1 追加（forward-only） — 邀请码撤销授权
-- 依赖：0006（public.invites 已建表）/ 0008（app_private.has_org_role）
--
-- 编号说明（Lead 修正）：按文件名字典序重放，public.invites 在 0006 已存在，
-- 且 has_org_role 在 0008 已创建，因此本迁移使用 0016（排在 0015 之后、0100 之前）是安全的。
--
-- 背景（应用端实测阻塞）：features/invites/actions.ts 直接 UPDATE public.invites.revoked_at，
-- 但 0009 只有 SELECT 策略、0011 也只有 SELECT GRANT，实际会 42501。
--
-- 本迁移：
--   1) 列级 GRANT：只允许 authenticated 更新 revoked_at（其余列不可写）；
--   2) 新增 UPDATE 策略 invites_update_revoke（invites 此前无 UPDATE 策略，无冲突）：
--      using：机构 owner/admin/coach 且尚未撤销；
--      with check：revoked_at 必须非空（配合列级授权 = 仅允许「撤销」这一动作）。
-- 说明：不新增 revoke_invite RPC —— 应用端直接用 UPDATE，权限由 GRANT + RLS 裁决。

grant update (revoked_at) on public.invites to authenticated;

create policy invites_update_revoke on public.invites
  for update to authenticated
  using (
    app_private.has_org_role(org_id, array['owner', 'admin', 'coach'])
    and revoked_at is null
  )
  with check (revoked_at is not null);
