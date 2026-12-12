# API_REFERENCE — 数据库 API（RPC / CRUD / 视图 / Storage）

> 文档版本 2026-12-12 · 对应仓库快照。
> 事实来源：`supabase/migrations/*.sql`（函数签名、参数名、校验、错误码、GRANT 均以迁移为准）。
> 调用方式：浏览器端不直接调用；统一在 Server Action / RSC 中经 `supabase.rpc(...)` / `supabase.schema("training").rpc(...)` 调用。
> 前端实际调用点见每节「前端调用」字段。

---

## 0. 通用约定

### 0.1 调用方式

```ts
// public schema（默认）
const supabase = await createServerClient();
const { data, error } = await supabase.rpc("create_organization", {
  p_name: "燕园编程",
  p_slug: "yanpb",
  p_description: null,
});

// training schema
const training = await createTrainingClient(); // supabase.schema("training")
const { data, error } = await training.rpc("publish_assignment", {
  p_assignment_id: assignmentId,
});
```

### 0.2 错误码（RPC 内 `raise exception ... using errcode`）

| SQLSTATE | 含义 | 前端 `toUserMessage` 映射（`lib/errors.ts`） |
|---|---|---|
| `42501` | 权限不足 / 未登录 / 不可变对象被修改 | 没有权限执行该操作 |
| `22023` | 参数不合法、对象不存在、状态不允许 | （无通用映射）原样展示 RPC 中文消息 |
| `23505` | 唯一冲突（slug/班级短码重复） | 数据已存在，请检查是否重复 |
| `23503` | 外键引用错误 | 关联的数据不存在或已被移除 |
| `23514` | CHECK 约束失败 | 数据不满足约束条件 |
| `22P02` | 类型转换失败（如非法 uuid） | 数据格式不正确 |
| `PGRST116/301/302` | PostgREST：未找到 / 未授权 / 会话失效 | 未找到对应记录 / 登录状态已失效 |
| `42P01` | 表不存在（迁移未执行） | 数据表不存在，请确认数据库迁移已执行 |
| `P0001` | 未指定 errcode 的 `raise exception`（本仓库 RPC 均显式指定 errcode，极少出现） | 原样展示 message |

> 说明：迁移中的业务异常**全部**显式指定 `42501` / `22023` / `23505`，因此 `P0001` 基本不会出现；PostgREST 会把 SQLSTATE 放在 `error.code`。

### 0.3 授权基线

- 本快照共 **27 个对外 RPC**：`public` 15 个 + `training` 12 个（含 0210 新增 `archive_assignment`）。
- 所有 `public` / `training` schema 函数：`revoke all ... from public, anon`；`grant execute ... to authenticated, service_role`（0405 再对整 schema 收口）。
- 唯一的匿名可调用 RPC：`training.list_marketplace(...)`（`grant execute ... to anon, authenticated, service_role`）。
- `app_private` 函数：仅判定函数授予 `authenticated`；内部辅助函数不授予客户端。

---

## 1. `public` RPC（15 个）

### 1.1 `public.create_organization`

| 项 | 内容 |
|---|---|
| 签名 | `create_organization(p_name text, p_slug text, p_description text default null) returns uuid` |
| 所需角色 | 任意已登录用户（`app_private.current_user_id()` 校验，未登录 42501） |
| 事务职责 | insert `organizations` → insert `organization_members(role='owner', status='active')` → 写审计 `org.created` |
| 内部校验 | 名称 1–80；slug 正则 `^[a-z0-9][a-z0-9-]{2,39}$`（内部 `lower(btrim())`）；简介 ≤500；slug 唯一（`23505`） |
| 返回 | 新机构 `id` |
| 可能错误 | `22023` 名称/标识/简介不合法；`42501` 未登录；`23505` 标识已占用 |
| 前端调用 | `features/orgs/actions.ts` `createOrganizationAction` |

```ts
const { data: orgId, error } = await supabase.rpc("create_organization", {
  p_name: "燕园编程训练中心",
  p_slug: "yanpb",
  p_description: "面向 NOI 系列竞赛的训练机构",
});
```

### 1.2 `public.set_organization_status`

| 项 | 内容 |
|---|---|
| 签名 | `set_organization_status(p_org_id uuid, p_status text) returns void` |
| 所需角色 | **仅 `platform_admin`**（`app_private.is_platform_admin()`） |
| 职责 | 更新 `organizations.status` → 写审计 `org.status_changed`（before/after） |
| 内部校验 | 调用者 admin；`p_status ∈ {active,suspended}`；机构必须存在；状态相同则 no-op（不写审计） |
| 可能错误 | `42501` 非平台管理员；`22023` 状态非法 / 机构不存在 |
| 前端调用 | `features/admin/actions.ts` `setOrganizationStatusAction`（先 `requirePlatformAdmin()`） |

### 1.3 `public.create_invite`

| 项 | 内容 |
|---|---|
| 签名 | `create_invite(p_org_id uuid, p_scope text, p_role text, p_class_id uuid default null, p_max_uses integer default 1, p_expires_at timestamptz default null) returns text` |
| 所需角色 | 该机构 active 成员且角色 ∈ (`owner`,`admin`,`coach`) |
| 职责 | 生成 64-hex 高熵码 → 存 SHA-256（`code_hash`）+ 前 4 位（`code_hint`）→ 写审计 `invite.created` → **只在本次调用返回明文码** |
| 内部校验 | scope ∈ {org,class}；max_uses 1–500；org 邀请角色 ∈ {admin,coach,assistant,student}，其中 admin/coach 仅 owner/admin 可发；class 邀请必须有 `p_class_id`、班级属于本机构且 active、角色 ∈ {instructor,assistant,student}；`expires_at` 默认 now+7d，必须 > now 且 ≤ now+90d |
| 可能错误 | `42501` 无权限/越级邀请；`22023` 参数不合法/班级不存在 |
| 前端调用 | `features/invites/actions.ts` `createInviteAction` |

```ts
const { data: plaintextCode } = await supabase.rpc("create_invite", {
  p_org_id: orgId,
  p_scope: "class",
  p_role: "student",
  p_class_id: classId,
  p_max_uses: 30,
  p_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
});
```

### 1.4 `public.redeem_invite`

| 项 | 内容 |
|---|---|
| 签名 | `redeem_invite(p_code text) returns uuid`（返回加入的 `org_id`） |
| 所需角色 | 任意已登录用户 |
| 职责 | `select ... for update` 锁邀请行 → 校验 → upsert `organization_members`（不降级已有更高角色）→ class scope 再 upsert `class_members` → `used_count + 1` → 写审计 `invite.redeemed` |
| 内部校验 | 码非空；`code_hash = sha256(btrim(code))` 命中；未撤销、未过期、`used_count < max_uses`；class scope 的班级仍 active；class→org 角色映射 `instructor→coach`、`assistant→assistant`、其余→`student` |
| 可能错误 | `42501` 未登录；`22023` 码无效/已失效/目标班级失效（**错误信息不区分具体原因**，防枚举） |
| 前端调用 | `features/auth/actions.ts` `registerAction`（注册后兑换） |

### 1.5 `public.change_member_role`

| 项 | 内容 |
|---|---|
| 签名 | `change_member_role(p_org_id uuid, p_user_id uuid, p_role text) returns void` |
| 所需角色 | 机构 (owner/admin/coach)，按层级限制目标 |
| 职责 | 更新 `organization_members.role` → 写审计 `org.member.role_changed` |
| 内部校验 | 角色 ∈ 五类；**不能授予 owner**（用 `transfer_ownership`）；不能改自己；调用者/目标都必须是 active 成员；owner 不能改 owner；admin 不能动 owner/admin；coach 只能把 assistant/student 互相调整；目标角色相同则 no-op |
| 可能错误 | `42501` 越权；`22023` 角色非法/目标非成员 |
| 前端调用 | `features/members/actions.ts` |

### 1.6 `public.remove_member`

| 项 | 内容 |
|---|---|
| 签名 | `remove_member(p_org_id uuid, p_user_id uuid) returns void` |
| 所需角色 | 机构 (owner/admin/coach)，按层级限制 |
| 职责 | `organization_members.status='removed' + removed_at` → 同机构所有 `class_members` 置 removed → 写审计 `org.member.removed` |
| 内部校验 | 不能移除自己；调用者/目标是 active 成员；owner 不能移除 owner；admin 不能移除 owner/admin；coach 只能移除 assistant/student |
| 可能错误 | `42501` / `22023` |
| 前端调用 | `features/members/actions.ts` |

### 1.7 `public.transfer_ownership`

| 项 | 内容 |
|---|---|
| 签名 | `transfer_ownership(p_org_id uuid, p_new_owner_id uuid) returns void` |
| 所需角色 | **现任 owner** |
| 职责 | 原 owner → `admin`；新 owner → `owner`；写审计 `org.ownership.transferred` |
| 内部校验 | 调用者必须是 owner；新 owner 不能是自己；目标必须是 active 成员 |
| 可能错误 | `42501` / `22023` |
| 前端调用 | `features/orgs/actions.ts` `transferOwnershipAction` |

### 1.8 `public.create_class`

| 项 | 内容 |
|---|---|
| 签名 | `create_class(p_org_id uuid, p_name text, p_code text, p_description text default null, p_term text default null) returns uuid` |
| 所需角色 | 机构 (owner/admin/coach) |
| 职责 | insert `classes` → 写审计 `class.created` |
| 内部校验 | 机构存在且非 suspended；名称 1–60；短码 1–20；简介 ≤300；`(org_id, code)` 唯一（`23505`） |
| 可能错误 | `42501` 无权限/机构停用；`22023` 参数非法/机构不存在；`23505` 短码重复 |
| 前端调用 | `features/classes/actions.ts` |

### 1.9 `public.add_class_member`

| 项 | 内容 |
|---|---|
| 签名 | `add_class_member(p_class_id uuid, p_user_id uuid, p_role text) returns void` |
| 所需角色 | `app_private.can_manage_class(p_class_id)`（机构 owner/admin/coach 或班级 instructor） |
| 职责 | upsert `class_members`（active）→ 写审计 `class.member.added` |
| 内部校验 | 角色 ∈ {instructor,assistant,student}；目标必须是该机构 active 成员；instructor 要求机构角色 ∈ {owner,admin,coach}；assistant 要求机构角色 ∈ {owner,admin,coach,assistant}；student 要求机构角色 = student |
| 可能错误 | `42501` / `22023` |
| 前端调用 | `features/classes/actions.ts` |

### 1.10 `public.remove_class_member`

| 项 | 内容 |
|---|---|
| 签名 | `remove_class_member(p_class_id uuid, p_user_id uuid) returns void` |
| 所需角色 | `can_manage_class(p_class_id)` |
| 职责 | `class_members.status='removed'` → 写审计 `class.member.removed` |
| 内部校验 | 目标必须在班级中且 active |
| 可能错误 | `42501` / `22023` |
| 前端调用 | `features/classes/actions.ts` |

### 1.11 `public.is_platform_admin`

| 项 | 内容 |
|---|---|
| 签名 | `is_platform_admin() returns boolean` |
| 所需角色 | 任意已登录 |
| 语义 | 包装 `app_private.is_platform_admin()`，供前端展示级判断 |
| 前端调用 | 页面/守卫的展示判断（`lib/auth/session.ts` 通过查询 `platform_roles` 亦可） |

### 1.12 `public.get_my_platform_roles`

| 项 | 内容 |
|---|---|
| 签名 | `get_my_platform_roles() returns text[]` |
| 所需角色 | 任意已登录 |
| 语义 | 返回当前用户平台角色数组（按 role 排序），无角色返回 `{}` |

### 1.13 `public.grant_platform_role`

| 项 | 内容 |
|---|---|
| 签名 | `grant_platform_role(p_user_id uuid, p_role text) returns void` |
| 所需角色 | **仅 `platform_admin`** |
| 职责 | insert `platform_roles` → 写审计 `platform_role.granted`（幂等：已存在则直接返回、不重复写审计） |
| 内部校验 | 角色 ∈ {platform_admin,support}；目标用户必须已注册（`profiles` 存在） |
| 可能错误 | `42501` 非管理员；`22023` 角色非法/目标不存在 |
| 前端调用 | ✅ 已接入：`features/admin/actions.ts` `setSupportRoleAction` 调用（平台角色写入已统一走 RPC，无 service_role 直写） |

### 1.14 `public.revoke_platform_role`

| 项 | 内容 |
|---|---|
| 签名 | `revoke_platform_role(p_user_id uuid, p_role text) returns void` |
| 所需角色 | **仅 `platform_admin`** |
| 职责 | delete `platform_roles` → 若撤销 `platform_admin` 后为 0 则抛异常回滚 → 写审计 `platform_role.revoked`（幂等） |
| 内部校验 | 角色合法；**禁止撤销最后一个 platform_admin** |
| 可能错误 | `42501` 非管理员 / 最后一个管理员；`22023` 角色非法 |
| 前端调用 | ✅ 已接入：同 `setSupportRoleAction`（撤销分支） |

### 1.15 `public.review_publication`

| 项 | 内容 |
|---|---|
| 签名 | `review_publication(p_publication_id uuid, p_decision text, p_note text default null) returns void` |
| 所需角色 | 平台 `platform_admin` 或 `support` |
| 职责 | `for update` 锁上架记录 → 更新 status/reviewed_by/reviewed_at/review_note → 写审计 `publication.reviewed` |
| 内部校验 | decision ∈ {approved,rejected}；备注 ≤500；记录存在；**只有 `pending_review` 可审** |
| 可能错误 | `42501` 非平台 staff；`22023` 决策非法/记录不存在/状态不允许 |
| 前端调用 | `features/admin/actions.ts` `reviewPublicationAction` |

---

## 2. `training` RPC（12 个）

### 2.1 `training.publish_training_set_version`

| 项 | 内容 |
|---|---|
| 签名 | `publish_training_set_version(p_set_id uuid, p_note text default null) returns uuid`（返回新发布版本 id） |
| 所需角色 | `app_private.can_manage_training_set(p_set_id)`（作者 / 机构 owner·admin·coach / platform_admin） |
| 职责 | 取最新 draft → 对 sections+items 规范化 JSON 计算 sha256（`checksum`）→ 旧 published 归档（→archived）→ draft 置 published + published_at + checksum + note → 更新 `training_sets.latest_version_id` → 写审计 `training_set.version_published` |
| 内部校验 | 可管理题单；note ≤500；必须存在 draft 版本（否则 `22023`「没有可发布的草稿版本」） |
| 可能错误 | `42501` / `22023` |
| 前端调用 | `features/training-sets/actions.ts` |

### 2.2 `training.copy_public_training_set`

| 项 | 内容 |
|---|---|
| 签名 | `copy_public_training_set(p_publication_id uuid) returns uuid`（返回新题单 id） |
| 所需角色 | 上架记录必须是 `approved`；调用者需在**某个机构**具备 (owner/admin/coach)，取最近加入的机构作为目标机构 |
| 职责 | 新 `training_sets`（private，标题加「（副本）」）→ 新 draft 版本（`parent_version_id`=源版本）→ 复制 sections/items 快照 → 更新 `latest_version_id` → 写 `training_set_copies`（来源/许可快照）→ 写审计 `training_set.copied` |
| 内部校验 | 上架记录存在且 approved；调用者有管理角色；源版本存在 |
| 可能错误 | `42501` 未 approved/无机构角色；`22023` 记录或源版本不存在 |
| 前端调用 | `features/marketplace/actions.ts` |

### 2.3 `training.list_marketplace`

| 项 | 内容 |
|---|---|
| 签名 | `list_marketplace(p_query text default null, p_category text default null, p_limit integer default 20, p_offset integer default 0) returns jsonb` |
| 所需角色 | **匿名可调用**（`grant execute ... to anon, authenticated, service_role`） |
| 语义 | 只查 `status='approved'`；按标题/简介 `ilike` 过滤；按 `updated_at desc` 排序；`p_limit` 夹取 1–100，`p_offset ≥0`；返回 `{ items: [...], total }` |
| 单条字段 | `publication_id, training_set_id, version_id, slug, title, summary, category, license, updated_at, author_display_name` |
| 可能错误 | 无业务异常（参数被夹取/归一化） |
| 前端调用 | `features/marketplace/queries.ts` |

```ts
const { data } = await training.rpc("list_marketplace", {
  p_query: "BFS",
  p_category: "算法专题",
  p_limit: 20,
  p_offset: 0,
});
// data: { items: Array<{ publication_id, title, author_display_name, license, ... }>, total: number }
```

### 2.4 `training.create_assignment`（核心 RPC）

| 项 | 内容 |
|---|---|
| 签名 | `create_assignment(p_payload jsonb) returns uuid` |
| 所需角色 | 目标机构 (owner/admin/coach) |
| 事务职责 | 校验机构/来源 → insert `assignments`（draft）→ targets（班级/学生，写 `target_label`+`member_count_snapshot`）→ sections/items（显式 payload 或从来源版本复制快照）→ 接收人去重 + 多来源 → `student_task_progress` 初始化 → 写审计 `assignment.created` |
| 幂等 | payload 带 `idempotency_key` 时，查同 actor 的 `assignment.created` 审计 `after_summary->>'idempotency_key'`，命中直接返回既有 assignment id |
| `p_payload` 结构 | `org_id`(必填)、`title`(必填)、`description`、`assignment_type`(默认 daily_training)、`source_training_set_id`、`source_version_id`（缺省取 source set 的 `latest_version_id`）、`start_at`、`due_at`、`allow_late`(默认 true)、`late_until_at`、`targets[]`（`{target_type:'class',class_id}` 或 `{target_type:'student',student_id}`）、`sections[]`（`{title,sort_order}`）、`items[]`（`{problem_id,section_title,item_type,sort_order,points}`）、`idempotency_key` |
| 内部校验 | payload 必须是 JSON object；org 存在且非 suspended；标题非空；类型合法；due>start；late_until≥due；来源题单/版本必须属于本机构且可读；班级目标必须属于本机构且 active；学生目标必须是本机构 active student；`items` 中的题目必须存在且同一任务不重复；`items` 为空时必须提供来源版本（否则 `22023`「任务至少需要一道题目」） |
| 可能错误 | `42501` 无权限/机构停用/来源不可读；`22023` 各类参数/归属校验失败 |
| 前端调用 | `features/assignments/actions.ts`、`features/contests/actions.ts` |

```ts
const { data: assignmentId } = await training.rpc("create_assignment", {
  p_payload: {
    org_id: orgId,
    title: "BFS 专项训练（第 3 周）",
    assignment_type: "special_training",
    source_training_set_id: setVersionId ? trainingSetId : null,
    source_version_id: setVersionId,
    start_at: "2026-12-13T00:00:00+08:00",
    due_at: "2026-12-19T23:59:59+08:00",
    allow_late: false,
    targets: [{ target_type: "class", class_id: classA }, { target_type: "class", class_id: classB }],
    idempotency_key: "bfs-w3-2026",
  } as unknown as Json,
});
```

### 2.5 `training.publish_assignment`

| 项 | 内容 |
|---|---|
| 签名 | `publish_assignment(p_assignment_id uuid) returns void` |
| 所需角色 | `can_manage_assignment(p_assignment_id)` |
| 职责 | `for update` 锁任务 → 校验 draft（已是 published 直接 no-op）→ 必须有 targets → 补齐接收人 + 多来源（幂等 `on conflict` / `not exists`）→ 校验题目数 >0 → 补 `student_task_progress` → `status='published' + published_at` → 批量写 `notifications(type='assignment_published')`（同标题 1 分钟内去重）→ 写审计 `assignment.published` |
| 可能错误 | `42501`；`22023` 任务不存在/非草稿/无目标/无题目 |
| 前端调用 | `features/assignments/actions.ts`、`features/contests/actions.ts` |

### 2.6 `training.close_assignment`

| 项 | 内容 |
|---|---|
| 签名 | `close_assignment(p_assignment_id uuid) returns void` |
| 所需角色 | `can_manage_assignment(...)` |
| 职责 | draft/published → closed；已是 closed 则 no-op；写审计 `assignment.closed` |
| 可能错误 | `42501`；`22023` 不存在/状态不允许（如 archived） |
| 前端调用 | `features/assignments/actions.ts` |

### 2.7 `training.register_submission`

| 项 | 内容 |
|---|---|
| 签名 | `register_submission(p_assignment_id uuid, p_item_id uuid, p_url text, p_result text, p_external_id text default null, p_submitted_at timestamptz default null) returns uuid` |
| 所需角色 | **任务接收人本人**（`is_assignment_recipient`） |
| 职责 | 校验 → insert `student_submissions(status='pending_review')` → 触发器重算进度 → 写审计 `submission.registered` |
| 内部校验 | URL 必须 `http(s)://`；结果 ∈ {accepted,partial,wrong_answer,not_submitted}；编号 ≤80；任务存在；任务 `status='published'`；逾期规则（`due_at` 之后：`allow_late=false` 拒绝，`late_until_at` 之后再拒绝）；题目必须属于该任务；URL 域名必须命中该题平台的 `allowed_hosts`（空白名单跳过） |
| 幂等 | 同 `(assignment_item_id, student_id, submission_url)` 已存在时返回既有 id |
| 可能错误 | `42501` 非接收人/任务关闭/逾期；`22023` URL/结果/题目不合法 |
| 前端调用 | `features/student/actions.ts` `registerSubmissionAction` |

### 2.8 `training.review_submission`

| 项 | 内容 |
|---|---|
| 签名 | `review_submission(p_submission_id uuid, p_decision text, p_score numeric default null, p_comment text default null) returns uuid`（返回 `coach_reviews.id`） |
| 所需角色 | `can_review_submission(p_submission_id)`（任务机构管理角色 / platform_admin / 该学生所在班级的 instructor·assistant） |
| 职责 | 追加 `coach_reviews` → 更新提交 `status`（verified/rejected）+ `current_review_id` → 新 verified 时把同题旧 verified 置 `superseded` → 触发器重算进度 → 通知学生 → 写审计 `submission.reviewed` |
| 内部校验 | decision ∈ {verified_accepted,verified_partial,rejected}；评语 ≤1000；分数 0–9999；提交存在；提交不能是 `superseded` |
| 可能错误 | `42501` 无审核权；`22023` 参数/提交状态不合法 |
| 前端调用 | `features/submissions/actions.ts` `reviewSubmissionAction` |

```ts
const { data: reviewId } = await training.rpc("review_submission", {
  p_submission_id: submissionId,
  p_decision: "verified_accepted",
  p_score: 100,
  p_comment: "确认 AC，做法与题解一致。",
});
```

### 2.9 `training.mark_notification_read`

| 项 | 内容 |
|---|---|
| 签名 | `mark_notification_read(p_notification_id uuid) returns void` |
| 所需角色 | 通知本人 |
| 职责 | `read_at = coalesce(read_at, now())`（幂等） |
| 可能错误 | `42501` 通知不存在或不属于当前用户 |
| 前端调用 | `features/student/actions.ts`、`features/notifications/actions.ts` |

### 2.10 `training.confirm_contest_score`

| 项 | 内容 |
|---|---|
| 签名 | `confirm_contest_score(p_assignment_id uuid) returns void` |
| 所需角色 | `can_manage_assignment(...)` |
| 职责 | 锁 `contest_configs` → `score_confirmed_at=now()` → 给每个接收人追加 `confirm` 事件 → 写审计 `contest.score_confirmed` |
| 内部校验 | 必须是模拟赛（有配置）；**已确认不可重复确认** |
| 可能错误 | `42501`；`22023` 非比赛/已确认 |
| 前端调用 | `features/contests/actions.ts` `confirmContestScoreAction` |

### 2.11 `training.freeze_contest`

| 项 | 内容 |
|---|---|
| 签名 | `freeze_contest(p_assignment_id uuid, p_frozen boolean) returns void` |
| 所需角色 | `can_manage_assignment(...)` |
| 职责 | 追加 `freeze` 事件（reason「榜单冻结/解冻」）→ `scoreboard_visibility = hidden`（冻结）/`participants`（解冻）→ 写审计 `contest.frozen` / `contest.unfrozen` |
| 内部校验 | 必须是比赛；**成绩确认后不能冻结/解冻** |
| 可能错误 | `42501`；`22023` 非比赛/已确认 |
| 前端调用 | `features/contests/actions.ts` `freezeContestAction` |

### 2.12 `training.archive_assignment`（0210 新增）

| 项 | 内容 |
|---|---|
| 签名 | `archive_assignment(p_assignment_id uuid) returns void` |
| 所需角色 | `app_private.can_manage_assignment(p_assignment_id)`（任务机构 owner/admin/coach 或 platform_admin） |
| 职责 | 锁任务行 → 置 `status='archived'` → 写审计 `assignment.archived`（before/after status） |
| 内部校验 | 任务存在；已 `archived` 直接返回（幂等）；`published` 抛 `22023`（须先 `close_assignment`）；仅 `draft`/`closed` 可归档 |
| 可能错误 | `42501` 无权限；`22023` 任务不存在 / 已发布需先关闭 / 状态不允许 |
| 前端调用 | ✅ 已接入：`features/assignments/actions.ts` `archiveAssignmentAction`；`features/assignments/components/assignment-status-actions.tsx` 提供「归档」按钮（仅 draft/closed 可点，published 提示先结束） |

```ts
const { error } = await training.rpc("archive_assignment", {
  p_assignment_id: assignmentId,
});
```

---

## 3. 允许客户端直接 CRUD 的表与列

> 以下授权来自迁移中的显式 `grant`（0011 / 0016 / 0104 / 0105 / 0106 / 0205 / 0206 / 0209 / 0301）。**RLS 仍逐行裁决**；应用层应尽量优先走 RPC。

### 3.1 可 `INSERT`

| 表 | 授权 | RLS 条件 |
|---|---|---|
| `public.profiles` | insert | `id = 本人`（正常由注册触发器写入，客户端 insert 仅兜底） |
| `public.classes` | insert | 机构 (owner/admin/coach) 且 `created_by=本人` |
| `training.oj_platforms` | insert/update/delete | `is_platform_admin()` |
| `training.problems` | insert/update/delete | `can_write_problem_bank()`（insert 另需 `created_by=本人`；delete 仅 platform_admin） |
| `training.tags` | insert/update/delete | `can_write_problem_bank()`（delete 仅 platform_admin） |
| `training.problem_tags` | insert/delete | `can_write_problem_bank()` |
| `training.training_sets` | insert | 机构 (owner/admin/coach) 且 `owner_id=本人` |
| `training.training_set_versions` | insert/delete | `can_manage_training_set(...)` 且 `created_by=本人` |
| `training.training_set_sections` / `training_set_items` | insert/update/delete | `can_manage_training_set_version(version_id)`（父版本 published 后触发器拒绝；0111 起 **INSERT 也只允许 draft 版本**，items 的 `section_id` 必须同版本） |
| `training.training_set_publications` | insert | 可管理题单 且初始 status ∈ {draft,pending_review} |
| `training.training_set_favorites` | insert/delete | 本人 且可读该题单 |
| `training.assignments` | insert | 机构 (owner/admin/coach) 且 `created_by=本人` |
| `training.assignment_sections` / `assignment_items` | insert/update/delete | `can_manage_assignment` 且任务为 draft |
| `training.contest_configs` | insert/update | `can_manage_assignment` 且未确认成绩；任务必须 `type='contest'` |
| `training.notifications` | **无 insert 授权** | 写只经 RPC/触发器 |

### 3.2 可 `UPDATE`（列级授权，未列出的列客户端不可改）

| 表 | 可更新列 |
|---|---|
| `public.profiles` | `display_name, real_name, avatar_url, bio, locale, timezone` |
| `public.organizations` | `name, description, logo_url` |
| `public.classes` | `name, code, description, term, status` |
| `training.training_sets` | `title, description, visibility, status` |
| `training.training_set_versions` | `title_snapshot, description_snapshot, note, parent_version_id` |
| `training.training_set_publications` | `title, summary, category, status, submitted_at, review_note` |
| `training.assignments` | `title, description, assignment_type, source_training_set_id, source_version_id, start_at, due_at, allow_late, late_until_at` |
| `training.contest_configs` | `duration_seconds, scoring_mode, penalty_seconds, scoreboard_visibility, freeze_seconds, rules_md` |
| `training.notifications` | `read_at` |
| `public.invites` | `revoked_at`（**0016**：列级授权；RLS 策略 `invites_update_revoke` 仅允许机构 owner/admin/coach 且仅"未撤销 → 非空 `revoked_at`"这一种变更） |

### 3.3 只读（客户端仅有 SELECT，写入只经 RPC/触发器）

`public.platform_roles`、`public.organization_members`、`public.class_members`、
`training.audit_logs`、`training.assignment_targets`、`training.assignment_recipients`、`training.assignment_recipient_sources`、
`training.student_task_progress`、`training.student_submissions`、`training.coach_reviews`、`training.contest_score_events`、
`training.training_set_copies`。

### 3.4 匿名可读

| 对象 | 授权 |
|---|---|
| `training.oj_platforms` | select |
| `training.problems` | select（**列级**：`id, platform_id, external_id, title, url, difficulty_original, difficulty_internal, competition_tags, summary, created_at`） |
| `training.tags`、`training.problem_tags` | select |
| `training.training_sets` / `training_set_versions` / `training_set_sections` / `training_set_items` | select（RLS：仅 public + approved 上架 + published 版本链） |
| `training.training_set_publications` | select（RLS：仅 `status='approved'`） |
| `training.list_marketplace(...)` | execute |

---

## 4. 视图字段

所有视图 `security_invoker = true`（PG15+），底层表 RLS 对调用者生效；`grant select ... to authenticated`。

| 视图 | 字段（类型） |
|---|---|
| `training.v_contest_scoreboard` | `assignment_id uuid, student_id uuid, display_name text, total_score numeric(10,2), total_penalty integer, solved_count integer, last_event_at timestamptz` |
| `training.v_class_assignment_completion` | `class_id uuid, class_name text, assignment_id uuid, student_count integer, completed_count integer, completion_ratio numeric(5,4)` |
| `training.v_org_assignment_overview` | `org_id uuid, assignment_id uuid, title text, assignment_type text, status text, due_at timestamptz, recipient_count integer, completed_count integer, completion_ratio numeric(5,4), submission_count integer` |
| `training.v_student_training_overview` | `student_id uuid, assignment_id uuid, org_id uuid, title text, due_at timestamptz, recipient_status text, items_total integer, items_accepted integer, items_pending_review integer, completion_ratio numeric(5,4), last_submission_at timestamptz` |

```ts
// 榜单（受 contest_score_events RLS 过滤：冻结窗口/可见性）
const { data } = await training
  .from("v_contest_scoreboard")
  .select("*")
  .eq("assignment_id", assignmentId)
  .order("total_score", { ascending: false });

// 机构任务总览
const { data: overview } = await training
  .from("v_org_assignment_overview")
  .select("*")
  .eq("org_id", orgId)
  .order("due_at", { ascending: false });
```

---

## 5. Storage bucket 与访问策略

| Bucket | 公共 | 大小限制 | MIME | 路径约定 | 策略（`storage.objects`） |
|---|---|---|---|---|---|
| `avatars` | ✅ 公开读 | 5 MiB | png/jpeg/webp | `avatars/{user_id}/{file}` | `avatars_read`（anon+authenticated 可读）；`avatars_owner_insert/update/delete`（本人 `foldername[1]=auth.uid()`） |
| `org-assets` | ✅ 公开读 | 10 MiB | png/jpeg/webp/svg+xml | `org-assets/org/{org_id}/{file}` | `org_assets_read`（可读）；`org_assets_manager_insert/update/delete`（`foldername[1]='org'` 且 `foldername[2]` 是 uuid 且 `has_org_role(org_id,{owner,admin,coach})`） |
| `submission-evidence` | ❌ 私有 | 10 MiB | png/jpeg/webp/pdf | `submission-evidence/{assignment_id}/{student_id}/{file}` | `submission_evidence_select`（本人接收且 `foldername[2]=auth.uid()`，或 `can_manage_assignment`/`can_review_assignment`）；`_insert`/`_delete`（本人接收人且路径第二段=本人） |
| `exports` | ❌ 私有 | 50 MiB | csv/json/xlsx | `exports/{user_id}/{yyyy-mm}/{file}` | `exports_select_self`（本人或平台 staff）；`exports_insert_self`/`exports_delete_self`（本人） |

> Storage 策略在 `do $$ if exists (select 1 from pg_namespace where nspname='storage') $$` 中创建，仅在 Supabase 生效；**私有 bucket 请使用签名 URL**，不要生成永久 public URL。真实项目上线前需按 `docs/RLS_SECURITY.md` §8.3 手工验证 T-09。

---

## 6. 附录：Schema 使用与版本

| 项 | 值 |
|---|---|
| 暴露 schema | `public`、`training`（`supabase/config.toml [api].schemas`；迁移 0011 设置 `authenticator.pgrst.db_schemas`） |
| `app_private` | 不暴露；`revoke all ... from public, anon` |
| PostgREST 最大行数 | `config.toml max_rows = 1000` |
| 类型定义 | `packages/database-types/src/database.types.ts`（手写契约，`Relationships` 为空 → 禁用嵌套 select） |
| 前端调用入口 | `features/*/actions.ts`（写）、`features/*/queries.ts`（读） |

---

*文档版本 2026-12-12 · 对应仓库快照。*
