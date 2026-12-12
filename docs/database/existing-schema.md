# 数据库现状与目标基线规格

> 项目：Yanpb Training Hub　|　文档版本：v1.0　|　阶段：PHASE 0 设计规格
> 说明：本文件替代 Prompt 中的 `existing-schema.md`。
> **审计结论（详见 `../architecture/current-state-audit.md`）**：本机不存在任何 Academy 数据库、迁移文件或 Supabase 项目，存量表数量为 **0**。
> 因此本文件分两部分：§1–§3 是"真实存量"的审计记录；§4–§10 是**Phase 1 起待落地的目标基线规格**，其状态一律为"设计规格 / 待新建"，不是既成事实。

---

## 1. 存量数据库审计结论

| 检查项 | 结果 | 证据 |
|---|---|---|
| Supabase 项目 | 不存在 | 无 `.env` 含 `SUPABASE_URL`；CLI 未安装未登录 |
| `supabase/migrations/` | 不存在 | 全盘无 `supabase/` 目录（StarQuest 除外，非本产品） |
| `supabase/config.toml` | 不存在 | 同上 |
| 现有表 / 视图 / 函数 / 策略 | **0 张 / 0 个 / 0 个 / 0 条** | 无连接凭据，无法也不应虚构 |
| 现有 RLS 状态 | 无 | — |
| Edge Functions | 无 | 无 `functions/` 目录 |
| Storage Buckets | 无 | 无项目可查 |
| 生产数据 | 无 | — |

> 唯一找到的 `schema.sql` 属于 `Desktop\StarQuest-2.0.5`（星愿投稿墙，表为 `dreams` / `dream_owner_tokens` / `submission_rate_limits` / `audit_logs`），与本产品身份/机构/题单模型无交集，**不复用、不迁移**。仅作 SECURITY DEFINER 写法参考。

## 2. 审计方法与未验证项

- 方法同 `../architecture/current-state-audit.md` §1.3（package.json / schema 标识 / `.env` / CLI 探测）。
- **未验证项**（因无项目，本阶段无法验证，Phase 1 首次连接数据库后逐项补齐）：
  1. 实际扩展（extensions）安装情况（`pgcrypto`、`pg_trgm`、`pg_stat_statements` 等）；
  2. 实际 Postgres 版本与 Supabase 区域；
  3. 实际 `authenticator`/`authenticated`/`anon`/`service_role` 角色配置；
  4. Exposed Schemas 配置；
  5. Auth 提供方配置（Email 是否开启、确认邮件、Magic Link）；
  6. Storage 限制与策略；
  7. 数据库默认权限与扩展所有权。

## 3. 目标基线总览

| Schema | 表数 | 内容 | PostgREST 暴露 |
|---|---|---|---|
| `public` | 7 | 身份、平台岗位、机构、成员、班级、班级成员、邀请码 | ✅ |
| `training` | 24 | 竞赛训练业务（题库 → 题单 → 任务 → 提交 → 审核 → 比赛 → 分析） | ✅（需加入 Exposed Schemas） |
| `app_private` | 0 表 | 权限判定函数、内部 RPC、视图 | ❌ |

命名规范（全部强制）：

- 表名/列名 `snake_case`，表名复数；主键统一 `id uuid primary key default gen_random_uuid()`。
- 时间列统一 `timestamptz`；所有表 `created_at timestamptz not null default now()`；可变表加 `updated_at`（触发器维护）。
- 枚举优先 `text + check`（避免 PG enum 迁移成本），在 TypeScript 层生成联合类型。
- 外键全部显式 `on delete restrict`（除明确从属关系用 `cascade`），禁止悬空引用。
- 软删除策略：业务表用 `status`/`archived_at` 表达，不物理删除；仅 `invites` 可 `revoked_at`。

---

## 4. `public` 基线表规格（待新建）

### 4.1 `public.profiles`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK，`references auth.users(id) on delete cascade` | 与 Auth 用户 1:1，全平台唯一用户身份 |
| `display_name` | text | not null，长度 1–40 | 展示名；注册触发器从邮箱前缀生成，可改 |
| `real_name` | text | null，≤40 | 真实姓名（可选，机构场景用） |
| `avatar_url` | text | null | 指向 Storage `avatars` |
| `bio` | text | null，≤300 | 个人简介 |
| `locale` | text | not null default `'zh-CN'` | 界面语言 |
| `timezone` | text | not null default `'Asia/Shanghai'` | 日历/截止时间展示 |
| `created_at` | timestamptz | not null default now() | |
| `updated_at` | timestamptz | not null default now() | 触发器更新 |

索引：`display_name` 上的 `pg_trgm` GIN（成员搜索，Phase 5 视需要建）。

### 4.2 `public.platform_roles`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | |
| `user_id` | uuid | not null，references profiles(id) on delete cascade | |
| `role` | text | not null，check in (`platform_admin`,`support`) | |
| `granted_by` | uuid | references profiles(id) | 授权人（bootstrap 时为 null） |
| `granted_at` | timestamptz | not null default now() | |
| `note` | text | null ≤200 | 授权说明 |

唯一：`unique(user_id, role)`；索引：`(role)`。

> 硬性规则：本表只能由受控 SQL/一次性 RPC 写入，无任何客户端插入策略，注册流程不得触碰。

### 4.3 `public.organizations`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | 租户边界 |
| `slug` | text | not null unique，`^[a-z0-9][a-z0-9-]{2,39}$` | URL 用：`/org/{slug}` |
| `name` | text | not null，1–80 | 机构名 |
| `description` | text | null ≤500 | |
| `logo_url` | text | null | Storage `org-assets` |
| `status` | text | not null default `'active'`，check in (`active`,`suspended`) | suspended 后成员只读 |
| `created_by` | uuid | not null，references profiles(id) | |
| `created_at` / `updated_at` | timestamptz | not null default now() | |

### 4.4 `public.organization_members`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | |
| `org_id` | uuid | not null，references organizations(id) on delete cascade | |
| `user_id` | uuid | not null，references profiles(id) on delete cascade | |
| `role` | text | not null，check in (`owner`,`admin`,`coach`,`assistant`,`student`) | 机构角色 |
| `status` | text | not null default `'active'`，check in (`active`,`invited`,`removed`) | removed 后不可见 |
| `joined_at` | timestamptz | not null default now() | |
| `removed_at` | timestamptz | null | |

唯一：`unique(org_id, user_id)`。索引：`(user_id)`、`(org_id, role)`。

> 业务约束（RPC 内强制，非 CHECK）：每个机构 `owner` 至少 1 人；`owner` 转移必须由现任 owner 发起；`admin` 不得授予/撤销 `owner`。

### 4.5 `public.classes`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | |
| `org_id` | uuid | not null，references organizations(id) on delete cascade | |
| `name` | text | not null，1–60 | 班级名（如 C3） |
| `code` | text | not null，≤20 | 班内短码，`unique(org_id, code)` |
| `description` | text | null ≤300 | |
| `term` | text | null ≤40 | 期次（如 2026 秋） |
| `status` | text | not null default `'active'`，check in (`active`,`archived`) | archived 班级只读 |
| `created_by` | uuid | not null，references profiles(id) | |
| `created_at` / `updated_at` | timestamptz | not null default now() | |

索引：`(org_id, status)`。

### 4.6 `public.class_members`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | |
| `class_id` | uuid | not null，references classes(id) on delete cascade | |
| `user_id` | uuid | not null，references profiles(id) on delete cascade | |
| `role` | text | not null，check in (`instructor`,`assistant`,`student`) | 班级角色 |
| `status` | text | not null default `'active'`，check in (`active`,`invited`,`removed`) | |
| `joined_at` | timestamptz | not null default now() | |

唯一：`unique(class_id, user_id)`。索引：`(user_id)`、`(class_id, role)`。

> 约束（RPC 内强制）：`class_members` 的 user 必须是同机构 `organization_members` 的 active 成员；`instructor` 需机构角色 ∈ (`owner`,`admin`,`coach`)；`student` 需机构角色 ∈ (`student`, 或明确允许的 `coach` 代管场景——首版不允许，保持严格)。

### 4.7 `public.invites`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | uuid | PK | |
| `org_id` | uuid | not null，references organizations(id) on delete cascade | |
| `scope` | text | not null，check in (`org`,`class`) | 邀请加入机构 or 直接加入班级 |
| `class_id` | uuid | null，references classes(id) on delete cascade；`scope='class'` 时必填 | |
| `role` | text | not null，check in 机构角色或班级角色（按 scope 校验） | 被邀请者获得的角色 |
| `code_hash` | text | not null unique | 邀请码的 SHA-256，**禁止明文存储** |
| `code_hint` | text | not null ≤8 | 明文前 4 位，便于教练识别是哪张码 |
| `created_by` | uuid | not null，references profiles(id) | |
| `expires_at` | timestamptz | not null | 默认 7 天，最大 90 天（RPC 校验） |
| `max_uses` | int | not null default 1，check 1–500 | |
| `used_count` | int | not null default 0 | 兑换 RPC 原子自增 |
| `revoked_at` | timestamptz | null | |
| `created_at` | timestamptz | not null default now() | |

索引：`(org_id, created_at desc)`、`(expires_at)`。约束：`check (scope <> 'class' or class_id is not null)`。

---

## 5. `training` 基线表规格（待新建）

### 5.1 题库

**`training.oj_platforms`** — OJ 注册表（种子数据见 §9）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `key` text not null unique | `luogu` / `codeforces` / `atcoder` / `csp` / `noip` / `gesp` / `noi` / `custom` |
| `name` text not null | 展示名 |
| `homepage_url` text not null | |
| `allowed_hosts` text[] not null | SSRF 白名单，如 `{luogu.com.cn,www.luogu.com.cn}` |
| `url_pattern` text null | 识别用正则（服务端校验） |
| `created_at` timestamptz | |

**`training.problems`** — 统一题库（平台级共享，不带 `org_id`；Prompt 要求"统一题库"）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `platform_id` uuid not null → oj_platforms(id) restrict | | |
| `external_id` text not null | 原题编号，如 `P1001` / `1900A` |
| `title` text not null ≤200 | | |
| `url` text not null | 必须命中平台 `allowed_hosts`（服务端 + 触发器双重校验） |
| `difficulty_original` text null ≤40 | 原始难度（洛谷"普及+/提高"、CF 1900 等） |
| `difficulty_internal` smallint null check 1–10 | 内部难度，教练维护 |
| `competition_tags` text[] not null default '{}' | CSP/NOIP/GESP/NOI 等竞赛标签 |
| `summary` text null ≤1000 | 自写摘要/提示，**不存第三方完整题面**（版权合规） |
| `created_by` uuid not null → profiles(id) | |
| `created_at` / `updated_at` timestamptz | |

唯一：`unique(platform_id, external_id)`；索引：`(external_id)`、`(difficulty_internal)`、`competition_tags` GIN。

**`training.tags`**：`id`、`kind text check in (knowledge,algorithm,competition)`、`name` ≤40、`slug` ≤60、`created_at`；唯一 `(kind, slug)`；索引 `(kind)`。

**`training.problem_tags`**：`problem_id`、`tag_id`、`created_at`；PK `(problem_id, tag_id)`；索引 `(tag_id)`。

### 5.2 题单与版本

**`training.training_sets`**（题单，机构资产）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `org_id` uuid not null → organizations(id) cascade | 租户隔离键 |
| `owner_id` uuid not null → profiles(id) | 作者 |
| `title` text not null 1–120 | |
| `description` text null ≤2000 | |
| `visibility` text not null default `'private'`，check in (`private`,`team`,`public`) | `public` 仅表示"可申请上架"，能否公开由 publications 决定 |
| `status` text not null default `'active'`，check in (`active`,`archived`) | |
| `latest_version_id` uuid null（延迟 FK，指向 versions） | 最新草稿/发布版本指针 |
| `created_at` / `updated_at` | |

索引：`(org_id, visibility)`、`(owner_id)`、`(updated_at desc)`。

**`training.training_set_versions`**（不可变版本）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `training_set_id` uuid not null → training_sets(id) cascade | |
| `version_no` int not null | 从 1 递增 |
| `status` text not null，check in (`draft`,`published`,`archived`) | |
| `title_snapshot` text not null | |
| `description_snapshot` text null | |
| `created_by` uuid not null → profiles(id) | |
| `created_at` timestamptz not null default now() | |
| `published_at` timestamptz null | `status='published'` 时必填 |
| `checksum` text null | 发布时对 sections+items 规范化 JSON 的 sha256 |
| `parent_version_id` uuid null → 自身 | 派生来源 |
| `note` text null ≤500 | 版本说明 |

唯一 `(training_set_id, version_no)`；索引 `(training_set_id, published_at desc)`。
**不可变约束**：`status='published'` 后禁止 UPDATE/DELETE（RLS 拒绝 + 触发器 `raise exception` 双保险）。

**`training.training_set_sections`**（分组：基础训练/核心必做/提高训练/综合训练/挑战选做）

`id`、`version_id` uuid → versions cascade、`title` 1–60、`sort_order` int not null、`created_at`。唯一 `(version_id, sort_order)`。

**`training.training_set_items`**

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `version_id` uuid not null → versions cascade | |
| `section_id` uuid null → sections cascade | 可为空 = 未分组 |
| `problem_id` uuid not null → problems restrict | |
| `item_type` text not null default `'required'`，check in (`required`,`optional`,`challenge`) | |
| `sort_order` int not null | |
| `note` text null ≤500 | 教练批注（不对学生展示，可另行发布） |

唯一 `(version_id, problem_id)`（同版本不重复题）；索引 `(version_id, section_id, sort_order)`。

### 5.3 公开市场

**`training.training_set_publications`**（上架记录）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `training_set_id` uuid not null → training_sets restrict | |
| `version_id` uuid not null → versions restrict | 上架的具体版本 |
| `slug` text not null unique | `/marketplace/{slug}` |
| `title` text not null | |
| `summary` text null ≤500 | |
| `category` text null ≤40 | 分类检索：入门/基础/算法专题/竞赛冲刺… |
| `license` text not null，check in (`cc-by-nc-sa-4.0`,`cc-by-4.0`,`all-rights-reserved`) | 许可声明 |
| `status` text not null default `'pending_review'`，check in (`draft`,`pending_review`,`approved`,`rejected`,`withdrawn`) | 内容审核流 |
| `submitted_at` timestamptz null | |
| `reviewed_by` uuid null → profiles(id) | 平台审核人 |
| `reviewed_at` timestamptz null | |
| `review_note` text null ≤500 | |
| `created_at` / `updated_at` | |

索引：`(status, category)`、`(training_set_id)`；部分唯一索引 `unique (training_set_id) where status in ('pending_review','approved')`（一个题单同时只允许一条在架/待审记录）。

**`training.training_set_favorites`**：`user_id`、`training_set_id`、`created_at`；PK `(user_id, training_set_id)`；索引 `(training_set_id)`。

**`training.training_set_copies`**：`id`、`source_set_id`、`source_version_id`、`target_set_id`、`copied_by`、`license_snapshot` text、`created_at`；索引 `(source_set_id)`、`(target_set_id)`。
（Prompt 要求：复制后独立副本 + 保留来源作者/源版本/许可。来源作者通过 `source_set_id → training_sets.owner_id` 保留；若源被归档，副本不受影响。）

### 5.4 训练任务

**`training.assignments`**

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `org_id` uuid not null → organizations cascade | |
| `created_by` uuid not null → profiles | |
| `title` text not null 1–120 | |
| `description` text null ≤2000 | |
| `assignment_type` text not null，check in (`daily_training`,`special_training`,`intensive_training`,`contest`) | |
| `source_training_set_id` uuid null → training_sets | 来源（可空：任务也可直接组题） |
| `source_version_id` uuid null → versions | |
| `start_at` timestamptz null | 默认发布即开始 |
| `due_at` timestamptz null | |
| `allow_late` boolean not null default true | 允许逾期提交 |
| `late_until_at` timestamptz null | 逾期截止（可空=不限制） |
| `status` text not null default `'draft'`，check in (`draft`,`published`,`closed`,`archived`) | |
| `published_at` timestamptz null | |
| `created_at` / `updated_at` | |

约束：`check (due_at is null or start_at is null or due_at > start_at)`；索引 `(org_id, status, due_at)`、`(created_by)`。

**`training.assignment_targets`**（发布对象快照）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `assignment_id` uuid not null → assignments cascade | |
| `target_type` text not null，check in (`class`,`student`) | |
| `class_id` uuid null → classes restrict | `target_type='class'` 必填 |
| `student_id` uuid null → profiles restrict | `target_type='student'` 必填 |
| `target_label` text not null | 快照名（班级名/学生展示名），源改名不影响历史 |
| `member_count_snapshot` int null | 发布时目标班级有效学生数（统计用） |
| `created_at` | |

约束：`check ((target_type='class') = (class_id is not null) and (target_type='student') = (student_id is not null))`；唯一 `(assignment_id, class_id, student_id)`（NULL 归一化用 `coalesce`）。

**`training.assignment_recipients`**（去重后的接收人）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `assignment_id` uuid not null → assignments cascade | |
| `student_id` uuid not null → profiles restrict | |
| `status` text not null default `'assigned'`，check in (`assigned`,`in_progress`,`completed`,`overdue`,`exempt`) | |
| `assigned_at` timestamptz not null default now() | |
| `completed_at` timestamptz null | |
| `updated_at` | |

**唯一 `(assignment_id, student_id)` ← Prompt 核心要求：同一学生只一条接收记录。** 索引 `(student_id, status)`、`(assignment_id, status)`。

**`training.assignment_recipient_sources`**（多来源追溯）

`id`、`recipient_id` uuid → recipients cascade、`source_type` text check in (`class`,`direct`)、`class_id` uuid null、`created_at`；唯一 `(recipient_id, source_type, class_id)`（NULL 用 `coalesce` 归一化）。索引 `(class_id)`。

**`training.assignment_sections`**：`id`、`assignment_id`、`title`、`sort_order`、`created_at`。快照自题单分组（可增删改，不影响源题单）。唯一 `(assignment_id, sort_order)`。

**`training.assignment_items`**（题目快照）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `assignment_id` uuid not null → assignments cascade | |
| `section_id` uuid null → assignment_sections cascade | |
| `problem_id` uuid not null → problems restrict | 仅作溯源，不用于展示 |
| `platform_key_snapshot` text not null | `luogu` 等 |
| `external_id_snapshot` text not null | |
| `title_snapshot` text not null | |
| `url_snapshot` text not null | |
| `difficulty_snapshot` text null | |
| `item_type` text not null，check in (`required`,`optional`,`challenge`) | |
| `sort_order` int not null | |
| `points` numeric(6,2) null default 0 | 比赛计分；日常训练忽略 |
| `created_at` | |

唯一 `(assignment_id, problem_id)`；索引 `(assignment_id, section_id, sort_order)`。

### 5.5 学生执行与审核

**`training.student_task_progress`**（每任务每学生一行）

`id`、`assignment_id` → assignments cascade、`student_id` → profiles restrict、`items_total` int not null default 0、`items_accepted` int not null default 0、`items_pending_review` int not null default 0、`completion_ratio` numeric(5,4) not null default 0 check 0–1、`last_submission_at` timestamptz null、`updated_at`；唯一 `(assignment_id, student_id)`；索引 `(student_id, updated_at desc)`。
写入方式：**仅由 RPC / 触发器维护**，学生与教练均无直接写权限。

**`training.student_submissions`**（提交登记，多次提交 = 多行）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` uuid PK | | |
| `org_id` uuid not null → organizations | 冗余隔离键 |
| `assignment_id` uuid not null → assignments cascade | |
| `assignment_item_id` uuid not null → assignment_items cascade | |
| `student_id` uuid not null → profiles restrict | |
| `problem_id` uuid not null → problems restrict | |
| `submission_url` text not null | OJ 提交/记录链接，白名单域名 |
| `submission_external_id` text null ≤80 | OJ 提交编号 |
| `self_reported_result` text not null，check in (`accepted`,`partial`,`wrong_answer`,`not_submitted`) | 学生申报（**不等于已验证**） |
| `status` text not null default `'pending_review'`，check in (`pending_review`,`verified`,`rejected`,`superseded`) | |
| `current_review_id` uuid null → coach_reviews | 当前生效审核（指针，仅 RPC 更新） |
| `submitted_at` timestamptz not null default now() | 学生填写的提交时间 |
| `created_at` / `updated_at` | |

唯一 `(assignment_item_id, student_id, submission_url)`（防同一凭证重复登记）；索引 `(assignment_id, student_id)`、`(status)`、`(student_id, created_at desc)`。

**`training.coach_reviews`**（审核，只追加）

`id`、`submission_id` → student_submissions cascade、`reviewer_id` → profiles restrict、`decision` text check in (`verified_accepted`,`verified_partial`,`rejected`)、`score` numeric(6,2) null、`comment` text null ≤1000、`created_at`；索引 `(submission_id, created_at desc)`、`(reviewer_id, created_at desc)`。
**只追加**：无 UPDATE/DELETE 策略，触发器拒绝修改。

### 5.6 模拟赛

**`training.contest_configs`**（1:1 assignments，`assignment_type='contest'`）

`id`、`assignment_id` uuid not null unique → assignments cascade、`duration_seconds` int not null check 600–86400、`scoring_mode` text check in (`ioi`,`icpc`,`custom`)、`penalty_seconds` int not null default 1200、`scoreboard_visibility` text check in (`public`,`participants`,`coaches`,`hidden`)、`freeze_seconds` int not null default 0、`rules_md` text null ≤5000、`score_confirmed_at` timestamptz null、`created_at` / `updated_at`。

**`training.contest_score_events`**（成绩事件，只追加）

`id`、`assignment_id` → assignments cascade、`student_id` → profiles restrict、`submission_id` uuid null、`assignment_item_id` uuid null、`event_type` text check in (`score`,`penalty`,`freeze`,`confirm`,`adjust`)、`score_delta` numeric(6,2) not null default 0、`penalty_delta` int not null default 0、`reason` text null ≤300、`created_by` uuid → profiles、`created_at`；索引 `(assignment_id, student_id)`、`(assignment_id, created_at)`。
最终成绩 = 事件聚合（视图 `training.v_contest_scoreboard` 在 Phase 4 建立），不新增"成绩表"以免破坏追加语义。

### 5.7 通知与审计

**`training.notifications`**：`id`、`user_id` → profiles cascade、`org_id` uuid null、`type` text ≤40、`title` text ≤120、`body` text ≤1000、`link_url` text null、`read_at` timestamptz null、`created_at`；索引 `(user_id, read_at, created_at desc)`。

**`training.audit_logs`**：`id`、`org_id` uuid null、`actor_id` uuid null → profiles、`action` text not null ≤80（如 `org.member.role_changed`）、`object_type` text ≤60、`object_id` uuid null、`before_summary` jsonb null、`after_summary` jsonb null、`ip_hash` text null、`ua_hash` text null、`created_at` not null default now()；索引 `(org_id, created_at desc)`、`(actor_id, created_at desc)`、`(action, created_at desc)`。**只追加，无 UPDATE/DELETE 权限。**

---

## 6. `app_private` 函数目录（Phase 1–4 分批创建）

### 6.1 权限判定函数（策略内调用，SECURITY DEFINER + `search_path=''`）

| 函数 | 签名 | 语义（要点） |
|---|---|---|
| `is_platform_admin()` | `→ boolean` | 当前 JWT `sub` 在 `platform_roles` 且 role=`platform_admin` |
| `is_support()` | `→ boolean` | 同上 role=`support` |
| `is_org_member(org_id uuid)` | `→ boolean` | `organization_members` 存在 active 行 |
| `has_org_role(org_id uuid, roles text[])` | `→ boolean` | active 且 role = any(roles) |
| `is_class_member(class_id uuid)` | `→ boolean` | 班级成员 active 且所属机构成员 active |
| `can_manage_class(class_id uuid)` | `→ boolean` | 机构角色 ∈ (owner,admin,coach) 或班级 role=instructor |
| `can_review_class(class_id uuid)` | `→ boolean` | 机构角色 ∈ (owner,admin,coach) 或班级 role∈(instructor,assistant) |
| `is_class_student(class_id uuid)` | `→ boolean` | 班级 role=student |
| `is_assignment_recipient(assignment_id uuid)` | `→ boolean` | `assignment_recipients` 存在当前用户行 |
| `can_manage_assignment(assignment_id uuid)` | `→ boolean` | assignments.org_id 下机构角色 ∈ (owner,admin,coach) |
| `can_read_training_set(set_id uuid)` | `→ boolean` | 私有→owner/同机构 team 规则；team→同机构；public→已审核发布版本 |
| `user_org_ids()` | `→ uuid[]` | 用于批量策略（可选，注意性能） |
| `assignment_org_id(assignment_id uuid)` | `→ uuid` | 避免策略里多表 JOIN 递归 |

### 6.2 写操作 RPC（对外暴露于 `public`/`training`，内部委托 `app_private`）

| RPC | 事务内职责 | 幂等性 |
|---|---|---|
| `public.create_organization(name, slug)` | 建机构 + owner 成员 + 审计 | 同 slug 冲突返回明确错误 |
| `public.create_invite(org_id, scope, class_id, role, expires_at, max_uses)` | 生成随机码、存 hash、返回明文一次 | 每次调用生成新码 |
| `public.redeem_invite(code)` | 校验 hash/过期/次数 → 建成员关系/班级关系 → 自增次数 → 审计 | 重复兑换被 used_count/唯一约束拦截 |
| `public.change_member_role(org_id, user_id, role)` | 校验层级（不得越权授予 owner/admin）→ 更新 + 审计 | 目标角色相同则 no-op |
| `training.publish_training_set_version(set_id, note)` | 冻结草稿 → 生成 version_no/checksum → 发布 | 已发布则拒绝 |
| `training.create_assignment(payload jsonb)` | targets + recipients 去重 + sources + sections/items 快照 + 进度行初始化 | 同一 draft 重试以 idempotency_key 去重 |
| `training.register_submission(...)` | 校验接收人/任务开放/URL 白名单/去重 → 写提交 + 更新进度 | 同 URL 重复返回既有记录 |
| `training.review_submission(submission_id, decision, score, comment)` | 追加 review → 更新提交指针/状态 → 重算进度 → 审计 | 以 review id 去重 |
| `training.copy_public_training_set(publication_id)` | 建独立题单 + 草稿版本 + copies 记录 | 每次生成新副本 |
| `training.confirm_contest_score(assignment_id)` | 聚合事件 → 置 score_confirmed_at → 审计 | 已确认则拒绝 |

> 所有 RPC 遵循：`security definer` + `set search_path = ''` + 函数内二次权限校验 + 显式 `grant execute to authenticated`；`revoke execute from public, anon`。

---

## 7. ER 图（目标基线）

```mermaid
erDiagram
  profiles ||--o{ platform_roles : ""
  organizations ||--o{ organization_members : ""
  profiles ||--o{ organization_members : ""
  organizations ||--o{ classes : ""
  classes ||--o{ class_members : ""
  profiles ||--o{ class_members : ""
  organizations ||--o{ invites : ""
  oj_platforms ||--o{ problems : ""
  problems ||--o{ problem_tags : ""
  tags ||--o{ problem_tags : ""
  organizations ||--o{ training_sets : ""
  training_sets ||--o{ training_set_versions : ""
  training_set_versions ||--o{ training_set_sections : ""
  training_set_versions ||--o{ training_set_items : ""
  problems ||--o{ training_set_items : ""
  training_set_versions ||--o{ training_set_publications : ""
  training_sets ||--o{ training_set_favorites : ""
  training_sets ||--o{ training_set_copies : ""
  organizations ||--o{ assignments : ""
  assignments ||--o{ assignment_targets : ""
  assignments ||--o{ assignment_recipients : ""
  assignment_recipients ||--o{ assignment_recipient_sources : ""
  assignments ||--o{ assignment_sections : ""
  assignments ||--o{ assignment_items : ""
  assignments ||--o{ contest_configs : ""
  assignments ||--o{ student_task_progress : ""
  assignments ||--o{ student_submissions : ""
  student_submissions ||--o{ coach_reviews : ""
  assignments ||--o{ contest_score_events : ""
  profiles ||--o{ notifications : ""
```

---

## 8. 索引策略（初稿）

| 表 | 索引 | 目的 |
|---|---|---|
| organization_members | `(user_id)`、`(org_id, role)` | 机构切换、成员列表、策略判定 |
| class_members | `(user_id)`、`(class_id, role)` | 我的班级、班级名单 |
| assignments | `(org_id, status, due_at)` | 教练任务列表 + 学生任务中心 |
| assignment_recipients | `(student_id, status)`、`(assignment_id, status)` | 学生任务中心 / 班级完成率 |
| assignment_items | `(assignment_id, section_id, sort_order)` | 任务详情渲染 |
| student_submissions | `(assignment_id, student_id)`、`(status)` | 审核队列 / 进度重算 |
| student_task_progress | `(assignment_id, student_id)`、`(student_id, updated_at desc)` | 统计与日历 |
| training_set_versions | `(training_set_id, published_at desc)` | 版本记录 |
| training_sets | `(org_id, visibility)`、`(updated_at desc)` | 题单列表/市场 |
| problems | `(platform_id, external_id)` 唯一、`(difficulty_internal)` | 去重与筛选 |
| audit_logs | `(org_id, created_at desc)`、`(action, created_at desc)` | 审计查询 |

约定：外键列默认建索引（除基数极低且不查询的列）；部分索引用于 `status` 过滤；JSONB 暂不建 GIN（Phase 5 按查询计划决定）。

---

## 9. 种子数据（仅 dev/staging，不进生产）

1. `training.oj_platforms`：Luogu、Codeforces、AtCoder、CSP、NOIP、GESP、NOI、Custom 八条，含 `allowed_hosts`：
   - luogu：`luogu.com.cn`, `www.luogu.com.cn`
   - codeforces：`codeforces.com`, `www.codeforces.com`
   - atcoder：`atcoder.jp`
   - custom：空数组（需机构自填并经平台审核）
2. `training.tags`：知识点初始集（枚举/排序/二分/前缀和/差分/贪心/DP/图论/树/并查集/线段树/字符串/数论/组合/计算几何），竞赛标签（CSP-J/CSP-S/NOIP/GESP/NOI/ICPC）。
3. 不 seed 任何用户、机构、班级、题单（避免"假数据冒充真实数据"）。
4. 平台管理员 bootstrap：`seed.sql` 中注释示例，需你提供管理员邮箱后由一次性 SQL 提升，**不通过注册接口**。

---

## 10. 与 Prompt 表清单的差异说明 & Academy 预留表策略

| Prompt PART 3.2 表 | 本设计 | 差异 |
|---|---|---|
| `public.profiles` … `public.invites`（7 张） | ✅ 全部新建 | 无差异；均为"待新建" |
| `training.*`（24 张） | ✅ 全部新建，表名与 Prompt 完全一致 | 无差异；新增若干约束/索引/审计字段（不改表名） |
| `app_private` | ✅ 以函数/RPC 形态落地 | Prompt 无具体表清单，按最小暴露原则设计 |
| Academy `staff_roles`/`courses`/`chapters`/`lessons`/`lesson_progress` | **不创建** | 归属 Academy；Training Hub 只在 Phase 3 可选"任务关联教材"时只读引用 `courses.id`，且需在 Academy 真实存在后加迁移 `0009xx_academy_compat.sql` |

**禁止事项（迁移评审检查点）**：不得创建与 Prompt 表名重叠的"第二套"表；不得 DROP 任何表；不得修改 `auth.users` / `auth.identities`；不得为兼容而复制 `profiles` 数据到其他表。
