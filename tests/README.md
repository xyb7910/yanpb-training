# 测试说明（tests/）

本目录包含 Yanpb Training Hub 的单元测试（Vitest）与端到端冒烟测试（Playwright）。
配置在仓库根目录：`vitest.config.ts`、`playwright.config.ts`。

## 1. 单元测试（Vitest）

```powershell
# 运行全部单元测试（等价于 vitest run）
npm run test

# 监听模式
npm run test:watch

# 只跑某个文件
npx vitest run tests/unit/format.test.ts
```

- 测试目录：`tests/unit/**/*.test.ts`，运行环境 `node`。
- 全部使用**真实模块**（`@yanpb/shared-types`、`@yanpb/auth-helpers`、`@yanpb/shared-validation`、`@/lib/*`），
  不 mock 数据库、不需要 Supabase 凭据、不访问网络。
- `@/...` 别名映射到 `apps/training-hub`（见 `vitest.config.ts` 的 `resolve.alias`）；
  `@yanpb/*` 走 npm workspace 软链，无需额外别名。
- 配置里 `pool: "threads"`：`forks` 默认池需要 spawn 子进程，在受限/沙箱环境会 `EPERM`；
  thread 池不依赖子进程，便于在 CI/沙箱里直接 `npm run test`。
- 类型检查：`npx tsc -p tests/tsconfig.json`（该 tsconfig 同时覆盖两个根配置与 e2e 用例）。

### 用例覆盖

| 文件 | 覆盖内容 |
|---|---|
| `unit/oj-url.test.ts` | `parseOjProblemUrl`（洛谷 / Codeforces 两种链接 / AtCoder）、`buildOjProblemUrl`、`isAllowedOjUrl`（含 `allowedHosts`）、round-trip、非白名单域名与非法 URL |
| `unit/auth-helpers.test.ts` | `ORG_ROLE_RANK`、`assignableOrgRoles`、`isOrgManager`、`canManageClass`、`canReviewClass`、`isPlatformAdmin`、`isPlatformSupport` 等权限纯函数 |
| `unit/validation.test.ts` | `slugSchema`、`httpUrlSchema`、`assignmentInputSchema`（targets / 时间顺序 / lateUntilAt）、`registerSchema`（密码一致 / 含数字）、`parseForm`（重复键与 `key[]`） |
| `unit/format.test.ts` | `formatDateTime` / `formatDate` / `formatShortDate` 的 Asia/Shanghai（UTC+8）换算、`formatPercent`、`formatDuration`、`formatCountdown`、`toDateTimeLocalValue`、`initials` |
| `unit/errors.test.ts` | `toUserMessage` 对 42501 / 23505 / P0001 / PGRST / 普通 Error / 字符串 / 未知值的映射，`isPostgrestError`、`logServerError` |
| `unit/action-result.test.ts` | `formValue` / `formValues`（trim + 过滤空值）/ `formBool`、`actionSuccess` / `actionError` |

## 2. 端到端测试（Playwright）

```powershell
# 列出全部 E2E 用例（不需要浏览器、不需要 dev server）
npx playwright test --list

# 运行 E2E（需要 Chromium：npx playwright install chromium）
npm run test:e2e
```

- `testDir: tests/e2e`，`baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000"`，
  `timeout: 60s`，`retries: 0`，`use.trace: "retain-on-failure"`。
- 未设置 `E2E_BASE_URL` 时，Playwright 通过 `webServer` 执行 `npm run dev` 启动本地 dev server
  （`reuseExistingServer: true`，3000 端口已有服务时直接复用，超时 180s）。
  若本机端口被占用导致 webServer 异常，可注释掉 `playwright.config.ts` 的 `webServer` 段，
  先手动 `npm run dev` 再执行测试；spec 在检测不到 dev server 时会自动 skip。
- 用例（`tests/e2e/smoke.spec.ts`）：
  1. 首页可访问（200 且 `<title>` 含 `Yanpb`）
  2. `/pricing` 可访问
  3. `/marketplace` 可访问（数据库未配置时显示提示而非 500）
  4. 未登录访问 `/coach/assignments` 重定向到 `/login?next=/coach/assignments`
  5. `/login` 页面包含邮箱 / 密码表单

## 3. 无 Supabase 凭据时的限制

- 单元测试完全不受影响。
- E2E 的公共页用例可用；`/marketplace` 在未配置数据库时渲染「题单市场暂不可用」，用例对此做了兼容断言。
- 鉴权重定向类用例依赖 `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`：
  未配置时 Next 中间件无法评估登录态，该用例在运行时自动 `test.skip` 并给出原因（不会误报失败）。
- 注册→登录、评审等需要真实账号的流程不在冒烟范围内，需要凭据后另行补充。

## 4. 健康检查（`/api/health`）

`apps/training-hub/app/api/health/route.ts`（`dynamic = "force-dynamic"`）返回：

```json
{
  "status": "ok | degraded",
  "supabaseConfigured": true,
  "database": "up | down | unconfigured",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

- 未配置 Supabase：`database = "unconfigured"`，`status = "degraded"`。
- 配置了但轻量查询（`training.oj_platforms` count head）失败：`database = "down"`，
  `status = "degraded"`，HTTP 仍为 200。
- 响应只包含布尔/枚举/时间戳，不返回 URL、密钥或错误原文。
