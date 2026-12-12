# 目标技术架构（Target Architecture）

> 项目：Yanpb Training Hub　|　文档版本：v1.0　|　阶段：PHASE 0 设计规格
> 配套：`current-state-audit.md`（存量审计）、`../database/existing-schema.md`（表规格）、`../security/permission-matrix.md`（权限）、`../development/roadmap.md`（计划）
> 状态：**设计规格（Design Spec）**，尚未生成代码，未经真实数据库验证。

---

## 1. 架构总览

模块化单体（Modular Monolith）：一个 Next.js 应用承载全部角色界面与 BFF，Supabase 提供身份、Postgres、Storage；不做微服务拆分，但通过 `packages/*` 与 schema 边界保持模块可拆分性。

```mermaid
flowchart LR
  subgraph Client["浏览器 / 平板 / 手机"]
    A1[公共站 & 题单市场]
    A2[教练端 /coach]
    A3[学生端 /student]
    A4[机构管理 /org]
    A5[平台管理 /admin]
  end

  subgraph Vercel["Vercel — Next.js App Router"]
    B1[Server Components<br/>页面数据装配]
    B2[Route Handlers<br/>/api/* 受限出口]
    B3[Server Actions<br/>表单写操作]
    B4[Middleware<br/>会话刷新 + 路由守卫]
  end

  subgraph Supa["Supabase 项目（唯一）"]
    C1[Auth<br/>auth.users]
    C2[PostgREST<br/>暴露 public / training]
    C3[PostgreSQL<br/>public · training · app_private]
    C4[Storage<br/>avatars / evidence / exports]
    C5[RLS 策略 + SECURITY DEFINER 函数]
  end

  A1 --> B1
  A2 --> B1
  A3 --> B1
  A4 --> B1
  A5 --> B1
  B1 --> C2
  B2 --> C3
  B3 --> C3
  B4 --> C1
  C2 --> C5
  C3 --> C5
  B3 --> C4
  B1 -.->|只读| C4
```

### 1.1 关键架构原则

| # | 原则 | 落地方式 |
|---|---|---|
| P1 | 数据库是权限的唯一真相 | 所有读写最终由 RLS/RPC 校验；前端隐藏按钮不算权限 |
| P2 | 服务端才持有高权限 | `service_role` 只出现在 Route Handler / Server Action / Edge Function / 迁移脚本 |
| P3 | 快照与版本不可变 | 题单版本发布后只读；任务题目/接收人以快照落库，不回查源题单 |
| P4 | 追加优先 | 提交、审核、成绩事件、审计日志只追加，不原地改 |
| P5 | 复杂写操作事务化 | 多表写入（发布任务、批量审核、复制题单）用 PL/pgSQL RPC 单事务完成，保证幂等 |
| P6 | 业务与 UI 分离 | 组件不写 SQL；`services/*` 层封装查询与校验（Zod） |
| P7 | 类型来自数据库 | `supabase gen types typescript` 生成 `packages/database-types`，禁止手写漂移 |

---

## 2. 技术栈基线

| 层 | 选型 | 说明 |
|---|---|---|
| 运行时 | Node.js 24（本机实测 v24.15.0） | Vercel 亦支持；锁定版本见 `.nvmrc` |
| 框架 | Next.js App Router（首次 scaffold 时锁定当前 stable minor） | RSC + Server Actions；不使用 Pages Router |
| 语言 | TypeScript `strict: true` | 禁止 `any`；边界用 Zod 解析 |
| UI | Tailwind CSS + shadcn/ui（Radix 原语） | 深蓝/深灰 + 青/绿强调色，亮/暗双主题 |
| 表格 | TanStack Table（shadcn DataTable 模式） | 筛选/排序/分页服务端优先 |
| 表单 | React Hook Form + Zod resolver | 与服务端同一份 Zod schema |
| 数据库 | PostgreSQL 15+（Supabase 托管） | 三 schema；UUID v4；`timestamptz` |
| 客户端 SDK | `@supabase/supabase-js` + `@supabase/ssr` | Cookie 会话；服务端与客户端分别建 client |
| 测试 | Vitest（单元）+ pgTAP（数据库/RLS）+ Playwright（E2E） | 见 roadmap §9 |
| 部署 | Vercel（app）+ Supabase（数据）+ GitHub（代码） | 预览环境用独立 dev Supabase 项目或独立 schema 分支 |
| 监控 | Sentry（错误）+ Vercel Analytics（性能）+ 自有 `audit_logs` | Phase 5 接入 |

> 版本策略：scaffold 时对 `next`、`react`、`tailwindcss`、`@supabase/*` 锁定 `package.json` 精确版本并记录于 `docs/development/roadmap.md` 的"版本基线"小节，避免漂移。

---

## 3. 仓库结构（monorepo）

根目录：`C:\Users\Hetao\Desktop\题单`（工作区已确认为空目录）。采用 **npm workspaces**（本机无 pnpm，减少前置依赖）。

```text
yanpb-platform/
├─ package.json                 # npm workspaces 根，统一脚本与版本
├─ tsconfig.base.json           # strict 基线，各包 extends
├─ .nvmrc / .editorconfig / .gitignore
├─ apps/
│  ├─ training-hub/             # Next.js 应用（本阶段唯一应用）
│  │  ├─ app/                   # App Router 路由
│  │  │  ├─ (public)/           # /  /login  /register  /marketplace ...
│  │  │  ├─ (org)/org/[orgSlug]/...
│  │  │  ├─ (coach)/coach/...
│  │  │  ├─ (student)/student/...
│  │  │  ├─ (admin)/admin/...
│  │  │  └─ api/                # 少量 Route Handler（webhook/导出/OJ 回调预留）
│  │  ├─ components/            # 业务组件（ui 原语来自 packages/ui）
│  │  ├─ features/              # 按域切分：orgs/classes/problems/training-sets/
│  │  │                         # assignments/submissions/contests/analytics/marketplace
│  │  ├─ lib/                   # supabase clients、auth guard、permissions 读取
│  │  ├─ services/              # 业务用例层（事务 RPC 调用 + 校验 + 错误映射）
│  │  └─ middleware.ts
│  └─ academy/                  # 预留占位：未来 Academy 迁移到此，Phase 0 不创建代码
├─ packages/
│  ├─ database-types/           # supabase gen types 产物（只读生成）
│  ├─ shared-types/             # 跨端领域类型（非 DB 直出）
│  ├─ shared-validation/        # Zod schema（表单 + 服务端共用）
│  ├─ auth-helpers/             # 会话、角色读取、路由守卫工具
│  └─ ui/                       # shadcn 组件与设计令牌
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/               # 版本化 SQL（0001_…）
│  ├─ functions/                # Edge Functions（仅确有必要时）
│  ├─ tests/                    # pgTAP（*.sql）
│  └─ seed.sql                  # 仅本地/dev 种子，绝不进生产
└─ docs/                        # 本目录
```

### 3.1 包职责边界

| 包 | 允许依赖 | 禁止 |
|---|---|---|
| `apps/training-hub` | packages/*、supabase-js | 直接拼接外部 OJ 抓取请求 |
| `packages/database-types` | 无（纯生成文件） | 手改 |
| `packages/shared-validation` | zod | 依赖 React/Next |
| `packages/auth-helpers` | supabase-js、database-types | 业务规则（应留在服务端策略） |
| `packages/ui` | react、tailwind、radix | 访问数据库、读取权限 |

---

## 4. 应用内分层

```text
app/(route)/page.tsx        ← RSC：读会话 → 调 service → 渲染；不写业务不写 SQL
      ↓
services/<domain>.ts        ← 用例层：权限预检（快速失败）→ Zod 校验 → RPC/查询 → 错误映射
      ↓
lib/supabase/{server|client|admin}.ts  ← 连接层：3 种 client，职责严格区分
      ↓
Supabase (PostgREST / RPC / Storage)    ← 最终权限裁决：RLS + SECURITY DEFINER
```

规则：

- **Server Component** 默认直连 Supabase（用户 JWT，受 RLS 约束）；需要跨租户汇总/高权限时才用 `admin` client（service_role），且必须先在服务端做显式授权判断并写审计。
- **写操作**一律 Server Action 或 Route Handler + Zod + RPC；禁止浏览器直接 `insert/update` 业务表（仅允许极少数"自助且受 RLS 约束"的表，如个人资料字段）。
- **错误映射**：数据库错误码 → 领域错误（`PGRST301` 未授权、`42501` RLS 拒绝、`23505` 唯一冲突、自定义 `RAISE EXCEPTION` 的 SQLSTATE）→ 用户可读提示 + 服务端结构化日志。

---

## 5. 数据库 Schema 与暴露策略

| Schema | 内容 | PostgREST 暴露 | 说明 |
|---|---|---|---|
| `public` | profiles、platform_roles、organizations、organization_members、classes、class_members、invites | ✅ 暴露 | 共享身份与租户底座；未来 Academy 复用 |
| `training` | 24 张训练业务表（见 `existing-schema.md`） | ✅ 暴露（需在 Dashboard 加入 Exposed Schemas） | 必须配 GRANT + RLS，二者缺一不可 |
| `app_private` | 权限判定函数、内部 RPC、视图 | ❌ 不暴露 | 仅通过 `public`/`training` 的 RPC 包裹对外 |

### 5.1 暴露与授权清单（迁移中必须显式执行）

```sql
-- 1) 暴露 schema（Supabase Dashboard 或 SQL）
alter role authenticator set search_path = ...
-- Dashboard: API Settings → Exposed schemas: public, training

-- 2) schema 使用权
grant usage on schema public, training to anon, authenticated, service_role;

-- 3) 表级默认权限：先收紧，再按策略放开
revoke all on all tables in schema public, training from anon, authenticated;
grant select on public.profiles to authenticated;   -- 示例，逐表登记于权限矩阵
-- 4) 禁止 app_private 泄露
revoke all on schema app_private from anon, authenticated;
```

> 硬性规则：**每张业务表必须同时满足**（a）`enable row level security`；（b）显式 `grant` 与策略匹配；（c）表归属 schema 在暴露清单内。三者缺一都会被安全测试判为失败。

---

## 6. 多租户模型

- **租户边界 = `organizations.id`**。所有训练业务数据携带 `org_id`（冗余但必要，便于索引与策略判断）；跨机构数据默认不可见。
- **成员关系** `organization_members(user_id, org_id, role)`，唯一约束 `(org_id, user_id)`，`role in (owner, admin, coach, assistant, student)`。
- **班级**属于机构：`classes(org_id, ...)`；`class_members(class_id, user_id, role in (instructor, assistant, student))`。
- **一个用户可属于多个机构**：所有查询先解析"当前机构上下文"（路由 `/org/[orgSlug]/...` 或 `/coach/*` 的 active org），再以 `org_id` 过滤。
- **平台级数据**：`oj_platforms`、`tags`、以及"公开且已审核"的 `training_sets` 版本——允许匿名/跨机构只读，但**绝不包含机构内部字段、学生信息、班级名单**。
- **公开市场边界**：只暴露 `training_set_publications` 指向的 `published` 版本 + 作者展示名 + 许可声明；`organization` 仅显示已授权的展示名，不暴露成员/学生/内部题单。
- **机构切换**：`organization_members` 驱动的机构下拉框；切机构不改变 JWT，仅改变所选 `org_id` 上下文，服务端每次请求重新校验成员关系。

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  profiles ||--o{ platform_roles : "平台岗位"
  organizations ||--o{ organization_members : ""
  profiles ||--o{ organization_members : ""
  organizations ||--o{ classes : ""
  classes ||--o{ class_members : ""
  profiles ||--o{ class_members : ""
  organizations ||--o{ invites : ""
  organizations ||--o{ training_sets : "org_id"
  classes ||--o{ assignments : "目标来源"
  assignments ||--o{ assignment_recipients : "去重后学生"
  assignment_recipients ||--o{ student_submissions : ""
  student_submissions ||--o{ coach_reviews : "追加审核"
```

---

## 7. 身份与角色实现

### 7.1 数据流向

```mermaid
sequenceDiagram
  participant U as 浏览器
  participant N as Next.js(BFF)
  participant A as Supabase Auth
  participant P as Postgres(RLS)
  U->>N: 请求 /coach/assignments/[id]
  N->>A: 读取 cookie 会话（@supabase/ssr）
  A-->>N: JWT(sub=user_id)
  N->>P: 以用户身份查询（anon key + JWT）
  P->>P: RLS: can_manage_assignment(id)?
  P-->>N: 行数据 或 空集
  N-->>U: 渲染 / 无权限页
```

### 7.2 角色存储与判定

| 角色域 | 存储位置 | 判定函数（`app_private`） |
|---|---|---|
| 平台 | `public.platform_roles(user_id, role)` | `is_platform_admin()`、`is_support()` |
| 机构 | `public.organization_members.role` | `is_org_member(org_id)`、`has_org_role(org_id, roles)` |
| 班级 | `public.class_members.role` | `can_manage_class(class_id)`、`can_review_class(class_id)` |
| 任务 | `training.assignment_recipients` / `assignment_targets` | `is_assignment_recipient(assignment_id)`、`can_manage_assignment(assignment_id)` |
| 题单 | 作者 + 机构 + 发布状态 | `can_read_training_set(training_set_id)` |

**JWT 不承载业务角色**（不使用 `app_metadata.role` 之类可被服务端配置错放大的东西）；所有角色判定实时查库，牺牲极小的性能换取正确性与可撤销性。性能由函数 `STABLE` + 索引 + 单次请求内 Postgres 计划缓存承担，Phase 5 再评估是否引入 claims 缓存。

### 7.3 注册与授权路径

1. `auth.users` 新增 → 触发器 `handle_new_user()` 写入 `profiles`（仅 `id`、`display_name`、`created_at`；**不写任何角色**）。
2. 普通用户默认**零权限**，看不到任何机构数据。
3. 获得权限只有两条合法路径：
   - 创建机构 RPC（创建者成为 `owner`，事务内写 `organizations` + `organization_members` + `audit_logs`）；
   - 邀请码兑换 RPC（校验哈希、过期、使用次数、目标机构/班级 → 写入成员关系）。
4. 平台管理员只能通过 `seed.sql` / 受控 SQL 提升，**不提供任何注册或自助接口**。

---

## 8. 核心业务流程（时序）

### 8.1 题单 → 版本 → 任务 → 学生 → 审核

```mermaid
sequenceDiagram
  participant C as 教练
  participant S as Training Hub
  participant D as Postgres
  participant St as 学生
  participant OJ as 外部 OJ
  C->>S: 新建题单（草稿）
  S->>D: training_sets + training_set_items(草稿可改)
  C->>S: 发布版本
  S->>D: RPC publish_training_set_version()<br/>生成不可变版本 + checksum + sections/items 快照
  C->>S: 创建任务，选择 A/B/C 班
  S->>D: RPC create_assignment()<br/>targets + recipients(去重) + items 快照
  D-->>St: 学生任务中心可见（RLS: is_assignment_recipient）
  St->>OJ: 跳转做题（URL 白名单）
  St->>S: 登记提交（链接/编号/自报结果）
  S->>D: student_submissions（verdict=pending_review）
  C->>S: 审核（确认/驳回/仅记录）
  S->>D: coach_reviews（只追加）+ 重算 student_task_progress
  C->>S: 查看 A/B/C 班完成率
  S->>D: 聚合查询（org/class 维度）
```

要点：

- 同一学生命中多个目标班级 → `assignment_recipients` 仅 1 行（`unique(assignment_id, student_id)`），`assignment_recipient_sources` 记录 N 条来源（班级/指定学生），满足"去重 + 多来源可追溯"。
- 任务题目以 `assignment_items` 快照存储；题单后续改版不影响已发布任务。
- 学生"自报 AC"只是 `pending_review` 的**申报**；`verified` 只能由教练审核写入，学生端无字段写权限。

### 8.2 公开题单市场复制

```mermaid
sequenceDiagram
  participant V as 访客/其他机构教练
  participant S as Training Hub
  participant D as Postgres
  V->>S: 浏览 /marketplace（只读已审核发布版本）
  V->>S: 复制到本机构
  S->>D: RPC copy_public_training_set()<br/>新 training_set(org_id=本机构) + version 草稿
  D-->>D: training_set_copies 记录 source_set_id / source_version_id / license
  S-->>V: 独立副本（可编辑，不回链修改源）
```

---

## 9. OJ 适配层（预留官方 API 同步）

第一阶段不做自建判题（Prompt 硬性约束），只做**识别 + 跳转 + 登记 + 审核**。

```ts
// packages/shared-types/src/oj.ts（接口设计，尚未实现）
export interface OjAdapter {
  readonly platform: string;                 // 'luogu' | 'codeforces' | 'atcoder' | ...
  readonly allowedHosts: readonly string[];  // SSRF 白名单来源
  parseUrl(url: string): ParsedOjProblem | null;
  buildProblemUrl(externalId: string): string | null;
  buildSubmissionUrl?(externalId: string, submissionId: string): string | null;
  /** 预留：官方 API 同步（第一阶段返回 'unsupported'） */
  fetchSubmission?(input: SubmissionQuery): Promise<OjSubmissionResult | 'unsupported'>;
}
```

规则：

- URL 解析只在**允许域名白名单**内进行（`oj_platforms.allowed_hosts`），任何自动抓取必须经服务端并校验目标域名，防 SSRF。
- 不依赖网页爬虫作为题目唯一来源：题库以人工录入 / CSV / URL 批量导入 + 去重校验为准。
- `problems(platform_id, external_id)` 唯一；`problems.url` 只允许白名单域名，入库前服务端校验。

---

## 10. 文件存储（Supabase Storage）

| Bucket | 用途 | 访问策略 | 大小/类型限制 |
|---|---|---|---|
| `avatars` | 用户头像 | 公开读；本人可写 | ≤2MB，png/jpg/webp |
| `submission-evidence` | 提交截图/凭证 | **私有**；仅提交者与授权教练可读 | ≤5MB，png/jpg/pdf |
| `exports` | 训练报告导出 | 私有；仅生成者与机构管理员 | ≤50MB，过期清理 |
| `org-assets` | 机构 Logo/封面 | 机构成员可读 | ≤2MB |

Storage 策略与 RLS 同源：路径约定 `/{bucket}/{org_id}/{...}`，策略用 `app_private` 函数判断机构/班级归属；**不使用永久 public URL 存提交凭证**，一律签名 URL（短时有效）。

---

## 11. 安全架构（信任边界）

| 边界 | 受信方 | 不受信方 | 控制 |
|---|---|---|---|
| 浏览器 ⇄ Next.js | 服务端 | 浏览器 | HttpOnly cookie 会话、CSRF 由 Server Actions 同源策略 + Origin 校验 |
| Next.js ⇄ Supabase | RLS/RPC | 应用代码可能出错 | 权限最终由数据库裁决；`service_role` 使用点白名单化并写审计 |
| 外部 OJ | 无 | 外部站点 | 只跳转+登记；禁止服务端任意 URL 抓取（白名单） |
| 平台管理员 | 受审计的超级权限 | — | 所有敏感操作写 `audit_logs`，只读视图受控 |

硬性安全规则（Phase 1 起执行）：

1. `service_role` 只存在于服务端环境变量；`NEXT_PUBLIC_` 前缀变量绝不包含高权限 key。
2. 所有业务表 `ENABLE ROW LEVEL SECURITY`；策略默认拒绝。
3. SECURITY DEFINER 函数：`set search_path = ''`、全限定表名、`revoke execute from public/anon`、只授给需要的角色。
4. 审核/成绩/审计只追加：`UPDATE/DELETE` 策略直接 `false`，配合触发器二次拦截。
5. 不提供"客户端自定义角色"入口；角色写入只经 RPC。
6. 生产日志脱敏：邮箱/手机号离开日志上下文，错误上报过滤 SQL 参数。

---

## 12. 部署架构

```mermaid
flowchart LR
  subgraph dev["开发"]
    D1[本地 Next.js dev]
    D2[Supabase dev 项目<br/>yanpb-training-dev]
  end
  subgraph preview["PR 预览"]
    P1[Vercel Preview]
    P2[Supabase staging 项目<br/>或 dev 分支库]
  end
  subgraph prod["生产"]
    R1[Vercel Production]
    R2[Supabase Production<br/>加 PITR 备份]
  end
  D1 --> D2
  P1 --> P2
  R1 --> R2
  DEV[main 分支] --> R1
```

| 环境 | 应用 | 数据库 | 迁移执行 |
|---|---|---|---|
| 本地 | `next dev` | dev Supabase（或本地 `supabase start`，需 Docker） | `supabase db reset` / `db push` |
| 预览 | Vercel Preview | staging 项目（推荐独立，避免污染 dev 数据） | CI 在 PR 合并前对 staging `db push` |
| 生产 | Vercel Production | Production 项目 | 人工确认 + 备份后 `supabase db push`（不经 CI 自动执行） |

环境变量清单（完整版见 Phase 1 落地时的 `.env.example`）：

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=        # 仅服务端，绝不出现在 NEXT_PUBLIC_*
SUPABASE_DB_URL=                  # 迁移用，仅 CI/本机
SENTRY_DSN=                       # Phase 5
NEXT_PUBLIC_APP_URL=
```

---

## 13. 可观测性与运维

- **审计**：`training.audit_logs` 记录操作者、机构、动作、对象、前后摘要、IP 摘要、UA 摘要；只追加；平台管理员可读。
- **错误**：Sentry（服务端/浏览器），带 `request_id` 关联；不采集学生提交内容正文。
- **性能**：Vercel Analytics + Postgres `pg_stat_statements`（Supabase 提供）；慢查询阈值 200ms，Phase 5 做索引优化。
- **备份**：Supabase 每日自动备份 + PITR（Pro 计划）；每阶段末做一次恢复演练并记录于 `docs/development/`。
- **速率限制**：登录/注册/邀请码兑换/提交登记/OJ URL 解析等敏感接口，Phase 5 引入（应用层令牌桶 + 数据库计数表双保险）。

---

## 14. 架构决策记录（ADR）

| ID | 决策 | 备选 | 理由 | 状态 |
|---|---|---|---|---|
| ADR-001 | 单一 Supabase 项目承载 Auth 与全部数据 | 每产品独立项目 | Prompt 硬性要求统一身份；跨项目邮箱合并被禁止 | 已定（契约） |
| ADR-002 | `profiles` 为唯一业务用户表，角色分三域存放 | 单表多角色列 / JWT claims | 满足多机构多角色；避免 claims 过期与提权风险 | 已定 |
| ADR-003 | `public` + `training` + `app_private` 三 schema | 全部塞 public | 暴露面最小化；函数不暴露给浏览器 | 已定 |
| ADR-004 | npm workspaces 而非 pnpm/turbo | pnpm + turbo | 本机无 pnpm；单应用阶段收益低，保留后续迁移 | 已定 |
| ADR-005 | 复杂写操作用 PL/pgSQL RPC 单事务 | 应用层多步写 | 原子性/幂等/防越权都在数据库完成 | 已定 |
| ADR-006 | 题单版本发布后不可变，改版=新版本 | 就地覆盖 | 教学可追溯；任务快照才可复现 | 已定 |
| ADR-007 | 任务接收人按学生去重 + 多来源表 | 每班级一条接收记录 | Prompt 明确要求"同一学生只一条" | 已定 |
| ADR-008 | 学生申报 ≠ 已验证 | 自动信任 OJ 链接 | Prompt 禁止伪造 AC；正式成绩需教练确认 | 已定 |
| ADR-009 | 不做自建判题/爬虫，OJ Adapter 预留 API | 首版接官方 API | 降低风险与合规成本；接口留扩展 | 已定 |
| ADR-010 | 公开市场仅暴露已审核发布版本 | 直接公开所有 published | 防机构内部数据/未审内容泄露 | 已定 |
| ADR-011 | 角色实时查库判定，不进 JWT | 写入 app_metadata | 可撤销、不可伪造；性能可接受 | 已定 |
| ADR-012 | 预览环境建议独立 staging 项目 | 共用 dev | 防迁移草案污染开发数据 | 建议，待确认 |

---

## 15. 与 Academy 的兼容契约（本审计最重要的产出）

虽然当前无 Academy 代码，仍按 Prompt 要求冻结"未来接入"契约，避免二次返工：

| 契约 | 内容 | 验证方式 |
|---|---|---|
| A-01 | 两产品共用**同一** Supabase 项目与同一 `auth.users` | 环境变量与项目 ref 一致性检查 |
| A-02 | `public.profiles` 是唯一用户扩展表；Academy 若已有也必须收敛到同一表（存在冲突时以字段并集 + 迁移脚本处理，禁止重建表） | 迁移评审 |
| A-03 | Training Hub 不创建、不修改 Academy 领域表（`courses`/`chapters`/`lessons`/`lesson_progress` 等）；仅只读引用其课程 ID 用于"训练任务关联教材"（Phase 3 可选功能） | migration 文件审查 |
| A-04 | 班级/机构主键与成员关系由 `public` 底座统一提供；Academy 接入时不得创建第二套 `organizations`/`classes` | ER 图比对 |
| A-05 | 若 Academy 现存表与基线设计冲突，先出"字段映射 + 数据迁移"方案并经确认，不直接 DROP/重建 | Gate 评审 |
| A-06 | 不做按邮箱的跨项目用户合并；历史数据若需迁移，走"用户主动绑定"流程 | 安全测试用例 |

> 当 Academy 真实接入时，需新增 `migrations/0009xx_academy_compat.sql` 并重跑本契约表。此契约不阻碍当前从零建设，只约束未来扩展方向。
