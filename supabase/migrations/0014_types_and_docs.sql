-- 0014_types_and_docs.sql
-- 阶段：Phase 1 — 表/列注释（便于 supabase gen types 与文档生成）
-- 依赖：全部前序迁移
-- 说明：只写 comment on，不改结构；M7 类型同步要求随迁移生成 types。

comment on column public.profiles.display_name is '展示名：注册时取 raw_user_meta_data.display_name，否则邮箱前缀';
comment on column public.profiles.timezone is '展示时区，默认 Asia/Shanghai';
comment on column public.platform_roles.role is '平台角色：platform_admin / support；只能受控写入';
comment on column public.organizations.slug is 'URL 用机构标识：/org/{slug}，^[a-z0-9][a-z0-9-]{2,39}$';
comment on column public.organizations.status is 'suspended 后成员只读（由 RPC 强制）';
comment on column public.organization_members.role is '机构角色：owner/admin/coach/assistant/student';
comment on column public.organization_members.status is 'removed 后不可见；角色变更只经 RPC 并写审计';
comment on column public.class_members.role is '班级角色：instructor/assistant/student；不放大机构角色';
comment on column public.invites.code_hash is '邀请码 SHA-256（64 hex），明文从不落库';
comment on column public.invites.code_hint is '明文前 4 位提示，便于教练识别';
comment on column training.audit_logs.action is '动作标识，如 org.member.role_changed；只追加';
comment on column training.audit_logs.before_summary is '变更前摘要（JSONB），禁止存敏感明文';
comment on column training.audit_logs.after_summary is '变更后摘要（JSONB），禁止存敏感明文';
