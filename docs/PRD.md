# PRD — Yanpb Training Hub 产品需求文档

> 文档版本 2026-12-12 · 对应仓库快照（`C:\Users\Hetao\Desktop\题单`）。
> 事实来源：`supabase/migrations/*.sql`（唯一数据库真相）、`apps/training-hub/{app,features,lib,components}`、`packages/*`、根 `package.json`。
> 与 Phase 0 设计文档冲突时，以代码/迁移为准，并在本文件「§9 与 Phase 0 设计的差异」中标注。

---

## 1. 产品定位

**Yanpb Training Hub** 是多机构信息学竞赛（OI/ICPC）训练管理 SaaS：机构建立班级，教练维护统一题库、组装题单、向多个班级分发训练任务；学生在**外部 OJ**（洛谷、Codeforces、AtCoder 等）做题后回平台登记提交链接与自报结果；教练审核后系统计算训练进度与班级完成率，并可组织模拟赛。

一句话：**把"题单 → 任务分发 → 外部 OJ 做题 → 人工审核 → 统计分析"这条离线训练流程做成可审计的线上流水线**。

### 1.1 产品目标

| 目标 | 可验证结果 |
|---|---|
| 多租户隔离 | 机构 A 的成员在任何页面/接口都读不到机构 B 的私有数据（RLS 最终裁决） |
| 3 分钟组一套题 | URL 批量导入题库 → 题单编辑器拖拽/分组 → 发布不可变版本 |
| 一次分发多班 | 同一任务同时发给 A/B/C 班，同一学生只生成 **1 条**接收记录，多来源可追溯 |
| 申报 ≠ 已验证 | 学生只能写 `self_reported_result`，`status='verified'` 只能由教练审核 RPC 写入 |
| 历史可回溯 | 已发布题单版本不可改；任务存题目快照；审核/成绩/审计只追加 |

### 1.2 产品边界（明确不做）

| 不做 | 原因 | 现状 |
|---|---|---|
| 自建判题机 / 沙箱评测 | Phase 0 起锁定"不做自研判题" | 无判题代码，仅登记 + 审核 |
| 爬取 OJ 题面/结果作为唯一来源 | 版权 + 合规 + 稳定性 | 只存自写摘要；URL 域名白名单校验 |
| 自动信任学生自报 AC | 防伪造 | `status` 与 `self_reported_result` 分离 |
| 邮箱跨项目合并用户 | 身份安全 | 统一 Supabase Auth，禁止按邮箱合并 |
| 客户端自定义角色/提权 | 权限由数据库裁决 | 角色枚举 CHECK + 只经 RPC 写入 |
| 生产自动执行迁移 | 变更风险 | `docs/DEPLOYMENT.md` 规定人工执行 + 备份 |

---

## 2. 角色模型

角色分三层，互不替代（详见 `docs/RLS_SECURITY.md`）。

| 层 | 角色 | 存储 | 获得方式 |
|---|---|---|---|
| 平台 | `platform_admin`、`support` | `public.platform_roles` | 受控 SQL bootstrap；`public.grant_platform_role()` / `revoke_platform_role()`（仅 platform_admin 可调用） |
| 机构 | `owner`、`admin`、`coach`、`assistant`、`student` | `public.organization_members.role` | 创建机构成为 owner；邀请码兑换；`change_member_role` / `transfer_ownership` |
| 班级 | `instructor`、`assistant`、`student` | `public.class_members.role` | `add_class_member` RPC / 班级范围邀请码 |

关键规则（迁移内实现，不是文案）：

- 注册（`auth.users` → `handle_new_user` 触发器）**只写 `profiles` 展示名，不写任何角色**，新用户零权限；
- `support` 只读：后台写操作全部先 `requirePlatformAdmin()`，服务端直接 404；
- 班级角色不放大机构角色：`instructor` 需机构角色 ∈ (`owner`,`admin`,`coach`)（`add_class_member` 内校验）；
- 不得越级：coach 只能管理 assistant/student；admin 不能动 owner/admin；owner 转移需 `transfer_ownership`。

---

## 3. 核心业务流程

### 3.1 主流程：题单 → 任务 → OJ 登记 → 审核 → 统计

```mermaid
flowchart LR
  A[教练：题库录入/URL 导入] --> B[题单编辑器组题]
  B --> C[RPC publish_training_set_version：冻结不可变版本]
  C --> D[RPC create_assignment：targets→接收人去重→题目快照]
  D --> E[RPC publish_assignment：draft→published + 批量通知]
  E --> F[学生端任务中心可见]
  F --> G[学生跳转外部 OJ 做题]
  G --> H[RPC register_submission：登记链接/编号/自报结果]
  H --> I[教练审核队列]
  I --> J[RPC review_submission：追加 coach_reviews + 重算进度]
  J --> K[班级/机构完成率、学生画像、训练日历]
```

各步骤的数据库保证：

| 步骤 | RPC / 机制 | 关键保证 |
|---|---|---|
| 题库导入 | `features/problems/actions.ts`（两阶段 URL 解析 + 批量 upsert） | `unique(platform_id, external_id)` 去重；`problems.url` 域名必须命中 `oj_platforms.allowed_hosts`（触发器校验） |
| 题单版本 | `training.publish_training_set_version(p_set_id, p_note)` | 生成 `checksum`；旧 published 归档；published 后 UPDATE/DELETE 被触发器拒绝 |
| 任务分发 | `training.create_assignment(p_payload jsonb)` | 同一学生多班命中只写 1 条 `assignment_recipients`；`assignment_recipient_sources` 记录 N 条来源；`assignment_items` 存快照 |
| 发布任务 | `training.publish_assignment(p_assignment_id)` | 发布前补齐接收人/进度行；批量写 `notifications`；写 `audit_logs` |
| 学生登记 | `training.register_submission(...)` | 仅接收人；任务必须 published；逾期按 `allow_late`/`late_until_at`；URL 域名白名单；同凭证幂等返回既有记录；`status` 恒为 `pending_review` |
| 教练审核 | `training.review_submission(...)` | `can_review_submission` 判定；`coach_reviews` 只追加；同题旧 verified 置 `superseded`；触发器重算 `student_task_progress`；通知学生 + 审计 |
| 发布上架 | `public.review_publication(...)` | 仅平台 admin/support；只有 `pending_review` 可审；写审计 |

### 3.2 模拟赛流程

1. 教练在 `/coach/contests/new` 选题单版本 + 参赛班级 + 时长/计分/榜单可见性 → `create_assignment`（`assignment_type='contest'`）→ 插入 `contest_configs`（RLS：`can_manage_assignment` 且未确认成绩，且触发器校验任务类型必须是 contest）→ `publish_assignment`。
2. 学生在 `/student/tasks/[id]` 看到倒计时（`contest_configs.duration_seconds`）与题目，登记外部 OJ 提交。
3. 教练在 `/coach/contests/[id]` 查看榜单（视图 `training.v_contest_scoreboard`），可 `freeze_contest` 冻结/解冻（追加 `freeze` 事件 + `scoreboard_visibility` 切换）、`confirm_contest_score` 确认成绩（置 `score_confirmed_at`、追加 `confirm` 事件、写审计，且之后配置不可再改）。

### 3.3 公开市场流程

教练把题单可见性设为 `public` → 发布版本 → 提交上架（`training_set_publications`，初始 `pending_review`）→ 平台 admin/support 在 `/admin/marketplace` 审核（`review_publication`）→ 市场页 `/marketplace` 通过 `training.list_marketplace()` 只读 approved 的公开字段（含作者展示名）→ 其他机构教练 `copy_public_training_set` 生成独立副本（`training_set_copies` 保留来源题单/版本/许可快照）。

---

## 4. 页面清单（真实路由）

路由均来自 `apps/training-hub/app/**`（括号目录为 Next.js 路由组，不影响 URL）。

### 4.1 公共站与认证

| 路径 | 文件 | 说明 |
|---|---|---|
| `/` | `app/(marketing)/page.tsx` | 产品首页（Hero/功能/角色/流程/页脚） |
| `/pricing` | `app/(marketing)/pricing/page.tsx` | 定价/机构方案占位页 |
| `/login` | `app/(auth)/login/page.tsx` | 邮箱密码登录，支持 `?next=` 站内回跳 |
| `/register` | `app/(auth)/register/page.tsx` | 注册（可填邀请码，注册后调用 `redeem_invite`） |
| `/forgot-password` | `app/(auth)/forgot-password/page.tsx` | 发送密码重置邮件（回跳 `/reset-password`） |
| `/reset-password` | `app/(auth)/reset-password/page.tsx` | 处理 recovery code 并设置新密码 |
| `/marketplace` | `app/marketplace/page.tsx` | 公开题单市场（搜索/分类/收藏/复制） |
| `/marketplace/[slug]` | `app/marketplace/[slug]/page.tsx` | 题单元详情 |
| `/student/home` 等 | 见 4.4 | 登录后按角色进入各自工作台 |

### 4.2 机构后台 `/org/[orgSlug]`

| 路径 | 说明 |
|---|---|
| `/org/new` | 创建机构（`create_organization` RPC） |
| `/org/[orgSlug]` | 机构入口（重定向到 dashboard） |
| `/org/[orgSlug]/dashboard` | 机构概览 |
| `/org/[orgSlug]/members` | 成员列表 / 改角色 / 移除 / 转移所有权入口 |
| `/org/[orgSlug]/classes` | 班级列表 / 新建 / 归档 |
| `/org/[orgSlug]/classes/[classId]` | 班级详情：名单、加成员（instructor/assistant/student）、移除 |
| `/org/[orgSlug]/invites` | 邀请码：生成（org/class 范围、角色、次数、有效期）/ 撤销 |
| `/org/[orgSlug]/settings` | 机构资料（名称/简介/Logo）与所有权转移 |

### 4.3 教练工作台 `/coach`

| 路径 | 说明 |
|---|---|
| `/coach/dashboard` | 教练概览 |
| `/coach/problems` | 统一题库列表（筛选/搜索/内部难度） |
| `/coach/problems/new` | 单题录入（含 OJ URL 校验） |
| `/coach/problems/import` | URL 批量导入向导（解析→去重→确认批量写入） |
| `/coach/training-sets` | 题单列表 |
| `/coach/training-sets/create` | 新建题单 |
| `/coach/training-sets/[id]` | 题单编辑器：属性/分组/题目/发布版本/提交市场 |
| `/coach/assignments` | 任务列表（草稿/已发布/已结束/已归档） |
| `/coach/assignments/new` | 创建任务（选题单版本、目标班级/学生、时间、是否允许逾期） |
| `/coach/assignments/[id]` | 任务详情：发布/结束/归档、完成情况、提交入口 |
| `/coach/submissions` | 提交审核队列（通过 AC / 部分通过 / 驳回 + 分数 + 评语） |
| `/coach/contests` | 模拟赛列表 |
| `/coach/contests/new` | 创建模拟赛 |
| `/coach/contests/[id]` | 比赛工作台：倒计时、参赛名单、榜单、冻结/解冻、确认成绩 |
| `/coach/analytics` | 教练分析（班级完成率、学生画像、知识点范围） |

### 4.4 学生端 `/student`

| 路径 | 说明 |
|---|---|
| `/student` | 学生入口 |
| `/student/home` | 训练中心（待办/进行中/逾期） |
| `/student/tasks` | 我的任务（筛选） |
| `/student/tasks/[id]` | 任务详情：题目快照、OJ 跳转、登记提交 |
| `/student/submissions` | 我的提交与审核状态 |
| `/student/history` | 训练历史 |
| `/student/calendar` | 训练日历（Asia/Shanghai） |
| `/student/notifications` | 站内通知（未读角标、标记已读） |
| `/student/profile` | 个人资料（昵称/真实姓名/头像/简介/时区） |

### 4.5 平台管理 `/admin`

| 路径 | 说明 |
|---|---|
| `/admin` → `/admin/dashboard` | 平台概览 |
| `/admin/organizations` | 机构列表、停用/启用（`set_organization_status`） |
| `/admin/users` | 用户与平台角色（授予/撤销 `support`；`platform_admin` 只能受控 bootstrap） |
| `/admin/marketplace` | 上架审核（通过/驳回 + 备注，`review_publication`） |
| `/admin/reports` | 平台报表 |
| `/admin/audit-logs` | 审计日志（筛选 + CSV 导出 route：`/admin/audit-logs/export`） |
| `/api/health` | `app/api/health/route.ts` | 健康检查：返回 `{ status, supabaseConfigured, database: up\|down\|unconfigured, timestamp }`（不泄露密钥/错误原文） |

> 受保护路由统一由 `apps/training-hub/middleware.ts` 拦截：`/org`、`/coach`、`/student`、`/admin` 未登录跳 `/login?next=`；已登录访问 `/login|/register|/forgot-password` 跳 `/student/home`。

---

## 5. 非功能需求

| 类别 | 要求 | 实现现状 |
|---|---|---|
| 安全 | 全部业务表启用 RLS；权限最终由 RLS/RPC 裁决；`app_private` 不暴露 | 49 个迁移文件；`scripts/verify-db.mjs` 结构断言全部通过（14 项；RLS 开启、SECURITY DEFINER 固定 `search_path`、anon 无 `app_private` usage、27 个 RPC 存在） |
| 隔离 | 跨机构返回 0 行；跨机构访问页面 404（不泄露存在性） | `getActiveOrgContext()` 非成员 `notFound()`；RLS 策略 |
| 性能 | 列表分页；`org_id` + 状态/时间复合索引；判定函数 `STABLE` | `0401_index_optimization.sql` 补充 8 个部分索引 |
| 可维护 | TypeScript strict、禁 `any`；类型集中 `@yanpb/database-types` | 已启用；`database.types.ts` 目前为**手写**契约（非 `supabase gen types` 产物，见 §9） |
| 可观测 | 审计只追加；错误映射中文提示 | `training.audit_logs` + `lib/errors.ts` |
| 可用性 | 无凭据环境下 `next build` 仍可构建；页面有加载/空/错误态 | `lib/env.ts` 惰性读取；各路由组 `loading.tsx`/`error.tsx` |
| 合规 | 不存第三方完整题面；提交凭证私有 bucket + 签名 URL | `problems.summary` 仅自写摘要；`submission-evidence` 私有 |
| 时区 | 展示统一 `Asia/Shanghai` | `profiles.timezone` 默认 `Asia/Shanghai`；`lib/format.ts` |
| 限流 | 敏感接口限流 | `app_private.consume_rate_limit()` 已就绪，**尚未接入登录/兑换等接口**（Phase 5 后续） |

---

## 6. 验收场景（可复现）

| 编号 | 场景 | 期望 |
|---|---|---|
| A-01 | 新用户注册后直接访问 `/org/任意slug` | 404，看不到任何机构数据 |
| A-02 | 用户创建机构 | 成为 `owner`，`audit_logs` 出现 `org.created` |
| A-03 | 生成邀请码 → 学生注册时填写 | 加入机构，角色正确；码只存哈希 |
| A-04 | 同一学生同时属于 A/B 两班，任务同时发给两班并发布 | `assignment_recipients` 仅 1 行，`assignment_recipient_sources` 2 行 |
| A-05 | 学生登记 AC 链接 | 提交 `pending_review`；`status` 不可由学生写为 `verified` |
| A-06 | 教练审核通过 | 追加 `coach_reviews`；进度 `items_accepted`/`completion_ratio` 重算 |
| A-07 | 同一 URL 重复登记 | 返回既有记录，不产生重复行 |
| A-08 | 修改已发布版本 | 被 42501 拒绝 |
| A-09 | 跨机构读私有题单/任务/提交 | 0 行 |
| A-10 | 平台 support 执行停用机构 | 服务端 404（前端按钮隐藏不算权限） |

---

## 7. 数据与内容约束（产品层）

- 题单三种可见性：`private`（作者 + 机构 owner/admin 可读）、`team`（同机构成员）、`public`（同机构 + 已 approved 上架的公开版本可被外部读取）。
- 任务类型：`daily_training`（日常训练）、`special_training`（专项）、`intensive_training`（集训）、`contest`（模拟赛）。
- 提交状态：`pending_review` → `verified` / `rejected`；同题新 verified 生效时旧 verified 置 `superseded`（历史保留）。
- 接收人状态由触发器维护：`assigned` / `in_progress` / `completed`（ratio=1）/ `exempt`（人工豁免，进度重算不覆盖）。
- 审核结论：`verified_accepted`、`verified_partial`、`rejected`；`score` 可选（0–9999）。
- 榜单可见性：`public` / `participants` / `coaches` / `hidden`，另有 `freeze_seconds` 冻结窗口。

---

## 8. 里程碑与当前状态

| 阶段 | 内容 | 状态（本快照） |
|---|---|---|
| Phase 0 | 审计 + 设计文档 | ✅ 文档在 `docs/architecture` 等目录 |
| Phase 1 | 身份/租户/班级/邀请 + RLS | ✅ 迁移 0001–0015 |
| Phase 2 | 题库/题单/市场 | ✅ 迁移 0100–0110 |
| Phase 3 | 任务/提交/审核/通知 | ✅ 迁移 0200–0209 |
| Phase 4 | 模拟赛 | ✅ 迁移 0300–0303 |
| Phase 5 | 分析/加固/限流/额度 | 🟡 迁移 0400–0405 已落地；应用端限流接入、Sentry 等未完成 |
| 上线 | Supabase/Vercel 真实部署 | ⏸ 未执行：缺 Supabase 项目与凭据（G-01/G-02） |

---

## 9. 与 Phase 0 设计的差异（以迁移/代码为准）

| 项 | Phase 0 文档 | 实际实现 | 以谁为准 |
|---|---|---|---|
| 迁移清单 | `0001–0014` | **实际 49 个**：另含 `0015_platform_roles_rpc`、`0016_invite_revoke`、`0111_section_item_insert_guard`、`0210_archive_assignment` 四个 forward-only 追加迁移 | 迁移 |
| `app_private` | "0 表"，仅函数/视图 | 含 3 张内部表：`rate_limit_buckets`、`audit_retention_runs`、`org_quotas`（均 RLS + 不授予客户端） | 迁移 |
| `profiles` 读策略 | 仅本人；同机构展示名通过视图/RPC | 追加 `profiles_select_platform_staff`：平台 staff 可读全部 profiles（表内无邮箱列） | 迁移 |
| RPC 命名/签名 | `create_organization(name, slug)`、`register_submission(...)` 等简写 | 实际参数名带 `p_` 前缀，且参数个数/默认值以迁移为准（共 27 个 RPC，见 `docs/API_REFERENCE.md`） | 迁移 |
| 应用分层 | 设计有 `apps/training-hub/services/*` 用例层 | 实际按 `features/<domain>/{actions,queries}.ts` 组织，无 `services/` 目录 | 代码 |
| 数据库类型 | `supabase gen types` 生成物 | `packages/database-types/src/database.types.ts` 为手写契约（注释说明接入真实项目后可一键替换），`Relationships` 为空 | 代码 |
| 邀请码撤销 | `invites.revoked_at` 可写 | **已修复（0016）**：列级 `grant update (revoked_at)` + RLS 策略 `invites_update_revoke`（owner/admin/coach，仅未撤销→非空 revoked_at）；无新 RPC | 迁移 |
| 任务归档 | `status` 由 RPC/策略管理 | **已修复（0210 + 应用端）**：新增 `training.archive_assignment(uuid)`（仅 draft/closed 可归档，published 需先结束，写审计）；任务详情页已提供归档按钮 | 迁移/代码 |
| 平台角色授予 | 仅受控 SQL | **已修复**：0015 提供 `grant_platform_role`/`revoke_platform_role` RPC，`features/admin/actions.ts` 已切换（无 service_role 直写） | 迁移/代码 |
| 已发布版本不可变 | 设计"发布后不可变" | **已补齐（0111）**：0105 只拦 UPDATE/DELETE，0111 新增 INSERT 守卫（只允许写 `draft` 版本） | 迁移 |
| 邮件回跳 | `supabase/config.toml` 配 `/auth/callback` | 应用无 `/auth/callback` 路由；密码重置实际回跳 `/reset-password`，`/reset-password` 客户端交换 recovery code | 代码 |
| README 状态 | 仍写"当前仅 PHASE 0 文档、无应用代码" | 仓库已有完整应用与 49 个迁移（README 由 lead 维护） | 代码 |

---

*文档版本 2026-12-12 · 对应仓库快照。*
