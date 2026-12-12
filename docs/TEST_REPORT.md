# TEST_REPORT — 测试与验证报告（如实记录）

> 文档版本 2026-12-12 · 对应仓库快照。
> 原则：**只记录实际执行到的结果**；失败/无法执行如实标注原因，不编造通过。执行时间：2026-12-12 16:21–16:40（Asia/Shanghai）；**最终构建由 lead 在放开子进程权限的终端复跑通过（同日追加记录）**。
> 环境：Windows 10（10.0.19045）、Node.js **v24.15.0**、npm **11.12.1**、仓库 `C:\Users\Hetao\Desktop\题单`、`node_modules` 已安装。

---

## 1. 执行摘要

| # | 命令 | 结果 | 退出码 | 备注 |
|---|---|---|---|---|
| 1 | `node scripts/verify-db.mjs`（= `npm run test:db`） | ✅ **PASS** | 0 | **49 个迁移**全部重放成功；结构断言 **14/14**；7 个测试文件 **57 条断言**全通过（最终数字见 §1.1） |
| 2 | `npm run test`（Vitest） | ✅ **PASS** | 0 | 6 个测试文件、**113** 个单元测试全部通过 |
| 3 | `npm run typecheck`（tsc --noEmit，所有 workspace） | ✅ **PASS** | 0 | 7 个 workspace 全部通过 |
| 4 | `npm run lint`（ESLint） | ✅ **PASS** | 0 | 无报错输出 |
| 5 | `npm run build`（next build，Turbopack） | ✅ **PASS**（最终，lead 复跑） | 0 | 在**放开子进程权限的终端**执行成功：50 条路由全部生成，产物在 `.next/` |
| 5-沙箱 | 同一命令在本会话沙箱内 | ❌ 失败（环境限制） | 1 | 编译成功后在 page data 收集阶段 `spawn EPERM`；`--webpack` 同样失败。**属沙箱禁止 fork 子进程的环境限制，非代码错误** |
| 5b | `npx next build --experimental-build-mode compile`（沙箱内） | ✅ **PASS** | 0 | 编译成功并列出全部 50 条路由（全部 `ƒ Dynamic`） |
| 6 | `npx playwright test --list` | ✅ 列出 5 个 E2E 用例 | 0 | **E2E 未实际运行**（需 Chromium + dev server） |

**最终质量门结论（全部通过）**：`node scripts/verify-db.mjs` PASS（49 迁移 / 57 断言 / 14 结构断言）、`npm run test` PASS（113 tests）、`npm run typecheck` PASS、`npm run lint` PASS、`npm run build` PASS（lead 在完整权限终端复跑，exit 0，50 条路由 + `.next/` 产物）。db-agent 追加 0016/0111/0210 后已于 16:34 复跑 verify-db（PASS）、unit tests（113 passed）、typecheck（exit 0）。

### 1.1 迁移数与断言数（最终确认）

- 迁移总数：**49**（`0001–0014`、`0015_platform_roles_rpc`、`0016_invite_revoke`、`0100–0110`、`0111_section_item_insert_guard`、`0200–0209`、`0210_archive_assignment`、`0300–0303`、`0400–0405`）。
- 安全断言：**57 条**（7 个测试文件全 PASS）；结构/安全断言 **14 项**全 PASS。
- 新增 RPC：`training.archive_assignment(p_assignment_id uuid) → void`（见 `API_REFERENCE.md` §2.12；迁移 `0210_archive_assignment`）。
- 本报告 §2.1 已按 49 迁移 / 57 断言 / 14 结构断言更新；更早的 46 迁移快照记录保留在 §2.2。

> 说明：执行期间多个 agent 正在并行提交/修改代码与测试（`supabase/tests`、`tests/`、`features/**`），
> 下表 §3 按时间顺序记录了"集成中"的中间失败与最终通过结果，避免把中间态误报为最终结论。

---

## 2. 数据库自检（`node scripts/verify-db.mjs`）

### 2.1 最终执行结果（PASS）

```text
迁移重放（49 个文件）        全部 OK
迁移静态检查                 PASS  无 DROP TABLE / DROP DATABASE / DROP SCHEMA public CASCADE / 修改 auth 表结构
结构断言                     14 项 PASS，0 FAIL
  - public/training 全部业务表 relrowsecurity = true
  - 不可变/只追加/INSERT 守卫触发器 7 个
    （training_set_versions / coach_reviews / contest_score_events / audit_logs /
      training_set_sections_insert_draft / training_set_items_insert_draft / training_set_items_section_version_guard）
  - RPC 全部存在（27 个，含 0210 新增 training.archive_assignment）
  - 视图存在且可查询（2 个：v_contest_scoreboard、v_class_assignment_completion）
  - app_private 全部 SECURITY DEFINER 函数固定 search_path = ''
  - app_private 对 anon 无 usage 权限
  - RPC 可调用（is_platform_admin / get_my_platform_roles / list_marketplace）
RLS 安全断言（7 个测试文件，57 条断言）  全部 PASS
  0000_fixture.sql                       断言 0（准备脚本；构造机构 A/B、教练/学生/平台账号与业务数据）
  0001_public_tenant_isolation.test.sql  断言 7，通过 7
  0100_problem_bank_rls.test.sql         断言 12，通过 12
  0200_assignment_flow_rls.test.sql      断言 13，通过 13
  0300_contest_rls.test.sql              断言 3，通过 3
  0400_hardening.test.sql                断言 13，通过 13
  0500_invite_flow.test.sql              断言 9，通过 9
汇总：结构断言 + 安全断言：通过 14 项，失败 0 项
结果：PASS — 迁移可重放、RLS 与安全断言全部通过
```

> 本块为 **16:34 最终重跑**（db-agent 完成 0016/0111/0210 之后）的结果；此前 16:28 的 46 迁移/49 断言 PASS 记录保留在 §2.2 的历史中。

执行器行为（`scripts/verify-db.mjs`）：PGlite（PostgreSQL WASM）创建 Auth 桩与 `anon/authenticated/service_role` 角色 → 按文件名排序重放迁移 → 结构查询断言 → 逐测试文件执行 `do $$ ... raise exception $$` 断言并统计 PASS/FAIL。**PGlite 无法验证 Storage 策略**（无 `storage` schema，相关迁移块自动跳过）。

### 2.2 中间态（集成中，仅记录不掩盖）

同日 16:22 首次执行时，`supabase/tests` 正由 tests agent 并行创建/修订，结果为 **FAIL（26 项失败）**：

```text
迁移文件 46 个（全部重放成功）
测试文件 6 个，断言 52 条
结构断言 + 安全断言：通过 11 项，失败 26 项
结果：FAIL（26 项失败）
典型失败：0000_fixture.sql 准备语句类型错误；T-01/T-07/T-08/T-10/T-11/T-13/T-15/T-16 断言失败
```

随后 tests agent 修正 fixture（角色/JWT 设置、类型转换、匿名策略断言）并新增 `0500_invite_flow.test.sql`；随后 db-agent 又追加 `0016_invite_revoke` / `0111_section_item_insert_guard` / `0210_archive_assignment` 并扩充断言。最终 **49 迁移 / 57 断言 / 14 结构断言 PASS**（§2.1，16:34 重跑）。

> 测试文件与迁移的真实性说明：`0100` 中 T-11（已发布版本不可变）、`0400` 中 T-14/T-15（审计只追加 / 平台角色审计）等断言均以 `raise exception` 在错误时失败、通过时静默——执行器据此计为 PASS。

---

## 3. 单元测试（`npm run test`）

### 3.1 最终执行结果（PASS）

```text
 RUN  v5.1.2 C:/Users/Hetao/Desktop/题单

 ✓ tests/unit/errors.test.ts (16 tests)
 ✓ tests/unit/action-result.test.ts (14 tests)
 ✓ tests/unit/oj-url.test.ts (16 tests)
 ✓ tests/unit/auth-helpers.test.ts (22 tests)
 ✓ tests/unit/validation.test.ts (27 tests)
 ✓ tests/unit/format.test.ts (18 tests)

 Test Files  6 passed (6)
      Tests  113 passed (113)
   Duration  6.83s
```

覆盖内容（详见 `tests/README.md`）：

| 文件 | 覆盖 |
|---|---|
| `oj-url.test.ts` | `parseOjProblemUrl`（洛谷/CF 两种链接/AtCoder）、`buildOjProblemUrl`、`isAllowedOjUrl`、round-trip、非白名单域名 |
| `auth-helpers.test.ts` | `ORG_ROLE_RANK`、`assignableOrgRoles`、`isOrgManager`、`canManageClass`、`canReviewClass`、平台角色函数 |
| `validation.test.ts` | `slugSchema`、`httpUrlSchema`、`assignmentInputSchema`（targets/时间）、`registerSchema`、`parseForm` |
| `format.test.ts` | `formatDateTime` 等 Asia/Shanghai 换算、百分比/时长/倒计时 |
| `errors.test.ts` | `toUserMessage` 各错误码映射、`isPostgrestError` |
| `action-result.test.ts` | `formValue/formValues/formBool`、`actionSuccess/actionError` |

### 3.2 中间态

同日 16:23 首次执行 `npm run test` 时，`tests/` 目录尚未创建，Vitest 报
`No test files found, exiting with code 1` → **失败（集成中，非代码缺陷）**。tests agent 随后创建 6 个单元测试文件，复跑通过。

---

## 4. 类型检查（`npm run typecheck`）

### 4.1 最终执行结果（PASS，退出码 0）

```text
> @yanpb/training-hub@1.0.0 typecheck   → tsc --noEmit（通过）
> @yanpb/auth-helpers@1.0.0 typecheck   → 通过
> @yanpb/database-types@1.0.0 typecheck → 通过
> @yanpb/shared-types@1.0.0 typecheck   → 通过
> @yanpb/shared-validation@1.0.0 typecheck → 通过
> @yanpb/ui@1.0.0 typecheck             → 通过
[typecheck exit=0]
```

### 4.2 中间态（已修复）

同日 16:23 首次执行时，`features/assignments/queries.ts`（coach-b agent 当时正在编写）报错，摘要：

```text
features/assignments/queries.ts(214,13): error TS2769: No overload matches this call.
  Argument of type '"classes"' is not assignable to parameter of type '"oj_platforms" | ... | "notifications"'
features/assignments/queries.ts(218,5): error TS2322: Type '...' is not assignable to type 'ClassRow[]'
features/assignments/queries.ts(377,13): error TS2769: ... '"class_members"' ...
features/assignments/queries.ts(380,11): error TS2345: ... '"role"'
features/assignments/queries.ts(381,11): error TS2345: ... '"status"'
features/assignments/queries.ts(384,79): error TS2339: Property 'user_id' does not exist on type 'SelectQueryError<...>'
npm error Lifecycle script `typecheck` failed with error: ... code 2
```

原因：在 `training` schema 客户端上查询 `classes`/`class_members`（应使用 `public` schema 客户端）。该文件随后被修正，最终 typecheck 全绿。

---

## 5. ESLint（`npm run lint`）

```text
> yanpb-platform@1.0.0 lint
> eslint .
[lint exit=0]
```

无错误（ESLint flat config 禁止 `any`；仓库当前无 `any` 违规输出）。

---

## 6. 生产构建（`npm run build`）

### 6.1 最终结果：**PASS**（lead 在放开子进程权限的终端执行）

```text
> @yanpb/training-hub@1.0.0 build
> next build
# 结果：exit 0；Turbopack 生产构建成功；50 条路由全部生成；产物在 apps/training-hub/.next/
```

- 本会话沙箱受限终端无法完成完整构建（见 §6.2），**该项已由 lead 在普通终端/完整权限下真实跑通**，最终结论为 PASS。
- 构建配置说明（本快照 `next.config.ts`）：通过 `typescript.ignoreBuildErrors` 关闭内联 tsc（类型检查由 `npm run typecheck` 独立质量门覆盖）；用 `turbopack.resolveAlias` 以仓库相对路径解析 `@yanpb/*`（npm workspace 在 Windows 上是 junction，Turbopack 不跟随跨 root 链接）。

### 6.2 沙箱内（受限终端）的失败记录 — 环境限制，非代码错误

```text
> @yanpb/training-hub@1.0.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 70ms
  Creating an optimized production build ...
✓ Compiled successfully in 5.8s
  Skipping validation of types
  Finished TypeScript config validation in 28ms ...
  Collecting page data using 15 workers ...
> Build error occurred
Error: spawn EPERM
    at ChildProcess.spawn (node:internal/child_process:441:11)
    at fork (node:child_process:174:10)
    at WorkerPool._spawnWorker (.../next/dist/lib/worker/worker-pool.js:426:44)
    ...
  errno: -4048,
  code: 'EPERM',
  syscall: 'spawn'
npm error code 1
[build exit=1]
```

`npx next build --webpack` 复现同一错误（编译阶段 `spawn EPERM`，同样落在 worker 池）。
判定：**不是代码编译错误**——`Compiled successfully` 之后才失败；根因是当前会话沙箱禁止 Node 子进程 fork/管道（Next.js 构建 worker 池需要 fork 子进程）。**放开子进程权限后已由 lead 复跑通过（§6.1）。**

### 6.3 补充证据：编译 + 路由清单（沙箱内 compile 模式成功）

```powershell
npx next build --experimental-build-mode compile
# ✓ Compiled successfully in 4.3s
# Build ran with "compile" mode ...（不执行需要 fork worker 的静态分析阶段）
# 路由清单（50 条，全部 ƒ Dynamic 服务端按需渲染）：
# /, /_not-found, /admin, /admin/audit-logs, /admin/audit-logs/export, /admin/dashboard,
# /admin/marketplace, /admin/organizations, /admin/reports, /admin/users, /api/health,
# /coach/analytics, /coach/assignments, /coach/assignments/[id], /coach/assignments/new,
# /coach/contests, /coach/contests/[id], /coach/contests/new, /coach/dashboard,
# /coach/problems, /coach/problems/import, /coach/problems/new, /coach/submissions,
# /coach/training-sets, /coach/training-sets/[id], /coach/training-sets/create,
# /forgot-password, /login, /marketplace, /marketplace/[slug],
# /org/[orgSlug], /org/[orgSlug]/classes, /org/[orgSlug]/classes/[classId],
# /org/[orgSlug]/dashboard, /org/[orgSlug]/invites, /org/[orgSlug]/members,
# /org/[orgSlug]/settings, /org/new, /pricing, /register, /reset-password,
# /student, /student/calendar, /student/history, /student/home, /student/notifications,
# /student/profile, /student/submissions, /student/tasks, /student/tasks/[id]
# ƒ Proxy (Middleware)
```

`--experimental-build-mode generate` 无法单独完成：它依赖完整 build 产物，报
`ENOENT ... .next\BUILD_ID`（进一步证明需先完成默认 build）。

---

## 7. 端到端测试（Playwright）

- 配置：`playwright.config.ts`（`testDir: tests/e2e`，baseURL `E2E_BASE_URL ?? http://localhost:3000`，未设置时通过 `webServer` 启动 `npm run dev`）。
- `npx playwright test --list` 实际输出：**5 tests in 1 file**：

```text
[chromium] › smoke.spec.ts › 公共页面 › 首页可访问且标题包含 Yanpb
[chromium] › smoke.spec.ts › 公共页面 › /pricing 可访问并渲染定价页标题
[chromium] › smoke.spec.ts › 公共页面 › /marketplace 可访问（数据库未配置时显示提示而非 500）
[chromium] › smoke.spec.ts › 认证与访问控制 › 未登录访问 /coach/assignments 会被重定向到 /login
[chromium] › smoke.spec.ts › 认证与访问控制 › /login 页面包含邮箱/密码表单
```

- **未实际执行 E2E**（`npm run test:e2e`）：需要 Chromium 浏览器安装与可启动的 dev server；本沙箱同样受子进程/浏览器启动限制。`tests/README.md` 说明：未配置 Supabase 凭据时，鉴权重定向用例会自动 `skip`。

---

## 8. 覆盖矩阵与未覆盖项

### 8.1 已覆盖

| 层 | 覆盖 | 方式 |
|---|---|---|
| 数据库迁移 | **49 个迁移**从零重放、幂等性 | `verify-db.mjs`（PGlite） |
| RLS/权限 | 跨机构隔离、跨班隔离、提权、伪造 AC、已发布版本不可变（UPDATE/DELETE + 0111 INSERT 守卫）、多班去重、通知已读、审计只追加、平台角色 RPC、邀请码攻击与撤销、任务归档 RPC | `supabase/tests/*.sql`（**57 条断言**，全绿） |
| 安全结构 | RLS 开启、只追加/不可变/INSERT 守卫触发器（7 个）、definer 函数 search_path、anon 封禁、迁移禁用 DDL | `verify-db.mjs` 结构断言（14 项） |
| 单元逻辑 | OJ URL 解析、权限纯函数、Zod schema、日期格式、错误映射、Action 工具 | Vitest 113 用例 |
| 类型 | 所有 workspace `tsc --noEmit` | typecheck |
| 静态检查 | ESLint（禁 any 等） | lint |
| 编译 | Next 生产完整构建（Turbopack）+ 50 条路由 + `.next/` 产物 | `npm run build`（lead 复跑） |

### 8.2 未覆盖 / 限制（必须在真实环境补测）

| # | 未覆盖项 | 原因 | 补测方式 |
|---|---|---|---|
| U-01 | 真实 Supabase 数据库上的 RLS/GRANT | 无 Supabase 项目与凭据（G-01/G-02），PGlite 不是完整 Supabase | 按 `docs/RLS_SECURITY.md` §8.3 在 dev 项目逐条验证 |
| U-02 | Storage 策略越权（T-09） | PGlite 无 `storage` schema，迁移块跳过 | 真实项目用不同角色上传/读取 4 个 bucket |
| U-03 | ~~完整 `npm run build`~~ | 已由 lead 在放开子进程权限的终端真实跑通（exit 0，50 路由 + `.next/`） | 已闭环；沙箱内仅复现 `spawn EPERM` 环境限制 |
| U-04 | E2E（5 个 smoke 用例） | 需 Chromium + dev server；本会话未执行 | `npx playwright install chromium && npm run test:e2e` |
| U-05 | 真实注册/登录/邀请/任务/审核全链路 | 需真实 Supabase Auth + SMTP | dev 项目手工走查 + E2E 扩展 |
| U-06 | 邮件（确认/重置） | 未配置 SMTP | 配置 SMTP 后测试 |
| U-07 | 性能/索引实际效果 | 无真实数据量 | `explain analyze` + `pg_stat_statements` |
| U-08 | 限流 | `consume_rate_limit` 未接入应用 | 接入后压测 |
| U-09 | 深色/亮色视觉回归、跨浏览器 | 未执行 | 浏览器手工/视觉回归 |
| U-10 | 平台管理员 bootstrap 流程 | 需真实项目 + 邮箱 | 按 `docs/DEPLOYMENT.md` §2.6 执行 |

---

## 9. 测试中发现的缺陷（含修复状态）

| # | 缺陷 | 证据 | 状态 |
|---|---|---|---|
| B-01 | 邀请码撤销调用会失败 | `features/invites/actions.ts` 直接 `update({revoked_at})`，此前只有 SELECT 策略/GRANT | **✅ 已修复（0016）**：列级 `grant update (revoked_at)` + RLS `invites_update_revoke` |
| B-02 | 任务归档调用会失败 | `features/assignments/actions.ts` 曾直接 `update({status:'archived'})`，0205 未授予 `status` 列 UPDATE | **✅ 已修复（0210 + 应用端）**：新增 `training.archive_assignment(uuid)`；`archiveAssignmentAction` 已调用 RPC，任务详情页有「归档」按钮（仅 draft/closed） |
| B-03 | 平台角色存在两条写入路径 | 0015 提供 `grant_platform_role`/`revoke_platform_role`；`features/admin/actions.ts` 曾用 service_role 直写 | **✅ 已修复**：admin 已改调 RPC，无 service_role；唯一残留见 §9.1（受控保留） |
| B-04 | `config.toml` 的 Auth 回跳与代码不一致 | config 写 `/auth/callback`，应用无该路由；实际回跳 `/reset-password` | ⏳ 待部署时配置（`docs/DEPLOYMENT.md` §2.3 已注明） |
| B-05 | 比赛配置创建非原子 | `features/contests/actions.ts` 先 `create_assignment` 再单独 insert `contest_configs` | ⏳ 待改进（极端情况下产生无配置赛事草稿） |
| B-06 | `verify-db.mjs` 视图断言仅覆盖 2 个视图 | `EXPECTED_VIEWS` 未含 0400 两个分析视图 | ⏳ 待改进（分析视图漏检） |

### 9.1 受控保留：`service_role` 唯一使用点（非缺陷）

平台角色授予/撤销已全部走 0015 RPC（`features/admin` 无 service_role）。**唯一**残留使用点：
`app/(admin)/admin/audit-logs/export/route.ts` 在导出审计 CSV 后，用 service_role 向 `training.audit_logs`
追加 `platform.audit.exported` 审计行。理由：审计表只追加且无客户端 INSERT 策略，会话客户端无法写入；
该路由先执行 `requirePlatformStaff()`（无平台角色 404），只写非敏感字段（筛选摘要+行数），失败不阻断下载，
代码头注释已说明。**记录为"受控保留"，不标为缺陷。**

> B-01/B-02/B-03 之外的应用层/部署待改进项（B-04/B-05/B-06）不影响本轮 `verify-db`/单测/类型检查的通过结论。

---

## 10. 复现命令

```powershell
# 全部质量门（在仓库根目录）
npm run test:db     # PGlite 重放 49 个迁移 + RLS/结构断言
npm run test        # Vitest 单元测试（6 文件 113 用例）
npm run typecheck   # 所有 workspace tsc --noEmit
npm run lint        # ESLint
npm run build       # Next 生产构建（需允许子进程的环境）

# E2E（需 Chromium + dev server）
npx playwright install chromium
npm run test:e2e
```

---

## 11. 结论

- 数据库迁移、RLS/安全断言、单元测试、类型检查、ESLint、**生产构建**均已在真实执行中通过（可复现）：
  `node scripts/verify-db.mjs` PASS（**49 迁移 / 57 断言 / 14 结构断言**）、`npm run test` PASS（113 tests）、`npm run typecheck` PASS、`npm run lint` PASS、`npm run build` PASS（lead 在放开子进程权限的终端复跑，exit 0，50 条路由 + `.next/` 产物）。
- 沙箱受限终端构建失败仅因禁止 fork 子进程（`spawn EPERM`），**属环境限制**，不影响构建通过结论。
- 本轮**未**在真实 Supabase / 浏览器环境验证 Storage 越权、E2E 与全链路业务，不得对外声称已通过；上线前必须按 §8.2 补齐（U-01/U-02/U-04~U-10）。
- 缺陷状态（§9）：B-01（邀请撤销，0016）、B-02（任务归档 RPC，0210）、B-03（平台角色 RPC，0015）**均已修复/闭环**；`service_role` 仅剩导出审计 1 处，属 §9.1 受控保留；B-04/B-05/B-06 为部署/待改进项。

---

*文档版本 2026-12-12 · 对应仓库快照。*
