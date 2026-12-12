# AGENTS.md — Yanpb Training Hub 实现契约

> 本文件是全仓库的实现约定。所有子代理在写代码前必须阅读；与本文冲突的写法视为不合规。
> 设计依据：`docs/architecture/target-architecture.md`、`docs/database/existing-schema.md`、`docs/security/permission-matrix.md`、`docs/development/roadmap.md`。

## 1. 项目与版本基线

- Monorepo（npm workspaces）：`apps/training-hub`（Next.js 16 App Router, React 19）、`packages/*`。
- 依赖固定在根 `package.json`（精确版本），不要在子包重复声明。
- TypeScript `strict: true`；**禁止 `any`**（ESLint 会报错）。未知数据用 `unknown` + Zod 解析。
- 样式：Tailwind CSS v4（`app/globals.css` 中 `@theme inline` 定义 token）+ `packages/ui` 原语；**不要引入新的 UI 框架**。
- 数据库：Supabase PostgreSQL，三 schema：`public`（身份/租户）、`training`（业务）、`app_private`（不暴露）。
- 所有业务表启用 RLS。前端隐藏按钮不算权限；权限由数据库 RLS/RPC 最终裁决。

## 2. 目录所有权（严格）

| 目录 / 文件 | 所有者 | 说明 |
|---|---|---|
| `package.json`、`tsconfig.base.json`、`apps/training-hub/{next.config.ts,tsconfig.json,postcss.config.mjs,app/layout.tsx,app/globals.css,lib/**,components/shell/**,middleware.ts,components/theme/**}` | lead | 基础设施，子代理**只读** |
| `packages/**` | lead | UI 原语、类型、校验、auth 工具，子代理**只读** |
| `supabase/**`、`scripts/verify-db.mjs` | db agent | 迁移、RLS、RPC、seed、pgTAP 断言 |
| `apps/training-hub/app/(marketing)/**`、`app/(auth)/**`、`app/marketplace/**`、`features/auth/**`、`features/marketplace/**`、`components/marketing/**` | public agent | 公共站、认证、市场 |
| `app/(org)/org/**`、`features/{orgs,classes,members,invites}/**` | org agent | 机构/班级/成员/邀请 |
| `app/(coach)/coach/{problems,training-sets}/**`、`features/{problems,training-sets}/**` | coach-a agent | 题库与题单编辑器 |
| `app/(coach)/coach/{assignments,submissions}/**`、`features/{assignments,submissions,notifications}/**` | coach-b agent | 任务、提交、审核、通知 |
| `app/(coach)/coach/{contests,analytics}/**`、`features/contests/**`、`components/charts/**` | contest agent | 模拟赛 + 教练分析 |
| `app/(student)/student/**`、`features/student/**` | student agent | 学生端 |
| `app/(admin)/admin/**`、`features/admin/**` | admin agent | 平台管理 |
| `tests/**`、`playwright.config.ts`、`vitest.config.ts` | tests agent | 单元/E2E 配置与用例 |
| `docs/**`（最终九件套） | docs agent | 文档 |

**不要**修改不属于你的文件。需要共享能力时：优先复用 `packages/*` 与 `lib/*`；确需新增共享能力，报告给 lead，不自行改共享文件。

## 3. 数据访问规则

```ts
// 服务端（RSC / Server Action / Route Handler）
import { createServerClient } from "@/lib/supabase/server"; // 已有，勿改
const supabase = await createServerClient();
const { data, error } = await supabase.from("training_sets").select("...").eq("org_id", orgId);
```

- **客户端组件禁止直接访问数据库**（除极少数：Realtime 订阅、Storage 上传）。所有读取在 RSC、所有写入在 Server Action。
- 需要跨租户/高权限的服务端操作才可用 `lib/supabase/admin.ts`（service_role），并必须在代码注释说明「为何需要、已做何种显式授权校验」。
- `training` schema 的表在 supabase-js 中用 `.schema("training")` 指定。
- **TypeScript 类型**：`@yanpb/database-types` 提供 `Database` 类型；所有查询结果标注为具体行类型（如 `Tables<"training_sets">`），不要 `any`。
- **禁止嵌套 select**：手写 database-types 的 `Relationships` 为空，`.select("orgs(...)")` 会在类型层报错。请改为多次查询（先查 A 拿 id，再 `.in("id", ids)` 查 B）或使用 RPC/视图。
- **页面渲染模式**：任何会访问数据库的页面必须 `export const dynamic = "force-dynamic";`，否则 `next build` 在无凭据环境下预渲染会失败。
- **禁止假数据**：不允许写死 mock 数组冒充数据库数据。无数据时渲染空态（EmptyState）或错误态；开发期允许 "示例表单默认值"，但不得伪装成已存数据。
- 写操作尽量走数据库 RPC（`supabase.rpc("create_assignment", {...})`），复杂流程由迁移里的 PL/pgSQL 保证事务性与权限。

## 4. Server Action 约定

统一返回类型（`lib/action-result.ts`）：

```ts
export type ActionState =
  | { status: "idle" }
  | { status: "success"; message?: string; data?: unknown }
  | { status: "error"; message: string; fieldErrors?: Record<string, string[]> };
```

- 表单用 `useActionState(action, { status: "idle" })`；服务端用 Zod 解析 `FormData`。
- 成功后可 `revalidatePath()` 并 `redirect()`；错误必须返回用户可读中文消息。
- 不要在 action 中 `throw` 原始数据库错误；统一经 `lib/errors.ts` 的 `toUserMessage(error)` 映射（RLS 拒绝 → "没有权限执行该操作"）。

## 5. 鉴权辅助（只读复用）

`lib/auth/session.ts`：

- `getSession()` → `{ user, profile } | null`
- `requireUser()` → `user`（未登录 redirect `/login?next=`）
- `getActiveOrgContext(orgSlug)` → `{ org, membership, role }`（非成员 → `notFound()`）
- `requireOrgRole(org, roles)` → 校验并 redirect/抛 403
- `getMyMemberships()` → 当前用户所有机构与角色

`@yanpb/auth-helpers` 提供纯函数：`hasRole(role, allowed)`、`isOrgManager(role)`、`canManageClass(orgRole, classRole)`、`canReview(...)` 等；**前端展示级判断用它，服务端仍以 RLS 为准**。

## 6. 路由与页面规范

- 每个受保护页面：先 `requireUser()`，再按需 `getActiveOrgContext(orgSlug)`；页头使用 `PageHeader`，列表使用 `DataTable` 风格（`packages/ui`）。
- 路由组布局：`app/(coach)/coach/layout.tsx` 等由对应 agent 创建，内部包 `<AppShell>`（`components/shell/app-shell.tsx`，已有）。

```tsx
// app/(coach)/coach/layout.tsx 示例（服务端组件）
import { AppShell } from "@/components/shell/app-shell";
import { requireUser, getMyMemberships } from "@/lib/auth/session";
import { SidebarNav, type NavSection } from "@/components/shell/nav-types"; // NavSection 类型从 nav-types 导入

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireUser();
  const memberships = await getMyMemberships();
  const nav: NavSection[] = [{ title: "教练工作台", items: [{ href: "/coach/dashboard", label: "概览", icon: "dashboard" }] }];
  return (
    <AppShell
      nav={nav}
      user={{ name: profile?.display_name ?? user.email ?? "用户", email: user.email, avatarUrl: profile?.avatar_url ?? null }}
      memberships={memberships}
      profileHref="/student/profile"
      footerNote={memberships.length ? undefined : "你还没有加入机构，部分功能不可用。"}
    >
      {children}
    </AppShell>
  );
}
```
（`NavSection`/`NavItem` 从 `@/components/shell/nav-types` 导入；图标名见 `NAV_ICONS`。）
- 页面必须有：标题、面包屑/返回、加载态（`Suspense` + Skeleton）、空态、错误态。
- 所有用户可见文案：**中文**；代码标识符：英文。
- 链接使用 `next/link`；不要用 `<a>` 做内部跳转。
- 服务端分页：`searchParams` 的 `page`/`q`/`status` 等，列表查询用 `.range()` + `.count`。
- 日期显示统一 `Asia/Shanghai`，使用 `lib/format.ts` 的 `formatDateTime` / `formatDate` / `formatRelative`。

## 7. UI 原语（`@yanpb/ui`）

已有（直接 import，不要重写）：`Button`、`Input`、`Textarea`、`Label`、`Card`/`CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`、`Badge`、`Table` 系列、`Dialog` 系列、`DropdownMenu` 系列、`Select` 系列、`Tabs` 系列、`Checkbox`、`Switch`、`Avatar`、`Separator`、`Tooltip`、`Skeleton`、`EmptyState`、`PageHeader`、`StatCard`、`Alert`、`Progress`、`Pagination`、`Toaster`、`Spinner`、`BarChart`。

- 颜色只用语义 token：`bg-background`、`text-muted-foreground`、`border-border`、`bg-primary`、`text-success` 等；**不要**写死 `#xxxxxx` 或 `bg-blue-500`（图表内联色除外）。
- 深色/亮色必须同时成立；不要写只适配单主题的样式。

## 8. 数据库契约（必读）

- 表结构以 `docs/database/existing-schema.md` 为准；迁移以 `docs/database/migration-plan.md` 编号为准。
- RPC 名称与参数以迁移文件实际定义为准（db agent 产出后，以 `supabase/migrations/*.sql` 为唯一真相）。若前端需要的 RPC 尚不存在，先按文档中的签名调用，并在 PR 说明中标注，不要私自改迁移。
- 所有 `training` 表带 `org_id`；查询必须带 `.eq("org_id", org.id)`，即使 RLS 已过滤（双保险 + 索引命中）。
- 学生端：只能读自己的 `assignment_recipients`/`student_submissions`；不得显示他人提交。
- 教练端：只能操作授权班级；页面在进入时校验角色，操作仍由 RLS 兜底。

## 9. 质量门（提交前必须通过）

```powershell
npm run typecheck     # tsc --noEmit（所有 workspace）
npm run lint          # eslint（禁止 any / 未使用变量）
npm run test          # vitest 单元测试
npm run test:db       # PGlite 重放迁移 + RLS 断言（db agent 提供）
npm run build         # next build（Turbopack）
```

构建说明：`next build` 通过 `typescript.ignoreBuildErrors` 关闭内联 tsc（类型检查由 `npm run typecheck` 作为独立质量门）；`next.config.ts` 用 `turbopack.resolveAlias` 以仓库相对路径解析 `@yanpb/*`（npm workspace 在 Windows 上是 junction，Turbopack 不跟随跨 root 链接）。在受限沙箱中构建会因 Next worker 子进程 `spawn EPERM` 失败，需在普通终端/CI 或放开子进程权限后执行。

- 不允许为通过类型检查而 `as any` / `@ts-ignore`（必要时 `@ts-expect-error` 并注释原因，且需 lead 批准）。
- 每个页面至少一个空态与一个错误提示路径。
- 新增 env 变量必须同步更新 `apps/training-hub/.env.example`（该文件归 lead，需报告）。

## 10. 交付与报告

子代理完成后向 lead 报告（消息或最终答复）：

1. 新增/修改文件清单；
2. 使用的 RPC / 表 / 类型；
3. 未完成项与阻塞（尤其"迁移中缺失的 RPC/列"）；
4. 自查结果（typecheck/lint 是否通过，报错原文）。
