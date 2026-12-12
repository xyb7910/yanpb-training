# DATABASE_SCHEMA — 数据库结构（以迁移 SQL 为唯一真相）

> 文档版本 2026-12-12 · 对应仓库快照。
> 事实来源：`supabase/migrations/*.sql`（**49 个文件**，全部在本快照内通过 PGlite 重放，见 `docs/TEST_REPORT.md`）。
> 命名基线遵循 Phase 0 `docs/database/existing-schema.md`；**凡与设计文档不一致处以本文件（即迁移）为准**，差异见 §7。

---

## 1. 总览

| Schema | 表 | 视图 | 暴露 | 说明 |
|---|---|---|---|---|
| `public` | 7 | 0 | ✅ | 身份与租户底座 |
| `training` | 24 | 4 | ✅（需加入 Exposed Schemas） | 训练业务 |
| `app_private` | 3（内部） | 0 | ❌ | 限流桶、审计保留记录、机构额度占位 |

通用约定（迁移实际实现）：

- 主键统一 `id uuid primary key default gen_random_uuid()`（少数纯关联表用复合主键：`problem_tags`、`training_set_favorites`、`rate_limit_buckets`）。
- 时间列统一 `timestamptz`；`created_at not null default now()`；可变表有 `updated_at` + `set_updated_at()` 触发器。
- 枚举一律 `text + check`（无 PG enum 类型）。
- 外键 `on delete` 策略：从属关系 `cascade`；引用型 `restrict` / `set null`（逐表注明）。
- 软删除：`status` / `archived_at`（invites 用 `revoked_at`），不做物理删除。

---

## 2. `public` schema（7 表）

### 2.1 `public.profiles` — 全平台唯一业务用户档案

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK，`references auth.users(id) on delete cascade` | 与 Auth 用户 1:1 |
| `display_name` | text | not null，`char_length(btrim(...)) between 1 and 40` | 注册触发器从 `raw_user_meta_data.display_name` 或邮箱前缀生成 |
| `real_name` | text | null，≤40 | |
| `avatar_url` | text | null | Storage `avatars` |
| `bio` | text | null，≤300 | |
| `locale` | text | not null default `'zh-CN'` | |
| `timezone` | text | not null default `'Asia/Shanghai'` | |
| `created_at` | timestamptz | not null default now() | |
| `updated_at` | timestamptz | not null default now() | 触发器 `profiles_set_updated_at` |

外键：`id → auth.users(id)` cascade。
触发器：`on_auth_user_created`（after insert on `auth.users` → `app_private.handle_new_user()`，只写 id/display_name，不写角色）。
索引：PK；无额外索引（Phase 0 提到的 `pg_trgm` 搜索索引未建）。

### 2.2 `public.platform_roles` — 平台岗位

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK default gen_random_uuid() |
| `user_id` | uuid | not null → `public.profiles(id)` cascade |
| `role` | text | not null，check in (`platform_admin`,`support`) |
| `granted_by` | uuid | → `profiles(id)` on delete set null |
| `granted_at` | timestamptz | not null default now() |
| `note` | text | null，≤200 |

唯一：`unique(user_id, role)`。索引：`platform_roles_role_idx(role)`、`platform_roles_user_idx(user_id)`。
写入路径：受控 SQL bootstrap 或 `public.grant_platform_role()` / `public.revoke_platform_role()`（0015，仅 platform_admin，写审计，禁止撤销最后一个 platform_admin）。

### 2.3 `public.organizations` — 机构（租户边界）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `slug` | text | not null unique，`^[a-z0-9][a-z0-9-]{2,39}$` |
| `name` | text | not null，1–80 |
| `description` | text | null，≤500 |
| `logo_url` | text | null |
| `status` | text | not null default `'active'`，check in (`active`,`suspended`) |
| `created_by` | uuid | not null → `profiles(id)` restrict |
| `created_at` / `updated_at` | timestamptz | not null default now() |

触发器：`organizations_set_updated_at`。无 insert 策略（创建只经 `create_organization` RPC）。

### 2.4 `public.organization_members` — 机构成员

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → `organizations(id)` cascade |
| `user_id` | uuid | not null → `profiles(id)` cascade |
| `role` | text | not null，check in (`owner`,`admin`,`coach`,`assistant`,`student`) |
| `status` | text | not null default `'active'`，check in (`active`,`invited`,`removed`) |
| `joined_at` | timestamptz | not null default now() |
| `removed_at` | timestamptz | null |

唯一：`unique(org_id, user_id)`。
索引：`organization_members_user_idx(user_id)`、`organization_members_org_role_idx(org_id, role)`、`organization_members_active_idx(org_id, user_id) where status='active'`。
写入：仅 RPC（`create_organization`、`redeem_invite`、`change_member_role`、`remove_member`、`transfer_ownership`）。

### 2.5 `public.classes` — 班级

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → `organizations(id)` cascade |
| `name` | text | not null，1–60 |
| `code` | text | not null，1–20 |
| `description` | text | null，≤300 |
| `term` | text | null，≤40（如 2026 秋） |
| `status` | text | not null default `'active'`，check in (`active`,`archived`) |
| `created_by` | uuid | not null → `profiles(id)` restrict |
| `created_at` / `updated_at` | timestamptz | not null default now() |

唯一：`unique(org_id, code)`。索引：`classes_org_status_idx(org_id, status)`。触发器：`classes_set_updated_at`。

### 2.6 `public.class_members` — 班级成员

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `class_id` | uuid | not null → `classes(id)` cascade |
| `user_id` | uuid | not null → `profiles(id)` cascade |
| `role` | text | not null，check in (`instructor`,`assistant`,`student`) |
| `status` | text | not null default `'active'`，check in (`active`,`invited`,`removed`) |
| `joined_at` | timestamptz | not null default now() |

唯一：`unique(class_id, user_id)`。
索引：`class_members_user_idx(user_id)`、`class_members_class_role_idx(class_id, role)`、`class_members_active_idx(class_id, user_id) where status='active'`。
写入：仅 RPC（`add_class_member` / `remove_class_member` / `redeem_invite` 班级范围）。

### 2.7 `public.invites` — 邀请码（仅哈希存储）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → `organizations(id)` cascade |
| `scope` | text | not null，check in (`org`,`class`) |
| `class_id` | uuid | → `classes(id)` cascade；`scope='class'` 时必填（`invites_scope_class_check`） |
| `role` | text | not null（**无 CHECK**；合法值由 `create_invite` RPC 按 scope 校验） |
| `code_hash` | text | not null unique，`char_length = 64`（SHA-256 hex） |
| `code_hint` | text | not null，1–8（明文前 4 位） |
| `created_by` | uuid | not null → `profiles(id)` restrict |
| `expires_at` | timestamptz | not null |
| `max_uses` | int | not null default 1，check 1–500 |
| `used_count` | int | not null default 0，check ≥0；`used_count <= max_uses`（`invites_used_within_max`） |
| `revoked_at` | timestamptz | null |
| `created_at` | timestamptz | not null default now() |

索引：`invites_org_created_idx(org_id, created_at desc)`、`invites_expires_idx(expires_at)`、`invites_class_idx(class_id) where class_id is not null`。
写入：`create_invite` RPC（只存哈希，明文仅返回一次）；`redeem_invite` RPC（`for update` 锁行、原子自增）；**撤销（0016）**：客户端直接 `UPDATE revoked_at`，授权为列级 `grant update (revoked_at) ... to authenticated` + RLS 策略 `invites_update_revoke`（机构 owner/admin/coach，且仅未撤销→非空 `revoked_at`）。

---

## 3. `training` schema（24 表 + 4 视图）

### 3.1 题库

#### `training.oj_platforms` — OJ 平台注册表

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `key` | text | not null unique，`^[a-z0-9][a-z0-9_-]{1,39}$` |
| `name` | text | not null，1–60 |
| `homepage_url` | text | not null，`^https?://` |
| `allowed_hosts` | text[] | not null default `{}`（SSRF 白名单；空数组 = 仅平台管理员可录入该平台题目） |
| `url_pattern` | text | null |
| `created_at` | timestamptz | not null default now() |

参考数据 8 条：luogu、codeforces、atcoder、csp、noip、gesp、noi、custom（`0109_reference_data.sql`，幂等 upsert，生产也执行）。

#### `training.problems` — 统一题库（平台级共享，无 `org_id`）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `platform_id` | uuid | not null → `oj_platforms(id)` restrict |
| `external_id` | text | not null，1–80 |
| `title` | text | not null，1–200 |
| `url` | text | not null，`^https?://`；触发器 `problems_validate_url` 校验域名 ∈ 平台 `allowed_hosts` |
| `difficulty_original` | text | null，≤40 |
| `difficulty_internal` | smallint | null，check 1–10 |
| `competition_tags` | text[] | not null default `{}` |
| `summary` | text | null，≤1000（自写摘要，不存第三方完整题面） |
| `created_by` | uuid | not null → `profiles(id)` restrict |
| `created_at` / `updated_at` | timestamptz | not null default now() |

唯一：`unique(platform_id, external_id)`。
索引：`problems_external_id_idx(external_id)`、`problems_difficulty_idx(difficulty_internal)`、`problems_competition_tags_idx` GIN、`problems_platform_idx(platform_id)`。
触发器：`problems_set_updated_at`、`problems_validate_url`（before insert/update of url, platform_id）。

#### `training.tags`

| 列 | 类型 | 约束 |
|---|---|---|
| `id` | uuid | PK |
| `kind` | text | check in (`knowledge`,`algorithm`,`competition`) |
| `name` | text | 1–40 |
| `slug` | text | `^[a-z0-9][a-z0-9-]{0,59}$` |
| `created_at` | timestamptz | not null default now() |

唯一：`unique(kind, slug)`。索引：`tags_kind_idx(kind)`。参考数据：15 个算法标签 + 6 个竞赛标签（0109）。

#### `training.problem_tags`

`problem_id → problems(id) cascade`、`tag_id → tags(id) cascade`、`created_at`。PK `(problem_id, tag_id)`；索引 `problem_tags_tag_idx(tag_id)`。

### 3.2 题单与不可变版本

#### `training.training_sets` — 题单（机构资产）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → `organizations(id)` cascade |
| `owner_id` | uuid | not null → `profiles(id)` restrict |
| `title` | text | not null，1–120 |
| `description` | text | null，≤2000 |
| `visibility` | text | not null default `'private'`，check in (`private`,`team`,`public`) |
| `status` | text | not null default `'active'`，check in (`active`,`archived`) |
| `latest_version_id` | uuid | null → `training_set_versions(id)` set null（延迟外键） |
| `created_at` / `updated_at` | timestamptz | not null default now() |

索引：`training_sets_org_visibility_idx(org_id, visibility)`、`training_sets_owner_idx(owner_id)`、`training_sets_updated_idx(updated_at desc)`。

#### `training.training_set_versions` — 不可变版本

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `training_set_id` | uuid | not null → `training_sets(id)` cascade |
| `version_no` | int | not null default 0，由触发器 `assign_version_no` 自动分配 `max+1` |
| `status` | text | not null default `'draft'`，check in (`draft`,`published`,`archived`) |
| `title_snapshot` | text | not null，1–120 |
| `description_snapshot` | text | null，≤2000 |
| `created_by` | uuid | not null → `profiles(id)` restrict |
| `created_at` | timestamptz | not null default now() |
| `published_at` | timestamptz | `status='published'` 时必填（`training_set_versions_published_at_check`） |
| `checksum` | text | 发布时 sections+items 规范化 JSON 的 sha256 |
| `parent_version_id` | uuid | → 自身 set null |
| `note` | text | null，≤500 |

唯一：`unique(training_set_id, version_no)`。
索引：`training_set_versions_set_published_idx(training_set_id, published_at desc)`、`training_set_versions_status_idx(status)`。
不可变：策略限制 + 触发器 `training_set_versions_immutable`（published 后唯一允许 `published → archived` 且其他字段完全不变；DELETE 拒绝）。

#### `training.training_set_sections`

`version_id → versions(id) cascade`、`title` 1–60、`sort_order` not null default 0、`created_at`。唯一 `(version_id, sort_order)`。触发器：`training_set_sections_immutable`（父版本 published 后禁改/删）、`training_set_sections_insert_draft`（0111：只允许向 `draft` 版本 INSERT，否则 42501）。

#### `training.training_set_items`

| 列 | 类型 | 约束 |
|---|---|---|
| `id` | uuid | PK |
| `version_id` | uuid | not null → versions cascade |
| `section_id` | uuid | null → sections cascade |
| `problem_id` | uuid | not null → problems restrict |
| `item_type` | text | default `'required'`，check in (`required`,`optional`,`challenge`) |
| `sort_order` | int | not null default 0 |
| `note` | text | null，≤500 |

唯一：`unique(version_id, problem_id)`。索引：`training_set_items_version_order_idx(version_id, section_id, sort_order)`、`training_set_items_problem_idx(problem_id)`。触发器：`training_set_items_immutable`（父版本 published 后禁改/删）；`training_set_items_insert_draft`（0111：只允许向 `draft` 版本 INSERT）；`training_set_items_section_version_guard`（0111：`section_id` 必须与 `version_id` 同版本）。

### 3.3 公开市场

#### `training.training_set_publications`

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `training_set_id` | uuid | not null → training_sets restrict |
| `version_id` | uuid | not null → training_set_versions restrict |
| `slug` | text | not null unique，`^[a-z0-9][a-z0-9-]{2,79}$` |
| `title` | text | not null，1–120 |
| `summary` | text | null，≤500 |
| `category` | text | null，≤40 |
| `license` | text | not null，check in (`cc-by-nc-sa-4.0`,`cc-by-4.0`,`all-rights-reserved`) |
| `status` | text | not null default `'pending_review'`，check in (`draft`,`pending_review`,`approved`,`rejected`,`withdrawn`) |
| `submitted_at` | timestamptz | null |
| `reviewed_by` | uuid | → profiles set null |
| `reviewed_at` | timestamptz | null |
| `review_note` | text | null，≤500 |
| `created_at` / `updated_at` | timestamptz | not null default now() |

索引：`training_set_publications_status_category_idx(status, category)`、`training_set_publications_set_idx(training_set_id)`、部分唯一索引 `training_set_publications_active_uidx(training_set_id) where status in ('pending_review','approved')`（一个题单同时只允许一条在架/待审）。
触发器：`training_set_publications_set_updated_at`、`training_set_publications_guard_review`（非平台 staff 不能把状态改成 approved/rejected，也不能写 `reviewed_by/reviewed_at`）。

#### `training.training_set_favorites`

`user_id → profiles cascade`、`training_set_id → training_sets cascade`、`created_at`。PK `(user_id, training_set_id)`；索引 `training_set_favorites_set_idx(training_set_id)`。

#### `training.training_set_copies`

`id`、`source_set_id → training_sets restrict`、`source_version_id → versions restrict`、`target_set_id → training_sets cascade`、`copied_by → profiles restrict`、`license_snapshot text not null`、`created_at`。索引：`training_set_copies_source_idx`、`training_set_copies_target_idx`。写入只经 `training.copy_public_training_set()`。

### 3.4 训练任务

#### `training.assignments`

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → organizations cascade |
| `created_by` | uuid | not null → profiles restrict |
| `title` | text | not null，1–120 |
| `description` | text | null，≤2000 |
| `assignment_type` | text | not null default `'daily_training'`，check in (`daily_training`,`special_training`,`intensive_training`,`contest`) |
| `source_training_set_id` | uuid | → training_sets set null |
| `source_version_id` | uuid | → versions set null |
| `start_at` | timestamptz | null |
| `due_at` | timestamptz | null |
| `allow_late` | boolean | not null default true |
| `late_until_at` | timestamptz | null |
| `status` | text | not null default `'draft'`，check in (`draft`,`published`,`closed`,`archived`) |
| `published_at` | timestamptz | null |
| `created_at` / `updated_at` | timestamptz | not null default now() |

CHECK：`assignments_time_check`（due > start）、`assignments_late_check`（late_until ≥ due）。
索引：`assignments_org_status_due_idx(org_id, status, due_at)`、`assignments_created_by_idx`、`assignments_source_set_idx`（partial）。
状态流转：`draft → published` 经 `publish_assignment`；`published/draft → closed` 经 `close_assignment`；`archived` 由应用端直接 UPDATE（见 §7 已知缺陷）。

#### `training.assignment_targets` — 发布对象快照

| 列 | 类型 | 约束 |
|---|---|---|
| `id` | uuid | PK |
| `assignment_id` | uuid | not null → assignments cascade |
| `target_type` | text | check in (`class`,`student`) |
| `class_id` | uuid | → classes restrict |
| `student_id` | uuid | → profiles restrict |
| `target_label` | text | not null，1–80（快照名） |
| `member_count_snapshot` | int | null，≥0 |
| `created_at` | timestamptz | not null default now() |

CHECK：`(target_type='class') = (class_id is not null)` 且 `(target_type='student') = (student_id is not null)`。
唯一索引（NULL 归一化，哨兵 `00000000-0000-0000-0000-000000000000`）：`assignment_targets_unique_idx(assignment_id, target_type, coalesce(class_id,0), coalesce(student_id,0))`。
索引：`assignment_targets_class_idx(class_id) where not null`、`assignment_targets_student_idx(student_id) where not null`。

#### `training.assignment_recipients` — 去重后的接收人（核心不变式）

`id`、`assignment_id → assignments cascade`、`student_id → profiles restrict`、`status` default `'assigned'` check in (`assigned`,`in_progress`,`completed`,`overdue`,`exempt`)、`assigned_at`、`completed_at`、`updated_at`。
**`unique(assignment_id, student_id)`：同一学生只有一条接收记录。**
索引：`assignment_recipients_student_status_idx(student_id, status)`、`assignment_recipients_assignment_status_idx(assignment_id, status)`。
触发器 `assignment_recipients_set_updated_at`；状态由 `recalculate_progress` 维护。

#### `training.assignment_recipient_sources` — 多来源追溯

`id`、`recipient_id → recipients cascade`、`source_type` check in (`class`,`direct`)、`class_id → classes set null`、`created_at`。
CHECK：`(source_type='class') = (class_id is not null)`。
唯一索引（哨兵归一化）：`assignment_recipient_sources_unique_idx(recipient_id, source_type, coalesce(class_id,0))`；索引 `assignment_recipient_sources_class_idx(class_id) where not null`。

#### `training.assignment_sections`

`id`、`assignment_id → assignments cascade`、`title` 1–60、`sort_order` not null default 0、`created_at`。唯一 `(assignment_id, sort_order)`。

#### `training.assignment_items` — 题目快照

| 列 | 类型 | 约束 |
|---|---|---|
| `id` | uuid | PK |
| `assignment_id` | uuid | not null → assignments cascade |
| `section_id` | uuid | null → assignment_sections cascade |
| `problem_id` | uuid | not null → problems restrict（仅溯源） |
| `platform_key_snapshot` | text | not null |
| `external_id_snapshot` | text | not null |
| `title_snapshot` | text | not null |
| `url_snapshot` | text | not null，`^https?://` |
| `difficulty_snapshot` | text | null |
| `item_type` | text | default `'required'`，check in (`required`,`optional`,`challenge`) |
| `sort_order` | int | not null default 0 |
| `points` | numeric(6,2) | default 0 |
| `created_at` | timestamptz | not null default now() |

唯一：`unique(assignment_id, problem_id)`。索引：`assignment_items_order_idx(assignment_id, section_id, sort_order)`、`assignment_items_problem_idx(problem_id)`。

### 3.5 学生执行与审核

#### `training.student_task_progress` — 每任务每学生一行

`id`、`assignment_id → assignments cascade`、`student_id → profiles restrict`、`items_total int ≥0`、`items_accepted int ≥0`、`items_pending_review int ≥0`、`completion_ratio numeric(5,4) check 0–1`、`last_submission_at`、`updated_at`。
唯一：`unique(assignment_id, student_id)`。索引：`student_task_progress_student_idx(student_id, updated_at desc)`。
写入：**仅** `app_private.recalculate_progress()`（由 `student_submissions` 触发器调用）；客户端只读。

#### `training.student_submissions` — 提交登记（可多次）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `org_id` | uuid | not null → organizations restrict |
| `assignment_id` | uuid | not null → assignments cascade |
| `assignment_item_id` | uuid | not null → assignment_items cascade |
| `student_id` | uuid | not null → profiles restrict |
| `problem_id` | uuid | not null → problems restrict |
| `submission_url` | text | not null，`^https?://`（RPC 另校验域名白名单） |
| `submission_external_id` | text | null，≤80 |
| `self_reported_result` | text | not null，check in (`accepted`,`partial`,`wrong_answer`,`not_submitted`) |
| `status` | text | not null default `'pending_review'`，check in (`pending_review`,`verified`,`rejected`,`superseded`) |
| `current_review_id` | uuid | → `coach_reviews(id)` set null（建表后补的循环 FK） |
| `submitted_at` | timestamptz | not null default now() |
| `created_at` / `updated_at` | timestamptz | not null default now() |

唯一索引：`student_submissions_unique_idx(assignment_item_id, student_id, submission_url)`（防同凭证重复登记）。
索引：`student_submissions_assignment_student_idx(assignment_id, student_id)`、`student_submissions_status_idx(status)`、`student_submissions_student_created_idx(student_id, created_at desc)`、`student_submissions_pending_review_idx(org_id, created_at) where status='pending_review'`（0401）。
写入：仅 `register_submission` / `review_submission`（客户端只授 SELECT）。
触发器：`student_submissions_set_updated_at`、`student_submissions_recalc_progress`（after insert or update of status）。

#### `training.coach_reviews` — 教练审核（只追加）

`id`、`submission_id → student_submissions cascade`、`reviewer_id → profiles restrict`、`decision` check in (`verified_accepted`,`verified_partial`,`rejected`)、`score numeric(6,2) null ≥0`、`comment` null ≤1000、`created_at`。
索引：`coach_reviews_submission_idx(submission_id, created_at desc)`、`coach_reviews_reviewer_idx(reviewer_id, created_at desc)`。
只追加：无 UPDATE/DELETE 策略 + 触发器 `coach_reviews_append_only`（`reject_mutation`，42501）。

### 3.6 模拟赛

#### `training.contest_configs` — 1:1 assignments

| 列 | 类型 | 约束/默认 |
|---|---|---|
| `id` | uuid | PK |
| `assignment_id` | uuid | not null **unique** → assignments cascade |
| `duration_seconds` | int | not null，check 600–86400 |
| `scoring_mode` | text | not null default `'ioi'`，check in (`ioi`,`icpc`,`custom`) |
| `penalty_seconds` | int | not null default 1200，≥0 |
| `scoreboard_visibility` | text | not null default `'participants'`，check in (`public`,`participants`,`coaches`,`hidden`) |
| `freeze_seconds` | int | not null default 0，≥0 |
| `rules_md` | text | null，≤5000 |
| `score_confirmed_at` | timestamptz | null |
| `created_at` / `updated_at` | timestamptz | not null default now() |

触发器：`contest_configs_set_updated_at`、`contest_configs_guard_type`（任务必须 `assignment_type='contest'`）。

#### `training.contest_score_events` — 成绩事件（只追加）

`id`、`assignment_id → assignments cascade`、`student_id → profiles restrict`、`submission_id → student_submissions set null`、`assignment_item_id → assignment_items set null`、`event_type` check in (`score`,`penalty`,`freeze`,`confirm`,`adjust`)、`score_delta numeric(6,2) default 0`、`penalty_delta int default 0`、`reason` null ≤300、`created_by → profiles set null`、`created_at`。
索引：`contest_score_events_assignment_student_idx(assignment_id, student_id)`、`contest_score_events_assignment_created_idx(assignment_id, created_at)`。
只追加：无 UPDATE/DELETE 策略 + 触发器 `contest_score_events_append_only`。

### 3.7 通知与审计

#### `training.notifications`

`id`、`user_id → profiles cascade`、`org_id → organizations set null`、`type` 1–40、`title` 1–120、`body` null ≤1000、`link_url` null、`read_at` null、`created_at`。
索引：`notifications_user_read_created_idx(user_id, read_at, created_at desc)`、`notifications_org_idx(org_id) where not null`、`notifications_unread_idx(user_id, created_at desc) where read_at is null`（0401）、`notifications_type_idx(user_id, type, created_at desc)`（0401）。
写入：`publish_assignment` / `review_submission` / `app_private.enqueue_notification`（内部，客户端无 INSERT 权限）。

#### `training.audit_logs` — 审计（只追加）

`id`、`org_id → organizations set null`、`actor_id → profiles set null`、`action` not null 1–80（如 `org.member.role_changed`）、`object_type` null ≤60、`object_id` uuid null、`before_summary jsonb`、`after_summary jsonb`、`ip_hash`、`ua_hash`、`created_at`。
索引：`audit_logs_org_created_idx(org_id, created_at desc)`、`audit_logs_actor_created_idx(actor_id, created_at desc)`、`audit_logs_action_created_idx(action, created_at desc)`、`audit_logs_object_idx(object_type, object_id, created_at desc) where object_id not null`（0401）。
只追加：无 INSERT/UPDATE/DELETE 策略（写只经 `app_private.write_audit`）+ 触发器 `audit_logs_append_only`。

### 3.8 视图（全部 `security_invoker = true`）

| 视图 | 字段 | 说明 |
|---|---|---|
| `training.v_contest_scoreboard` | `assignment_id, student_id, display_name, total_score, total_penalty, solved_count, last_event_at` | 事件聚合；受 `contest_score_events` RLS（含冻结窗口 `is_contest_event_visible`）过滤；`display_name` 经 `app_private.profile_display_name()` |
| `training.v_class_assignment_completion` | `class_id, class_name, assignment_id, student_count, completed_count, completion_ratio` | 班级完成率 |
| `training.v_org_assignment_overview` | `org_id, assignment_id, title, assignment_type, status, due_at, recipient_count, completed_count, completion_ratio, submission_count` | 机构任务总览 |
| `training.v_student_training_overview` | `student_id, assignment_id, org_id, title, due_at, recipient_status, items_total, items_accepted, items_pending_review, completion_ratio, last_submission_at` | 学生任务进度 |

视图授权：`grant select ... to authenticated`（无 anon）。

---

## 4. `app_private` schema（不暴露）

| 对象 | 类型 | 字段/说明 |
|---|---|---|
| `rate_limit_buckets` | 表 | `bucket_key text`、`window_start timestamptz`、`hit_count int ≥0`；PK `(bucket_key, window_start)`；RLS 开启 + `revoke all from public, anon, authenticated` |
| `audit_retention_runs` | 表 | `id`、`run_by uuid`、`retain_before`、`eligible_rows bigint ≥0`、`note ≤500`、`created_at`；RLS + revoke |
| `org_quotas` | 表 | `org_id PK → organizations cascade`、`member_limit 200`、`class_limit 50`、`monthly_assignment_limit 200`、`storage_bytes_limit 5 GiB`、`updated_at`；RLS + revoke |
| 函数（**49 个**，含触发器函数） | function | 见 §6 目录与 `docs/API_REFERENCE.md` |

`app_private` 授权基线：

```sql
revoke all on schema app_private from public, anon;
grant usage on schema app_private to authenticated, service_role;  -- 仅 usage，函数按需 execute
grant execute on function app_private.<判定函数>(...) to authenticated, service_role;
-- 内部辅助函数（write_audit / sha256_hex / role_rank / current_user_id / enqueue_notification /
--  recalculate_progress / validate_problem_url / guard_* / assign_version_no / reject_mutation …）不授予 authenticated
```

---

## 5. ER 图

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1 (cascade)"
  profiles ||--o{ platform_roles : "user_id"
  profiles ||--o{ organization_members : "user_id"
  organizations ||--o{ organization_members : "org_id"
  organizations ||--o{ classes : "org_id"
  classes ||--o{ class_members : "class_id"
  profiles ||--o{ class_members : "user_id"
  organizations ||--o{ invites : "org_id"
  classes ||--o{ invites : "class_id (scope=class)"
  oj_platforms ||--o{ problems : "platform_id"
  problems ||--o{ problem_tags : "problem_id"
  tags ||--o{ problem_tags : "tag_id"
  organizations ||--o{ training_sets : "org_id"
  profiles ||--o{ training_sets : "owner_id"
  training_sets ||--o{ training_set_versions : "training_set_id"
  training_sets ||--o| training_set_versions : "latest_version_id"
  training_set_versions ||--o{ training_set_versions : "parent_version_id"
  training_set_versions ||--o{ training_set_sections : "version_id"
  training_set_versions ||--o{ training_set_items : "version_id"
  training_set_sections ||--o{ training_set_items : "section_id"
  problems ||--o{ training_set_items : "problem_id"
  training_sets ||--o{ training_set_publications : "training_set_id"
  training_set_versions ||--o{ training_set_publications : "version_id"
  profiles ||--o{ training_set_favorites : "user_id"
  training_sets ||--o{ training_set_favorites : "training_set_id"
  training_sets ||--o{ training_set_copies : "source/target"
  organizations ||--o{ assignments : "org_id"
  profiles ||--o{ assignments : "created_by"
  training_sets ||--o{ assignments : "source_training_set_id"
  training_set_versions ||--o{ assignments : "source_version_id"
  assignments ||--o{ assignment_targets : "assignment_id"
  classes ||--o{ assignment_targets : "class_id"
  profiles ||--o{ assignment_targets : "student_id"
  assignments ||--o{ assignment_recipients : "assignment_id"
  profiles ||--o{ assignment_recipients : "student_id"
  assignment_recipients ||--o{ assignment_recipient_sources : "recipient_id"
  classes ||--o{ assignment_recipient_sources : "class_id"
  assignments ||--o{ assignment_sections : "assignment_id"
  assignments ||--o{ assignment_items : "assignment_id"
  assignment_sections ||--o{ assignment_items : "section_id"
  problems ||--o{ assignment_items : "problem_id"
  assignments ||--o{ student_task_progress : "assignment_id"
  profiles ||--o{ student_task_progress : "student_id"
  assignments ||--o{ student_submissions : "assignment_id"
  assignment_items ||--o{ student_submissions : "assignment_item_id"
  profiles ||--o{ student_submissions : "student_id"
  problems ||--o{ student_submissions : "problem_id"
  student_submissions ||--o{ coach_reviews : "submission_id"
  coach_reviews ||--o| student_submissions : "current_review_id"
  assignments ||--o| contest_configs : "1:1"
  assignments ||--o{ contest_score_events : "assignment_id"
  profiles ||--o{ contest_score_events : "student_id"
  profiles ||--o{ notifications : "user_id"
  organizations ||--o{ notifications : "org_id"
  organizations ||--o{ audit_logs : "org_id"
  profiles ||--o{ audit_logs : "actor_id"
  organizations ||--o{ org_quotas : "app_private"
```

---

## 6. 枚举值汇总（text + CHECK）

| 域 | 字段 | 允许值 |
|---|---|---|
| 平台角色 | `platform_roles.role` | `platform_admin`, `support` |
| 机构角色 | `organization_members.role` | `owner`, `admin`, `coach`, `assistant`, `student` |
| 成员状态 | `organization_members.status` / `class_members.status` | `active`, `invited`, `removed` |
| 班级角色 | `class_members.role` | `instructor`, `assistant`, `student` |
| 班级状态 | `classes.status` | `active`, `archived` |
| 机构状态 | `organizations.status` | `active`, `suspended` |
| 邀请范围 | `invites.scope` | `org`, `class` |
| 标签种类 | `tags.kind` | `knowledge`, `algorithm`, `competition` |
| 题单可见性 | `training_sets.visibility` | `private`, `team`, `public` |
| 题单/版本状态 | `training_sets.status`；`training_set_versions.status` | `active/archived`；`draft`, `published`, `archived` |
| 题目类型 | `training_set_items.item_type` / `assignment_items.item_type` | `required`, `optional`, `challenge` |
| 上架状态 | `training_set_publications.status` | `draft`, `pending_review`, `approved`, `rejected`, `withdrawn` |
| 许可 | `training_set_publications.license` | `cc-by-nc-sa-4.0`, `cc-by-4.0`, `all-rights-reserved` |
| 任务类型 | `assignments.assignment_type` | `daily_training`, `special_training`, `intensive_training`, `contest` |
| 任务状态 | `assignments.status` | `draft`, `published`, `closed`, `archived` |
| 目标类型 | `assignment_targets.target_type` | `class`, `student` |
| 接收人状态 | `assignment_recipients.status` | `assigned`, `in_progress`, `completed`, `overdue`, `exempt` |
| 来源类型 | `assignment_recipient_sources.source_type` | `class`, `direct` |
| 自报结果 | `student_submissions.self_reported_result` | `accepted`, `partial`, `wrong_answer`, `not_submitted` |
| 提交状态 | `student_submissions.status` | `pending_review`, `verified`, `rejected`, `superseded` |
| 审核结论 | `coach_reviews.decision` | `verified_accepted`, `verified_partial`, `rejected` |
| 计分模式 | `contest_configs.scoring_mode` | `ioi`, `icpc`, `custom` |
| 榜单可见性 | `contest_configs.scoreboard_visibility` | `public`, `participants`, `coaches`, `hidden` |
| 成绩事件 | `contest_score_events.event_type` | `score`, `penalty`, `freeze`, `confirm`, `adjust` |

TypeScript 侧对应联合类型见 `packages/database-types/src/database.types.ts` 与 `packages/shared-types/src/index.ts`（含中文标签）。

---

## 7. 与 Phase 0 设计文档的差异

| 项 | Phase 0 设计 | 实际迁移 | 说明 |
|---|---|---|---|
| 迁移数量 | `0001–0014` / `0100–0110` / `0200–0209` / `0300–0303` / `0400–0405` | **实际 49 个**，forward-only 追加：`0015_platform_roles_rpc`、`0016_invite_revoke`、`0111_section_item_insert_guard`、`0210_archive_assignment` | 以迁移文件为准 |
| `app_private` | 0 表 | 3 张内部表 | 不对外暴露 |
| `invites.role` | `check in 机构角色或班级角色（按 scope 校验）` | 无 CHECK，仅 `text not null`，合法性由 `create_invite` RPC 校验 | RPC 为真相；表约束更宽 |
| `invites` 撤销 | `revoked_at` 可写（策略未明说） | **0016 已修复**：列级 `grant update (revoked_at)` + 策略 `invites_update_revoke`（owner/admin/coach 且仅未撤销→非空 `revoked_at`）；无新 RPC | 已闭环 |
| 已发布版本子项 INSERT | 设计"发布后不可变"（未明确 INSERT） | 0105 只拦 UPDATE/DELETE；**0111 补 INSERT 守卫**：sections/items 只能写入 `draft` 版本，items 的 `section_id` 必须同版本 | 已闭环（T-11 缺口） |
| `problems` 匿名可读列 | 设计"仅公开检索字段" | 实际 `grant select (11 列) on training.problems to anon`（排除 `created_by`、`updated_at`） | 一致但列清单以 0104 为准 |
| `assignment_targets` 唯一约束 | `unique(assignment_id, class_id, student_id)`（NULL 归一化） | 唯一**索引** `(assignment_id, target_type, coalesce(class_id,0), coalesce(student_id,0))`，多出 `target_type` 维度 | 以迁移为准 |
| `training_set_versions.version_no` | 从 1 递增 | `default 0` + 触发器 `assign_version_no` 自动取 `max+1` | 以迁移为准 |
| `contest_configs.scoring_mode` | `text check in (...)` | 额外 `not null default 'ioi'`；`scoreboard_visibility default 'participants'` | 以迁移为准 |
| 统计视图 | 设计 `v_contest_scoreboard`、`v_class_assignment_completion`、分析视图 | 4 个视图全部 `security_invoker = true` | 已实现 |
| `pg_trgm` 搜索索引 | 计划 Phase 5 视需要 | 未创建（扩展在 PGlite 不可用时跳过） | 待优化项 |
| `audit_logs` | 只追加 | 无 INSERT 策略（写只经 definer 函数）+ append-only 触发器 | 比设计更严 |

---

## 8. 常用查询示例

```sql
-- 某机构的题单（机构隔离 + 索引命中）
select id, title, visibility, updated_at
from training.training_sets
where org_id = $1
order by updated_at desc
limit 20;

-- 学生我的任务（接收人 + 进度）
select ar.assignment_id, a.title, ar.status, p.items_accepted, p.items_total, a.due_at
from training.assignment_recipients ar
join training.assignments a on a.id = ar.assignment_id
left join training.student_task_progress p
  on p.assignment_id = ar.assignment_id and p.student_id = ar.student_id
where ar.student_id = auth.uid()
order by a.due_at nulls last;

-- 班级完成率（视图，security_invoker 受 RLS 过滤）
select * from training.v_class_assignment_completion where class_id = $1;

-- 比赛榜单（冻结/可见性由 contest_score_events 的 RLS 过滤）
select * from training.v_contest_scoreboard where assignment_id = $1 order by total_score desc;
```

---

*文档版本 2026-12-12 · 对应仓库快照。*
