# ARCHITECTURE — 系统架构

> 文档版本 2026-12-12 · 对应仓库快照。
> 事实来源：根 `package.json`、`apps/training-hub/{package.json,next.config.ts,middleware.ts,lib/**,features/**}`、`packages/*/package.json`、`supabase/config.toml`、`supabase/migrations/*.sql`。
> 设计意图来源：`docs/architecture/target-architecture.md`（Phase 0，12 条 ADR）。与代码冲突处以代码为准（见 §10）。

---

## 1. 架构总览

**模块化单体（Modular Monolith）**：一个 Next.js 16 App Router 应用承载公共站、机构后台、教练端、学生端、平台管理；Supabase 提供 Auth、PostgreSQL（三 schema）、Storage；部署在 Vercel。

```mermaid
flowchart LR
  subgraph Browser["浏览器 / 平板 / 手机"]
    A1["公共站 / 市场 /login /register"]
    A2["机构后台 /org/[orgSlug]"]
    A3["教练端 /coach"]
    A4["学生端 /student"]
    A5["平台管理 /admin"]
  end

  subgraph Next["Vercel — Next.js 16 App Router"]
    B1["Server Components（RSC）<br/>页面装配 + 读取"]
    B2["Server Actions（use server）<br/>所有表单写操作"]
    B3["Route Handlers<br/>/admin/audit-logs/export<br/>/api/health"]
    B4["middleware.ts<br/>会话刷新 + 路由守卫"]
    B5["lib/supabase/{server,client,admin}"]
  end

  subgraph Supa["Supabase（单项目）"]
    C1["Auth：auth.users"]
    C2["PostgREST：public, training"]
    C3["PostgreSQL：public · training · app_private"]
    C4["Storage：avatars / org-assets / submission-evidence / exports"]
    C5["RLS 策略 + SECURITY DEFINER 函数/RPC"]
  end

  A1 --> B1
  A2 --> B1
  A3 --> B1
  A4 --> B1
  A5 --> B1
  A1 --> B2
  A2 --> B2
  A3 --> B2
  A4 --> B2
  A5 --> B2
  B1 --> B5
  B2 --> B5
  B5 --> C2
  B5 --> C1
  C2 --> C5
  C3 --- C5
  B5 --> C4
```

### 1.1 硬性架构原则（实现现状）

| # | 原则 | 代码中的落地 |
|---|---|---|
| P1 | 数据库是权限唯一真相 | 所有业务表 `enable row level security`；写操作优先走 SECURITY DEFINER RPC；前端 `@yanpb/auth-helpers` 只做展示级判断 |
| P2 | 高权限只在服务端 | `SUPABASE_SERVICE_ROLE_KEY` 仅 `lib/supabase/admin.ts` 读取；**唯一使用点**：`app/(admin)/admin/audit-logs/export/route.ts`（导出后写审计，`requirePlatformStaff()` 先行 + 注释说明，属受控保留）；平台角色/机构状态等已全部走 RPC |
| P3 | 快照与版本不可变 | `training_set_versions.status='published'` 后触发器拒绝改/删；任务用 `assignment_items` 快照 |
| P4 | 追加优先 | `coach_reviews`、`contest_score_events`、`audit_logs` 无 UPDATE/DELETE 策略 + `reject_mutation()` 触发器 |
| P5 | 复杂写事务化 | `create_organization`、`create_invite`、`redeem_invite`、`create_assignment`、`publish_assignment`、`register_submission`、`review_submission`、`confirm_contest_score` 等 PL/pgSQL 单事务 |
| P6 | 页面不写 SQL | 页面/RSC 调 `features/<domain>/queries.ts`；组件不直接访问数据库 |
| P7 | 类型来自数据库契约 | `@yanpb/database-types` 提供 `Database`；当前为手写契约（见 §10） |

---

## 2. 技术栈（真实版本，来自根 `package.json`）

| 层 | 选型 | 版本 |
|---|---|---|
| 运行时 | Node.js | `engines.node >= 22`（本机实测 v24） |
| 框架 | Next.js（App Router, Turbopack） | `16.5.1` |
| UI 库 | React / React DOM | `19.3.1` |
| 语言 | TypeScript（`strict`） | `5.9.3` |
| 样式 | Tailwind CSS v4 + `@tailwindcss/postcss` | `4.3.5` |
| 组件原语 | Radix UI（dialog/dropdown/select/tabs/tooltip/...）+ 自研 `@yanpb/ui` | `@radix-ui/* 1.x–2.x` |
| 图标 | lucide-react | `1.91.0` |
| 表单校验 | Zod | `4.6.7` |
| Supabase SDK | `@supabase/supabase-js` / `@supabase/ssr` | `2.120.0` / `0.12.7` |
| 日期 | date-fns | `4.4.0` |
| Toast | sonner | `2.0.8` |
| 单测 | Vitest | `5.1.2` |
| 数据库断言 | PGlite（WASM PostgreSQL） | `@electric-sql/pglite 0.6.3` |
| E2E | Playwright | `@playwright/test 1.66.0`（`playwright.config.ts` + `tests/e2e/smoke.spec.ts` 已就绪；需 Chromium） |
| 数据库 | Supabase PostgreSQL（本地 config.toml 指定 `major_version = 17`） | — |
| 部署 | Vercel（应用）+ Supabase（数据） | — |

> 依赖全部固定在根 `package.json`，子包不重复声明（`apps/training-hub/package.json` 只有 name/scripts）。

---

## 3. Monorepo 结构与目录地图

npm workspaces：`["apps/*", "packages/*"]`。

```
C:\Users\Hetao\Desktop\题单\
├─ package.json                 # 根：workspaces、统一脚本、精确依赖
├─ tsconfig.base.json           # strict 基线
├─ eslint.config.mjs            # ESLint flat config（禁 any）
├─ .prettierrc.json
├─ apps/
│  └─ training-hub/             # 唯一 Next.js 应用
│     ├─ app/
│     │  ├─ layout.tsx, globals.css, error.tsx, loading.tsx, not-found.tsx
│     │  ├─ (marketing)/        # /  /pricing
│     │  ├─ (auth)/             # /login /register /forgot-password /reset-password
│     │  ├─ (org)/org/          # /org/new, /org/[orgSlug]/**（dashboard/members/classes/invites/settings）
│     │  ├─ (coach)/coach/      # dashboard/problems/training-sets/assignments/submissions/contests/analytics
│     │  ├─ (student)/student/  # home/tasks/submissions/history/calendar/notifications/profile
│     │  ├─ (admin)/admin/      # dashboard/organizations/users/marketplace/reports/audit-logs(+export route)
│     │  ├─ api/health/         # 健康检查 Route Handler（不含凭据/错误原文）
│     │  └─ marketplace/        # /marketplace, /marketplace/[slug]
│     ├─ components/
│     │  ├─ shell/              # AppShell、SidebarNav、OrgSwitcher、UserMenu、MobileNav、nav-types
│     │  ├─ marketing/          # 首页区块
│     │  ├─ charts/             # donut-stat、progress-bar-list、rank-table、trend-bars
│     │  └─ theme/              # theme-script、theme-toggle
│     ├─ features/              # 领域层：admin, analytics, assignments, auth, classes, contests,
│     │                         #        invites, marketplace, members, notifications, orgs,
│     │                         #        problems, student, submissions, training-sets
│     ├─ lib/
│     │  ├─ supabase/{server,client,admin}.ts   # 三种 client，职责严格区分
│     │  ├─ auth/session.ts     # getSession/requireUser/getActiveOrgContext/…（React cache）
│     │  ├─ env.ts              # 惰性环境变量（无凭据也能 next build）
│     │  ├─ errors.ts           # 数据库/网络错误 → 中文提示（toUserMessage）
│     │  ├─ action-result.ts    # ActionState 统一返回类型
│     │  └─ format.ts           # Asia/Shanghai 日期格式化
│     ├─ middleware.ts          # 会话刷新 + /org /coach /student /admin 守卫
│     ├─ next.config.ts         # Turbopack root + resolveAlias(@yanpb/* 相对路径)、typescript.ignoreBuildErrors（类型检查走独立质量门）
│     └─ .env.example
├─ packages/
│  ├─ database-types/           # Database 类型 + 行类型（手写契约，可被 supabase gen types 替换）
│  ├─ shared-types/             # 角色/状态枚举与中文标签、OJ URL 解析（oj.ts）
│  ├─ shared-validation/        # Zod schema + parseForm + zodFieldErrors
│  ├─ auth-helpers/             # 纯函数：hasOrgRole/isOrgManager/canManageClass/canReviewClass/…
│  └─ ui/                       # Button/Input/Card/Table/Dialog/Select/Tabs/EmptyState/PageHeader/StatCard/…
├─ supabase/
│  ├─ config.toml               # 本地 CLI 配置（schemas = ["public","training"]）
│  ├─ migrations/               # 49 个版本化 SQL（0001–0016 / 0100–0111 / 0200–0210 / 0300–0303 / 0400–0405）
│  ├─ seed.sql                  # 仅本地参考数据（OJ 平台 + 标签），不含用户/机构
│  └─ tests/                    # 0000_fixture.sql + 5 个 RLS 断言文件
├─ scripts/verify-db.mjs        # PGlite 重放迁移 + 结构断言 + RLS 断言（npm run test:db）
└─ docs/                        # 本套九份文档 + Phase 0 设计文档
```

### 3.1 包依赖边界

| 包 | 允许依赖 | 禁止 |
|---|---|---|
| `apps/training-hub` | `@yanpb/*`、supabase-js、zod | 在客户端组件直接访问数据库 |
| `packages/database-types` | 无（纯类型） | 手改与迁移漂移（当前为手写契约，见 §10） |
| `packages/shared-types` | 无运行时依赖 | 依赖 React/Next |
| `packages/shared-validation` | zod | 依赖 React/Next（`parseForm` 只依赖 `FormData`） |
| `packages/auth-helpers` | `@yanpb/database-types`（仅类型） | 访问数据库、业务规则 |
| `packages/ui` | react、radix、tailwind-merge、clsx、cva | 访问数据库、读取权限、`any` |

---

## 4. 应用内分层与数据访问

```text
app/(group)/route/page.tsx          RSC：requireUser()/getActiveOrgContext() → features/queries.ts → 渲染
        ↓
features/<domain>/queries.ts        只读查询（服务端；带 org_id 过滤 + 分页）
features/<domain>/actions.ts        "use server" 写操作：Zod 解析 FormData → 权限二次校验 → RPC/受控写 → revalidatePath
        ↓
lib/supabase/{server,client,admin}.ts 连接层
        ↓
Supabase PostgREST / RPC / Storage   最终裁决：RLS + SECURITY DEFINER
```

### 4.1 三种 Supabase client

| 文件 | 凭证 | 用途 |
|---|---|---|
| `lib/supabase/server.ts` | anon key + 请求 Cookie（`@supabase/ssr`） | RSC / Server Action 默认客户端；`createTrainingClient()` 返回 `.schema("training")` 客户端 |
| `lib/supabase/client.ts` | anon key | 浏览器客户端（仅 Realtime/Storage 等极少数场景） |
| `lib/supabase/admin.ts` | `SUPABASE_SERVICE_ROLE_KEY` | 仅服务端高权限场景，使用点须注释「为何需要 + 已做何种显式授权校验」 |

### 4.2 渲染与数据规则（AGENTS.md §3 的执行情况）

- 任何访问数据库的页面 `export const dynamic = "force-dynamic"`（各路由组 layout/page 已声明）。
- 客户端组件不访问数据库；写操作全部 Server Action（`features/*/actions.ts`）。
- `training` schema 查询统一 `.schema("training")`（`createTrainingClient()`）。
- 禁止嵌套 select：`database-types` 的 `Relationships` 为空，查询均为多次单表查询或 RPC/视图。
- 页面具备加载态（各路由组 `loading.tsx`）、错误态（`error.tsx`）、空态（`EmptyState`）。

### 4.3 错误映射

`lib/errors.ts` 的 `toUserMessage(error)` 将数据库错误映射为中文：

| SQLSTATE / 前缀 | 中文提示 |
|---|---|
| `42501` | 没有权限执行该操作 |
| `23505` | 数据已存在，请检查是否重复 |
| `23503` | 关联的数据不存在或已被移除 |
| `23514` | 数据不满足约束条件 |
| `22P02` | 数据格式不正确 |
| `P0001` | 直接展示 RPC `raise exception` 的中文业务提示 |
| `PGRST116` / `PGRST301` / `PGRST302` | 未找到记录 / 登录状态失效 |
| `42P01` | 数据表不存在，请确认数据库迁移已执行 |

---

## 5. 数据库三 schema 架构

| Schema | 内容 | PostgREST 暴露 | 数量（本快照） |
|---|---|---|---|
| `public` | 身份/租户底座：profiles、platform_roles、organizations、organization_members、classes、class_members、invites | ✅（`config.toml [api].schemas = ["public","training"]`；迁移 0011 同时设置 `authenticator` 的 `pgrst.db_schemas`） | 7 表 |
| `training` | 训练业务：题库 → 题单 → 任务 → 提交/审核 → 比赛 → 通知/审计/统计 | ✅ 需在 Supabase Dashboard 加入 Exposed Schemas（否则前端 404） | 24 表 + 4 视图 |
| `app_private` | 权限判定函数、内部触发器函数、限流/审计保留/额度占位；**不暴露** | ❌ `revoke all on schema app_private from public, anon` | 3 表 + 49 个函数（含触发器函数） |

暴露与授权的硬规则（迁移中显式执行，缺一不可）：

1. 表必须 `enable row level security`；
2. 必须有与策略匹配的 `grant`（0011 / 0104 / 0105 / 0106 / 0205 / 0206 / 0209 / 0301 / 0405 逐表登记；`UPDATE` 使用列级授权）；
3. 表所属 schema 必须在 Exposed Schemas 内。

> `scripts/verify-db.mjs` 对 1、2 与函数安全属性做结构断言；Exposed Schemas 属 Supabase 平台配置，需在部署时检查（见 `docs/DEPLOYMENT.md`）。

数据契约详见 `docs/DATABASE_SCHEMA.md`；策略与判定函数详见 `docs/RLS_SECURITY.md`。

---

## 6. 权限模型

### 6.1 三层角色

```mermaid
flowchart TB
  subgraph Platform["平台层 public.platform_roles"]
    PA[platform_admin]
    SU[support]
  end
  subgraph Org["机构层 public.organization_members.role"]
    OW[owner] --> AD[admin] --> CO[coach] --> AS[assistant] --> ST[student]
  end
  subgraph Class["班级层 public.class_members.role"]
    IN[instructor] --> CA[assistant] --> CS[student]
  end
  PA -->|受审计| Org
  SU -->|只读| Org
  OW -. 管理 .-> Class
```

### 6.2 判定链

```text
RLS policy（表级）
  → app_private.<判定函数>（SECURITY DEFINER，绕过自身 RLS，避免递归）
      → 读取 public.organization_members / class_members / training.assignments / ... 
```

- 角色**不写入 JWT**，每次请求实时查库（ADR-011）→ 可撤销、不可伪造。
- 策略内 `auth.uid()` 一律写 `(select auth.uid())`，避免逐行求值。
- 策略内不对同表做子查询；跨表 `EXISTS` 合法（如 `assignment_recipient_sources`、anon 市场策略）。
- 完整函数目录、逐表策略、安全测试见 `docs/RLS_SECURITY.md`。

---

## 7. 关键数据流

### 7.1 身份与注册

```mermaid
sequenceDiagram
  participant U as 浏览器
  participant N as Next.js Server Action
  participant A as Supabase Auth
  participant P as Postgres
  U->>N: 注册（email/password/display_name[/邀请码]）
  N->>A: signUp(options.data.display_name)
  A->>P: insert auth.users
  P->>P: 触发器 handle_new_user() → insert public.profiles（不写角色）
  A-->>N: session 或 需邮箱确认
  opt 已登录且填写邀请码
    N->>P: rpc public.redeem_invite(p_code)
    P-->>N: org_id（写成员关系 + used_count + 审计）
  end
```

### 7.2 读路径（以教练任务列表为例）

```mermaid
sequenceDiagram
  participant B as 浏览器
  participant R as RSC /coach/assignments
  participant S as Supabase(用户 JWT)
  participant D as Postgres RLS
  B->>R: GET /coach/assignments
  R->>R: requireUser() + getCoachWorkspace()
  R->>S: from("assignments").select(...).eq("org_id", orgId)
  S->>D: RLS: can_manage_assignment(id) / can_review_assignment(id)
  D-->>S: 授权行（跨机构返回 0 行）
  S-->>R: rows
  R-->>B: HTML（Suspense 骨架 → 内容）
```

### 7.3 写路径（学生登记提交）

```text
register-submission-form（客户端）
  → Server Action registerSubmissionAction（Zod 解析）
    → supabase.schema("training").rpc("register_submission", {...})
      → RPC：接收人校验 / 任务 published / 逾期规则 / URL 白名单 / 幂等去重
      → insert student_submissions(status='pending_review')
      → 触发器 recalculate_progress → 更新 student_task_progress + assignment_recipients.status
      → write_audit
```

### 7.4 Storage 访问

| Bucket | 公共 | 路径约定 | 策略 |
|---|---|---|---|
| `avatars` | 是 | `avatars/{user_id}/{file}` | 登录可读；本人可写/改/删 |
| `org-assets` | 是 | `org-assets/org/{org_id}/{file}` | 登录可读；机构 owner/admin/coach 可写 |
| `submission-evidence` | 否 | `submission-evidence/{assignment_id}/{student_id}/{file}` | 接收人本人可写/删；本人+审核教练/管理员可读 |
| `exports` | 否 | `exports/{user_id}/{yyyy-mm}/{file}` | 本人可读写删；平台 admin/support 可读 |

> Storage 策略以 `do $$ ... if exists (select 1 from pg_namespace where nspname='storage') $$` 包裹：仅在 Supabase 生效，PGlite 下跳过。

---

## 8. 部署拓扑

```mermaid
flowchart LR
  subgraph Dev["开发（本地）"]
    D1["next dev :3000"]
    D2["Supabase dev 项目<br/>yanpb-training-dev"]
    D3["可选：supabase start（需 Docker）"]
  end
  subgraph Preview["PR 预览（建议）"]
    P1["Vercel Preview"]
    P2["Supabase staging"]
  end
  subgraph Prod["生产"]
    R1["Vercel Production"]
    R2["Supabase Production<br/>每日备份 + PITR"]
  end
  D1 --> D2
  P1 --> P2
  R1 --> R2
  Mig["supabase db push<br/>（人工执行）"] --> D2
  Mig --> P2
  Mig --> R2
```

| 环境 | 应用 | 数据库 | 迁移来源 |
|---|---|---|---|
| 本地 | `npm run dev`（`next dev --port 3000`） | dev Supabase 或本地 `supabase start` | `supabase db reset` / `db push` |
| 预览 | Vercel Preview | staging 项目（建议独立） | 合并前对 staging `db push` |
| 生产 | Vercel Production | Production 项目 | 人工确认 + 备份后 `supabase db push` |

环境变量（`apps/training-hub/.env.example`）：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`NEXT_PUBLIC_APP_URL`、E2E 账号变量（可选）。完整部署步骤见 `docs/DEPLOYMENT.md`。

---

## 9. ADR 摘要（Phase 0 已定，代码验证结果）

| ID | 决策 | 代码/迁移验证 | 状态 |
|---|---|---|---|
| ADR-001 | 单一 Supabase 项目承载 Auth 与全部数据 | 三 schema 同一项目；`auth.users` 与 `profiles` 触发链 | ✅ 已实现 |
| ADR-002 | `profiles` 唯一用户扩展表，角色分三域 | 0003/0004/0005 | ✅ |
| ADR-003 | `public`+`training`+`app_private` 三 schema | 0001/0007/0011 | ✅ |
| ADR-004 | npm workspaces（非 pnpm/turbo） | 根 `package.json` `workspaces` | ✅ |
| ADR-005 | 复杂写操作用 PL/pgSQL 事务 RPC | 27 个 RPC（见 API_REFERENCE） | ✅ |
| ADR-006 | 题单版本发布后不可变 | `guard_published_version_immutable` + 子项触发器 | ✅ |
| ADR-007 | 接收人按学生去重 + 多来源表 | `unique(assignment_id, student_id)` + `assignment_recipient_sources` | ✅ |
| ADR-008 | 学生申报 ≠ 已验证 | `self_reported_result` / `status` 分离；提交表客户端只读 | ✅ |
| ADR-009 | 不做自建判题/爬虫，OJ Adapter 预留 | `packages/shared-types/src/oj.ts` 仅 URL 解析/构造；无抓取 | ✅（无 `fetchSubmission` 实现） |
| ADR-010 | 公开市场只暴露已审发布版本 | `training_set_publications.status='approved'` + `list_marketplace` | ✅ |
| ADR-011 | 角色实时查库，不写入 JWT | `app_private` 判定函数全部 `stable` 查表 | ✅ |
| ADR-012 | 预览环境独立 staging 项目 | 未建立（缺凭据） | ⏸ |

---

## 10. 与 Phase 0 文档/的设计差异（架构相关）

| 项 | 文档描述 | 实际 | 影响 |
|---|---|---|---|
| 迁移编号 | 0001–0014 | 多出 `0015_platform_roles_rpc.sql` | 迁移清单以 `docs/MIGRATION_GUIDE.md` 为准 |
| 用例层 | `apps/training-hub/services/*` | `features/<domain>/{actions,queries}.ts` | 目录地图以本文件为准 |
| `database-types` | `supabase gen types` 生成 | 手写契约 + 空 `Relationships` | 接入真实项目后需重新生成，见 `docs/DEPLOYMENT.md` |
| `app_private` | 0 表 | 3 张内部表（限流/审计保留/额度占位） | 不暴露，不影响 API 面 |
| Auth 回跳 | `config.toml` 配 `/auth/callback` | 应用无该路由，实际重置回跳 `/reset-password` | 部署时需在 Supabase Auth 配置正确 Redirect URL |
| `invites.revoked_at` | 允许撤销 | 迁移未授予 UPDATE（策略/GRANT 均无），应用端直接 UPDATE 会失败 | 已知缺陷，见 `docs/RLS_SECURITY.md` §7 |
| 任务归档 | 状态由 RPC 管理 | 应用端直接 UPDATE `assignments.status='archived'`，但未授予该列权限 | 已知缺陷，建议补 `archive_assignment` RPC |
| 平台角色 | 仅受控 SQL | **已修复**：0015 提供 `grant_platform_role`/`revoke_platform_role` RPC，`features/admin/actions.ts` 已切换（无 service_role 直写）；仅导出审计保留 service_role（受控保留） | 以迁移/代码为准 |

---

## 11. 质量门（根 `package.json`）

```powershell
npm run dev          # next dev --port 3000
npm run typecheck    # 所有 workspace tsc --noEmit
npm run lint         # eslint .
npm run test         # vitest run（tests/unit/**）
npm run test:db      # node scripts/verify-db.mjs（PGlite 重放 + RLS 断言）
npm run build        # next build（apps/training-hub）
```

当前执行结果见 `docs/TEST_REPORT.md`（如实记录，含失败项）。

---

*文档版本 2026-12-12 · 对应仓库快照。*
