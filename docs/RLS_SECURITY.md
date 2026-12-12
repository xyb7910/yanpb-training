# RLS_SECURITY — 权限模型与安全

> 文档版本 2026-12-12 · 对应仓库快照。
> 事实来源：`supabase/migrations/*.sql`（策略/函数/授权）、`supabase/tests/*.sql`（断言）、`scripts/verify-db.mjs`（执行结果）。
> 设计参照：`docs/security/permission-matrix.md`（Phase 0）。**与设计不一致处以迁移为准**，差异见 §7。

---

## 1. 安全模型总览

```
浏览器 ──(Cookie 会话, @supabase/ssr)──> Next.js Server Action / RSC
   └─ 服务端二次校验（requireUser / isOrgManager / requirePlatformAdmin）
        └─ supabase-js（用户 JWT）──> PostgREST
             └─ PostgreSQL：GRANT（表/列）+ RLS 策略 + SECURITY DEFINER RPC
                  └─ 判定函数 app_private.*（security definer + set search_path=''）
```

三条硬规则：

1. **默认拒绝**：表启用 RLS 后无匹配策略时 `select` 返回 0 行、写操作抛 `42501`。
2. **权限由数据库裁决**：前端隐藏按钮只影响体验，服务端仍会拒绝；服务端二次校验只用于快速失败/友好提示。
3. **角色不进 JWT**：所有判定实时查表（`platform_roles` / `organization_members` / `class_members` / `assignment_recipients`），撤销即时生效。

---

## 2. 角色矩阵

符号：— 无权限；R 可读（受策略过滤）；R\* 仅本人/公开/授权子集；W 可写（受策略+RPC）；A 审核/管理写；P 平台级（受审计）。

### 2.1 `public` 底座（实际策略）

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | admin | owner | support | platform_admin |
|---|---|---|---|---|---|---|---|---|
| `profiles` 读 | — | R\*本人 | R\*本人 | R\*本人 | R\*本人 | R\*本人 | R\*全部 | R\*全部 |
| `profiles` 改本人（display_name/real_name/avatar_url/bio/locale/timezone） | — | W\* | W\* | W\* | W\* | W\* | W\* | W\* |
| `platform_roles` 读 | — | — | — | — | — | — | R | R |
| `organizations` 读 | — | R\*所属 | R\* | R\* | R\* | R\* | R\*全部 | R\*全部 |
| `organizations` 改 name/description/logo_url | — | — | — | — | W | W | — | — |
| `organizations` 停用/启用 | — | — | — | — | — | — | — | P（RPC） |
| `organization_members` 读 | — | R\*本机构 | R\* | R\* | R\* | R\* | R\* | R\* |
| `organization_members` 写 | — | — | — | 经 RPC ≤assistant/student | 经 RPC ≤coach | 经 RPC（含转移） | — | 经 RPC |
| `classes` 读 | — | R\*本班 | R\* | R\* | R\* | R\* | R\* | R\* |
| `classes` 建 | — | — | — | W（RPC/直接 insert 策略） | W | W | — | — |
| `classes` 改（name/code/description/term/status） | — | — | — | W（`can_manage_class`） | W | W | — | — |
| `class_members` 读 | — | R\*本班 | R\* | R\* | R\* | R\* | R\* | R\* |
| `class_members` 写 | — | — | — | 经 RPC | 经 RPC | 经 RPC | — | — |
| `invites` 读（含 hint，无明文） | — | — | — | R\*自建 | R\*机构 | R\*机构 | R | R |
| `invites` 创建/兑换/撤销 | — | 兑换（登录） | 兑换 | 创建/兑换/撤销 | 创建/兑换/撤销 | 创建/兑换/撤销 | 兑换 | 创建/兑换/撤销 |

### 2.2 题库与题单

| 资源 / 操作 | 匿名 | 登录学生 | 教练/助教 | 机构 admin/owner | platform staff |
|---|---|---|---|---|---|
| `oj_platforms` 读 | R | R | R | R | R |
| `oj_platforms` 写 | — | — | — | — | platform_admin |
| `problems` 读 | R\*（列级 11 列） | R | R | R | R |
| `problems` 写 | — | — | W（`can_write_problem_bank`） | W | W |
| `problems` 删除 | — | — | — | — | platform_admin |
| `tags` / `problem_tags` 读 | R | R | R | R | R |
| `tags` 写 | — | — | W | W | W；删除仅 platform_admin |
| `training_sets` 私有/团队/公开 | — | —（学生读不到题单表） | R\* | R\* | R（平台 staff 可读全部） |
| `training_sets` 公开（approved 上架版本链） | R\* | R\* | R\* | R\* | R\* |
| `training_sets` 建/改 | — | — | W（`can_manage_training_set`） | W | — |
| 已发布版本改/删/加题 | — | — | —（0105 触发器拒绝改/删；0111 拒绝向 published 版本 INSERT） | — | — |
| `training_set_publications` 提交上架 | — | — | W\*（自己可管理题单） | W\* | — |
| `training_set_publications` 审核 | — | — | — | — | A（RPC `review_publication`） |
| `training_set_favorites` | — | W\*本人 | W\* | W\* | W\* |
| `training_set_copies` 读 | — | — | R\*源/目标可读 | R\* | R\* |
| `training_set_copies` 写 | — | — | 仅 RPC `copy_public_training_set` | 仅 RPC | 仅 RPC |

> 注：`training_sets` 的 SELECT 仅授予 `authenticated`（`can_read_training_set`），学生若需读题单内容只能通过任务快照（`assignment_items`）；anon 仅能读"public + approved 上架 + published 版本"链。

### 2.3 任务与执行

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | 机构 admin/owner | platform staff |
|---|---|---|---|---|---|---|
| `assignments` 读 | — | R\*接收人 | R\*授权班 | R\*授权班/管理 | R\*机构 | R |
| `assignments` 建（直接 insert 策略） | — | — | — | W（`has_org_role` + created_by=本人） | W | — |
| `assignments` 改（列级，不含 status） | — | — | — | W（`can_manage_assignment`） | W | — |
| 发布/关闭/归档任务 | — | — | — | RPC（`publish_assignment`/`close_assignment`/`archive_assignment`） | RPC | — |
| `assignment_targets` / `recipients` / `sources` 读 | — | R\*本人接收 | R\* | R\* | R\* | R |
| `assignment_targets` / `recipients` / `sources` 写 | — | — | — | 仅 RPC | 仅 RPC | — |
| `assignment_sections` / `items` 读 | — | R\*接收任务 | R\* | R\* | R\* | R |
| `assignment_sections` / `items` 写 | — | — | — | 仅 draft 任务（策略） | 仅 draft | — |
| `student_task_progress` 读 | — | R\*本人 | R\* | R\* | R\* | R |
| `student_task_progress` 写 | — | — | — | —（仅触发器） | — | — |
| `student_submissions` 读 | — | R\*本人 | R\*授权 | R\*授权 | R\*机构 | R |
| `student_submissions` 写 | — | 仅 RPC（本人接收） | — | 仅 RPC（审核） | 仅 RPC | — |
| `coach_reviews` 读 | — | R\*本人提交的审核 | R\* | R\* | R\* | R |
| `coach_reviews` 写 | — | — | 仅 RPC | 仅 RPC | 仅 RPC | — |
| `coach_reviews` 改/删 | — | — | — | 触发器拒绝 | — | — |
| `notifications` 读 | — | R\*本人 | R\* | R\* | R\* | R\* |
| `notifications` 标记已读 | — | 本人（列 `read_at`） | 本人 | 本人 | 本人 | 本人 |
| `contest_configs` 读 | — | R\*（按榜单可见性/参与人） | R\* | R\* | R\* | R |
| `contest_configs` 建/改 | — | — | — | W（未确认成绩） | W | — |
| `contest_score_events` 读 | — | R\*（按可见性 + 冻结窗口） | R\* | R\* | R\* | R |
| `contest_score_events` 写 | — | — | — | 仅 RPC | 仅 RPC | — |
| 确认成绩/冻结榜单 | — | — | — | RPC | RPC | — |
| `audit_logs` 读 | — | — | — | — | R\*本机构 | R |
| `audit_logs` 写 | — | — | — | — | — | —（仅 definer 函数） |

---

## 3. 判定函数目录（`app_private`，共 49 个函数，含触发器函数；全部 `security definer` + `set search_path=''`）

| 函数 | 签名 | 语义 | 授予 |
|---|---|---|---|
| `current_user_id()` | `→ uuid` | 取 `auth.uid()`，为空抛 42501 | 不授予（内部） |
| `sha256_hex(text)` | `→ text` | SHA-256 hex（邀请码哈希） | 不授予 |
| `role_rank(text)` | `→ int` | owner 50 / admin 40 / coach 30 / assistant 20 / student 10 / 其他 0 | 不授予 |
| `write_audit(...)` | `(uuid,text,text,uuid,jsonb,jsonb) → uuid` | 写 `training.audit_logs` | 不授予 |
| `is_platform_admin()` | `→ bool` | 当前用户有 `platform_admin` | authenticated, service_role |
| `is_support()` | `→ bool` | 当前用户有 `support` | authenticated, service_role |
| `is_org_member(uuid)` | `→ bool` | `organization_members` 存在 active 行 | authenticated, service_role |
| `has_org_role(uuid,text[])` | `→ bool` | active 且 role = any(roles) | authenticated, service_role |
| `is_class_member(uuid)` | `→ bool` | 班级 active 成员且机构成员 active | authenticated, service_role |
| `is_class_student(uuid)` | `→ bool` | 班级 role=student（且机构成员 active） | authenticated, service_role |
| `can_manage_class(uuid)` | `→ bool` | 机构 (owner,admin,coach) 或班级 instructor | authenticated, service_role |
| `can_review_class(uuid)` | `→ bool` | 机构 (owner,admin,coach) 或班级 (instructor,assistant) | authenticated, service_role |
| `user_org_ids()/current_org_ids()` | `→ uuid[]` | 当前用户 active 机构数组 | authenticated, service_role |
| `validate_problem_url()` | trigger | 题目 URL 域名 ∈ 平台 `allowed_hosts` | 不授予 |
| `assign_version_no()` | trigger | 自动分配 `version_no = max+1` | 不授予 |
| `training_set_org(uuid)` | `→ uuid` | 题单所属机构 | authenticated, service_role |
| `can_read_training_set(uuid)` | `→ bool` | private：作者/机构 owner·admin；team：同机构；public：同机构或存在 approved 上架；平台 staff 全部可读 | authenticated, service_role |
| `can_manage_training_set(uuid)` | `→ bool` | 作者 / 机构 (owner,admin,coach) / platform_admin | authenticated, service_role |
| `can_read_training_set_version(uuid)` | `→ bool` | 题单可读 且（非 draft 或可管理） | authenticated, service_role |
| `can_manage_training_set_version(uuid)` | `→ bool` | 题单可管理 | authenticated, service_role |
| `can_write_problem_bank()` | `→ bool` | platform_admin 或任一机构 (owner,admin,coach) | authenticated, service_role |
| `guard_published_version_immutable()` | trigger | published 版本不可改/删（仅允许 →archived 且内容不变） | 不授予 |
| `guard_version_child_mutation()` | trigger | published 版本的 sections/items 不可改/删/移动 | 不授予 |
| `guard_version_child_insert()` | trigger | （0111）sections/items 只能写入 `draft` 版本；items 的 `section_id` 必须与 `version_id` 同版本 | 不授予 |
| `guard_item_section_version()` | trigger | （0111）items 更新 `section_id`/`version_id` 时仍要求同版本 | 不授予 |
| `guard_publication_review()` | trigger | 非平台 staff 不能审批上架 | 不授予 |
| `assignment_org_id(uuid)` | `→ uuid` | 任务所属机构 | authenticated, service_role |
| `is_assignment_recipient(uuid)` | `→ bool` | 当前用户是该任务接收人 | authenticated, service_role |
| `can_manage_assignment(uuid)` | `→ bool` | 任务机构 (owner,admin,coach) 或 platform_admin | authenticated, service_role |
| `can_review_assignment(uuid)` | `→ bool` | 管理角色或任务目标班级的 instructor/assistant | authenticated, service_role |
| `can_review_submission(uuid)` | `→ bool` | 任务机构管理角色 / platform_admin / 该学生所在班级的 instructor·assistant | authenticated, service_role |
| `is_draft_assignment(uuid)` | `→ bool` | 任务为 draft（快照可编辑窗口） | authenticated, service_role |
| `is_notification_owner(uuid)` | `→ bool` | 通知属于当前用户 | authenticated, service_role |
| `recalculate_progress(uuid,uuid)` | `→ void` | 重算进度 + 接收人状态 | 不授予 |
| `trg_recalculate_progress()` | trigger | 提交写入/状态变更后重算 | 不授予 |
| `enqueue_notification(...)` | `→ uuid` | 内部写通知 | 不授予 |
| `guard_contest_config()` | trigger | 仅 `assignment_type='contest'` 可配置 | 不授予 |
| `can_view_contest(uuid)` | `→ bool` | 管理/审核角色，或 `public` 榜单，或 `participants` + 接收人 | authenticated, service_role |
| `is_contest_event_visible(uuid,timestamptz)` | `→ bool` | 确认前按 `freeze_seconds` 窗口过滤事件 | authenticated, service_role |
| `profile_display_name(uuid)` | `→ text` | 只暴露 `display_name` 一列（供视图用） | authenticated, service_role |
| `consume_rate_limit(text,int,int)` | `→ bool` | 固定窗口令牌桶 | service_role |
| `prune_rate_limits(int)` | `→ int` | 清理过期桶 | service_role |
| `record_audit_retention(int)` | `→ bigint` | 统计超期审计行数（不删除） | service_role |
| `get_org_quota(uuid)` / `check_org_quota(uuid,text)` | `→ jsonb` / `→ bool` | 额度占位接口 | authenticated, service_role |
| `reject_mutation()` / `set_updated_at()` / `handle_new_user()` | trigger | 只追加、时间戳、注册钩子 | 不授予 |

安全实现规范（迁移中统一遵守，`scripts/verify-db.mjs` 结构断言验证）：

- 全部 `security definer` 函数 `set search_path = ''` + 全限定表名；
- 函数体只读或只写明确对象、无动态 SQL（`0011` 中唯一 `execute` 是 `alter role authenticator ...`，属配置语句）；
- `revoke all ... from public, anon`；判定函数按需 `grant execute ... to authenticated, service_role`；
- 策略内 `auth.uid()` 一律 `(select auth.uid())`；不对同表子查询。

---

## 4. 逐表策略清单（迁移中的真实策略名）

### 4.1 `public`

| 表 | 策略 | 动作/角色 | 判定 |
|---|---|---|---|
| `profiles` | `profiles_select_self` | select authenticated | `id = (select auth.uid())` |
| | `profiles_insert_self` | insert authenticated | `id = (select auth.uid())` |
| | `profiles_update_self` | update authenticated | using + with check：`id = 本人` |
| | `profiles_select_platform_staff` | select authenticated | `is_platform_admin() or is_support()`（0015 追加） |
| `platform_roles` | `platform_roles_select_staff` | select authenticated | `is_platform_admin() or is_support()`（无写策略） |
| `organizations` | `organizations_select_member` | select authenticated | `is_org_member(id) or platform staff` |
| | `organizations_update_manager` | update authenticated | `has_org_role(id, {owner,admin})` |
| `organization_members` | `organization_members_select_member` | select authenticated | 本机构成员 / 本人 / 平台 staff（无写策略） |
| `classes` | `classes_select` | select authenticated | `is_class_member(id) or can_review_class(id) or platform staff` |
| | `classes_insert_manager` | insert authenticated | `has_org_role(org_id,{owner,admin,coach}) and created_by=本人` |
| | `classes_update_manager` | update authenticated | `can_manage_class(id)` |
| `class_members` | `class_members_select` | select authenticated | `is_class_member / can_review_class / platform staff`（无写策略） |
| `invites` | `invites_select_managers` | select authenticated | `has_org_role(org_id,{owner,admin}) or created_by=本人 or platform staff` |
| | `invites_update_revoke`（0016） | update authenticated | using：`has_org_role(org_id,{owner,admin,coach})` 且 `revoked_at is null`；with check：`revoked_at is not null`（配合列级 GRANT `update (revoked_at)` = 只允许撤销） |

### 4.2 `training` 题库/题单/市场

| 表 | 策略 | 动作/角色 | 判定 |
|---|---|---|---|
| `oj_platforms` | `_select_all` | select anon,authenticated | `true` |
| | `_insert_admin` / `_update_admin` / `_delete_admin` | 写 authenticated | `is_platform_admin()` |
| `problems` | `problems_select_all` | select anon,authenticated | `true` |
| | `problems_insert_coach` | insert | `can_write_problem_bank() and created_by=本人` |
| | `problems_update_coach` | update | `can_write_problem_bank()` |
| | `problems_delete_admin` | delete | `is_platform_admin()` |
| `tags` | `tags_select_all` | select anon,authenticated | `true` |
| | `tags_insert_coach` / `tags_update_coach` | insert/update | `can_write_problem_bank()` |
| | `tags_delete_admin` | delete | `is_platform_admin()` |
| `problem_tags` | `_select_all` | select anon,authenticated | `true` |
| | `_insert_coach` | insert | `can_write_problem_bank()` |
| | `_delete_coach` | delete | `can_write_problem_bank() or is_platform_admin()` |
| `training_sets` | `training_sets_select_member` | select authenticated | `can_read_training_set(id)` |
| | `training_sets_select_public` | select **anon** | `visibility='public'` 且存在 approved 上架 |
| | `training_sets_insert_manager` | insert | `has_org_role(org_id,{owner,admin,coach}) and owner_id=本人` |
| | `training_sets_update_manager` | update | `can_manage_training_set(id)` |
| `training_set_versions` | `_select_member` | select authenticated | `can_read_training_set_version(id)` |
| | `_select_public` | select anon | `status='published'` 且该版本存在 approved 上架 |
| | `_insert_manager` | insert | 可管理题单 且 `created_by=本人` |
| | `_update_manager` / `_delete_manager` | update/delete | `can_manage_training_set_version(id)` + 触发器不可变 |
| `training_set_sections` / `training_set_items` | `_select_member` / `_select_public` | select | 版本可读；anon 见"版本存在"（跨表 EXISTS） |
| | `_insert/update/delete_manager` | 写 | `can_manage_training_set_version(version_id)` + 触发器（0105 拦 UPDATE/DELETE；**0111 起 INSERT 仅允许 `draft` 版本**，items 的 `section_id` 必须同版本） |
| `training_set_publications` | `_select_public` | select anon,authenticated | `status='approved'` |
| | `_select_manager` | select authenticated | `can_manage_training_set(training_set_id) or platform staff` |
| | `_insert_manager` | insert | `can_manage_training_set(...) and status in ('draft','pending_review')` |
| | `_update_manager` | update | 可管理题单或平台 staff（触发器再拦截审批字段） |
| `training_set_favorites` | `_select_self` / `_insert_self` / `_delete_self` | 本人 | `user_id=本人`（insert 另需可读该题单） |
| `training_set_copies` | `training_set_copies_select` | select authenticated | 源或目标题单可读，或 platform_admin（无写策略，写只经 RPC） |

### 4.3 `training` 任务/提交/比赛/通知

| 表 | 策略 | 动作/角色 | 判定 |
|---|---|---|---|
| `assignments` | `assignments_select` | select | 接收人 / 管理 / 审核 / 平台 staff |
| | `assignments_insert_manager` | insert | `has_org_role(org_id,{owner,admin,coach}) and created_by=本人` |
| | `assignments_update_manager` | update | `can_manage_assignment(id) and status<>'archived'` |
| `assignment_targets` | `_select` | select | 管理 / 审核 / 接收人 / platform_admin |
| `assignment_recipients` | `_select` | select | `student_id=本人` / 管理 / 审核 / platform_admin |
| `assignment_recipient_sources` | `_select` | select | 跨表 EXISTS 内层 `assignment_recipients` RLS 生效（学生只见自己） |
| `assignment_sections` / `assignment_items` | `_select` | select | 管理 / 审核 / 接收人 / platform_admin |
| | `_insert/_update/_delete_draft` | 写 | `can_manage_assignment(...) and is_draft_assignment(...)` |
| `student_submissions` | `student_submissions_select` | select | 本人 / `can_review_submission` / 管理 / 审核 / 平台 staff（**无写策略**，写只经 RPC） |
| `coach_reviews` | `coach_reviews_select` | select | 跨表 EXISTS：可见的提交（内层 `student_submissions` RLS 生效） |
| `student_task_progress` | `_select` | select | 本人 / 管理 / 审核 / 平台 staff（无写策略） |
| `notifications` | `notifications_select_self` | select | `user_id=本人` |
| | `notifications_update_self` | update | `user_id=本人`（列级 GRANT 仅 `read_at`） |
| `contest_configs` | `_select` | select | `can_view_contest` / 管理 / 平台 staff |
| | `_insert_manager` | insert | `can_manage_assignment(...) and score_confirmed_at is null` |
| | `_update_manager` | update | 同上（确认后不可改） |
| `contest_score_events` | `_select` | select | `is_contest_event_visible(assignment_id, created_at)` / 平台 staff（无写策略） |
| `audit_logs` | `audit_logs_select_managers` | select | 本机构 (owner,admin) / platform staff（无写策略） |

### 4.4 列级授权（防越权改关键列）

| 表 | `UPDATE` 授权列 | 未授权列（只能由 RPC/触发器改） |
|---|---|---|
| `profiles` | `display_name, real_name, avatar_url, bio, locale, timezone` | `id`（且 INSERT 需 id=本人） |
| `organizations` | `name, description, logo_url` | `slug, status, created_by` |
| `classes` | `name, code, description, term, status` | `org_id, created_by` |
| `training_sets` | `title, description, visibility, status` | `org_id, owner_id, latest_version_id` |
| `training_set_versions` | `title_snapshot, description_snapshot, note, parent_version_id` | `status, version_no, published_at, checksum, training_set_id, created_by` |
| `training_set_publications` | `title, summary, category, status, submitted_at, review_note` | `training_set_id, version_id, slug, license, reviewed_by, reviewed_at` |
| `assignments` | `title, description, assignment_type, source_training_set_id, source_version_id, start_at, due_at, allow_late, late_until_at` | `org_id, created_by, status, published_at`（状态变更只经 RPC：`publish_assignment` / `close_assignment` / `archive_assignment`） |
| `notifications` | `read_at` | 其他 |
| `contest_configs` | `duration_seconds, scoring_mode, penalty_seconds, scoreboard_visibility, freeze_seconds, rules_md` | `assignment_id, score_confirmed_at` |
| `student_submissions` / `coach_reviews` / `student_task_progress` / `contest_score_events` / `audit_logs` / `assignment_recipients` / `assignment_recipient_sources` / `assignment_targets` | **无 UPDATE 授权**（客户端只读） | — |

---

## 5. 不可变与只追加

| 对象 | 策略层 | 触发器层 |
|---|---|---|
| `training_set_versions`（published） | `can_manage` 读，写策略仍存在但被触发器覆盖 | `training_set_versions_immutable`：published 后仅允许 `→archived` 且其他字段完全一致；DELETE 拒绝（42501） |
| `training_set_sections` / `training_set_items`（父版本 published） | 写策略按版本可管理 | `training_set_sections_immutable` / `training_set_items_immutable`：拒绝改/删/移动 |
| `training_set_sections` / `training_set_items`（INSERT） | 写策略按版本可管理 | （0111）`training_set_sections_insert_draft` / `training_set_items_insert_draft`：只允许向 `draft` 版本 INSERT（published/archived 拒绝 42501）；`training_set_items_section_version_guard`：items 的 `section_id` 必须同版本 |
| `coach_reviews` | 无 UPDATE/DELETE 策略 | `coach_reviews_append_only` → `reject_mutation()` 42501 |
| `contest_score_events` | 无 UPDATE/DELETE 策略 | `contest_score_events_append_only` |
| `audit_logs` | 无 INSERT/UPDATE/DELETE 策略（写只经 `write_audit` definer 函数） | `audit_logs_append_only` |

---

## 6. 威胁模型（STRIDE）

| 威胁 | 场景 | 控制 | 验证 |
|---|---|---|---|
| Spoofing | 伪造他人会话/JWT | Supabase Auth + HttpOnly Cookie（`@supabase/ssr`）+ 服务端 `getUser()` | 手动 |
| Tampering | 学生改 `student_submissions.status='verified'` | 表无 UPDATE 授权/策略；仅 RPC 可写 | `0200_assignment_flow_rls.test.sql`（T-04 类用例） |
| Tampering | 改已发布题单版本 | 策略 + 触发器双保险 | `0100_problem_bank_rls.test.sql`（T-11 类） |
| Repudiation | 教练否认审核 | `coach_reviews` + `audit_logs` 只追加 | 结构断言 + 触发器检查 |
| Info disclosure | 跨机构读私有题单/任务/提交 | 租户隔离策略 + 页面 404 | `0001_public_tenant_isolation.test.sql` |
| Info disclosure | 市场泄露机构内部数据 | 仅 approved 出版本 + `list_marketplace` 固定字段白名单 | `0100_problem_bank_rls.test.sql` |
| Info disclosure | 提交凭证越权 | 私有 bucket + 路径前缀策略 + 签名 URL | `0209` 策略（Storage 需真实 Supabase 验证） |
| DoS | 暴力枚举邀请码/刷提交 | 64 hex 高熵码 + 哈希存储 + 唯一约束；限流函数已就绪（未接入） | 手动 + 后续接入 |
| EoP | 学生自升 admin/owner | 角色写入只经 RPC + 层级校验 + 平台角色无客户端写策略 | `0001` / `0400_hardening` 用例 |
| EoP | `search_path` 注入提权 | 所有 definer 函数 `set search_path=''` | verify-db 结构断言 PASS |
| EoP | anon 访问 `app_private` | `revoke all on schema app_private from public, anon` | verify-db 结构断言 PASS |
| 误用 | 服务端 service_role 越权 | 使用点仅剩 1 处（`app/(admin)/admin/audit-logs/export/route.ts` 写导出审计，`requirePlatformStaff()` 先行 + 注释说明，属**受控保留**，见 §7.1）；`features/admin` 已全部走 0015 RPC | 代码评审 |

---

## 7. 已知问题与受控保留（本快照）

> 状态说明：**S-01 / S-02 / S-03 已修复**（迁移 0016 / 0210 + admin 代码切到 0015 RPC）；S-04~S-08 为已知限制/待改进项；§7.1 记录唯一的 `service_role` 受控保留点（不是缺陷）。

| # | 问题 | 证据 | 影响 / 状态 |
|---|---|---|---|
| S-01 | 邀请码撤销不可用 | **✅ 已修复（0016）**：列级 `grant update (revoked_at)` + RLS 策略 `invites_update_revoke`；应用端 `features/invites/actions.ts` 直接 UPDATE 现可成功 | 已闭环 |
| S-02 | 任务归档不可用 | **✅ 已修复（0210 + 应用端）**：新增 `training.archive_assignment(uuid)`（SECURITY DEFINER，仅 draft/closed 可归档，写审计）；`features/assignments/actions.ts` 的 `archiveAssignmentAction` 已调用该 RPC，任务详情页提供「归档」按钮（published 需先结束） | 已闭环 |
| S-03 | 平台角色两条写入路径 | **✅ 已修复（0015 RPC）**：`features/admin/actions.ts` 已改调 `grant_platform_role` / `revoke_platform_role`，无 service_role 直写 | 已闭环 |
| S-04 | `profiles` 平台可见面比设计宽 | `profiles_select_platform_staff` 允许平台 staff 读全表 | 可接受（审计/排障需要），0015 已注释说明 |
| S-05 | 限流未接入 | `consume_rate_limit` 仅授予 service_role，应用未调用 | 登录/兑换/登记暂无限流；Phase 5 后续接入 |
| S-06 | Storage 策略未在 PGlite 验证 | `do $$ if storage exists ... $$` 在 PGlite 跳过 | 上传越权仅靠代码评审；真实 Supabase 补 T-09 |
| S-07 | `contest_configs` 创建非原子 | `features/contests/actions.ts`：`create_assignment` 后单独 insert config，失败则重定向 `?config=failed` | 极端情况下产生无配置的 contest 草稿 |
| S-08 | `verify-db.mjs` 视图断言只覆盖 2 个视图 | `EXPECTED_VIEWS` 未含 0400 的两个分析视图 | 分析视图漏检；建议补充断言 |

### 7.1 受控保留：唯一的 `service_role` 使用点（非缺陷）

`app/(admin)/admin/audit-logs/export/route.ts` 在导出审计 CSV 时用 service_role 客户端向 `training.audit_logs` 追加一行 `platform.audit.exported`。保留理由：

1. `training.audit_logs` 是只追加表，**无客户端 INSERT 策略**（写只经 `app_private.write_audit`），会话客户端无法写审计；
2. 该 Route Handler 在读取/写入前先执行 `requirePlatformStaff()`（无平台角色直接 404）；
3. 只写非敏感字段（筛选摘要 + 行数），失败不阻断下载（仅记录日志）；
4. 代码注释已说明原因（见文件头注释）。

其余 `features/**` 写操作已全部走 RLS/RPC；`lib/supabase/admin.ts` 不再被平台角色/审计以外的业务代码引用。

---

## 8. 安全测试清单与执行结果

### 8.1 测试文件（`supabase/tests/`）

| 文件 | 覆盖目标 | 断言形式 |
|---|---|---|
| `0000_fixture.sql` | 构造机构 A/B、教练/学生/平台账号、题单/任务/提交数据 | `do $$ ... raise exception` 断言 |
| `0001_public_tenant_isolation.test.sql` | T-01 跨机构隔离、T-02 跨班级、T-06 提权、机构/班级可见性 | 同上 |
| `0100_problem_bank_rls.test.sql` | T-07 公开题单权限、T-08 私有题单泄露、T-11 发布版本不可变、题库共享读取 | 同上 |
| `0200_assignment_flow_rls.test.sql` | T-04 学生伪造验证、T-05 教练越权审核、T-10 多班去重、T-13 通知已读 | 同上 |
| `0300_contest_rls.test.sql` | T-16 榜单可见性/冻结/成绩确认 | 同上 |
| `0400_hardening.test.sql` | T-14 审计只追加、T-15 平台管理员审计/平台角色 RPC、上架审批越权 | 同上 |
| `0500_invite_flow.test.sql` | T-12 邀请码攻击（伪造码/明文不落库/次数上限/正常兑换）、撤销授权、兑换不提权 | 同上 |

执行器：`node scripts/verify-db.mjs`（`npm run test:db`）——PGlite 重放 **49 个迁移** → 结构断言 → 逐个测试文件执行 `do $$ ... raise exception ... $$` 断言并统计 PASS/FAIL。

### 8.2 最近一次实际执行结果（2026-12-12，本快照）

执行命令：`node scripts/verify-db.mjs`（= `npm run test:db`），**结果 PASS**：

| 项 | 结果 |
|---|---|
| 迁移重放 | **49 个文件**全部 OK |
| 迁移静态检查 | PASS（无 DROP TABLE / DROP DATABASE / DROP SCHEMA public CASCADE / 修改 auth 表结构） |
| 结构断言 | **14 项 PASS / 0 FAIL**（RLS 开启、**7 个只追加/不可变/INSERT 守卫触发器**、**27 个 RPC**、2 个视图存在、definer 函数 search_path、anon 无 `app_private` usage、RPC 可调用） |
| RLS 安全断言 | 7 个测试文件、**57 条断言全部通过**：`0001` 7/7、`0100` 12/12、`0200` 13/13、`0300` 3/3、`0400` 13/13、`0500` 9/9（`0000_fixture.sql` 为准备脚本，0 条断言） |
| 失败项 | 0 |

> 说明：该执行环境为 PGlite（PostgreSQL WASM）。Storage 策略块在无 `storage` schema 时跳过，因此 **Storage 越权（T-09）未在本轮验证**，需在真实 Supabase 项目按 §8.3 补测。完整执行记录与未覆盖项见 `docs/TEST_REPORT.md`。

### 8.3 上线前手工验证清单（真实 Supabase 项目，需凭据）

- [ ] `information_schema` 逐表断言：`public`/`training` 所有业务表 `relrowsecurity = true` 且每表至少 1 条 SELECT 策略；
- [ ] `pg_proc` 回查：`app_private` 所有 `prosecdef` 函数 `proconfig` 含 `search_path=`；
- [ ] `has_schema_privilege('anon','app_private','usage') = false`；
- [ ] Exposed Schemas 含 `public`、`training`（Dashboard → API Settings）；
- [ ] 学生网络面板确认 `student_submissions` 无写入端点（只有 `register_submission` RPC）；
- [ ] `grep -r "createAdminClient\|service_role" apps packages` 仅命中 `lib/supabase/admin.ts`、`app/(admin)/admin/audit-logs/export/route.ts`（受控保留，见 §7.1）与注释；
- [ ] 真实多角色走查：机构 A 教练访问机构 B 的 `/org/...` → 404；学生访问 `/coach/*` → 无权限页；
- [ ] Storage：学生无法写 B 机构路径、无法读他人凭证（真实项目 T-09）；
- [ ] 邀请码：过期/超次数/伪造码全部失败且错误信息不泄露存在性。

---

## 9. 安全上线检查清单（数据库侧）

- [ ] 所有 SECURITY DEFINER 函数固定 `search_path=''`（verify-db 已 PASS）
- [ ] `app_private` 对 anon 完全封禁（verify-db 已 PASS）
- [ ] 每张业务表 RLS 开启（verify-db 已 PASS）
- [ ] 不可变/只追加/INSERT 守卫触发器存在（verify-db 已 PASS：7 个）
- [ ] 角色字段无客户端 UPDATE 策略（`platform_roles`/`organization_members`/`class_members` 均无写策略）
- [ ] 平台角色只能经 bootstrap SQL 或 RPC 写入
- [ ] `auth.users` / `auth.identities` 结构未被迁移修改（verify-db 静态检查 PASS）
- [ ] 迁移中无 `DROP TABLE` / `DROP DATABASE` / `DROP SCHEMA public CASCADE`（verify-db 静态检查 PASS）
- [ ] 生产迁移前完成备份 + PITR 确认（见 `docs/DEPLOYMENT.md`）
- [ ] 安全测试全绿（T-01–T-16）后才可上生产；当前状态见 `docs/TEST_REPORT.md`

---

*文档版本 2026-12-12 · 对应仓库快照。*
