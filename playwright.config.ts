import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E configuration (root).
 *
 * - `baseURL` 可用 `E2E_BASE_URL` 覆盖，默认 http://localhost:3000。
 * - 本地未设置 `E2E_BASE_URL` 时，Playwright 会用 `npm run dev` 启动 Next dev server；
 *   `reuseExistingServer: true` 表示 3000 端口已有 dev server 时直接复用（避免端口占用冲突）。
 *   若本机端口已被其它程序占用导致 webServer 启动失败，可按需注释掉下面的 `webServer` 段，
 *   改为“先手动 `npm run dev`，再 `npx playwright test`”（spec 在检测不到 dev server 时会自动 skip）。
 * - 本环境没有 Supabase 凭据时：公共页可用；鉴权重定向类用例会在运行时自动 skip 并给出原因。
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** 指向外部已部署环境时不再本地拉起 dev server。 */
const localWebServer = process.env.E2E_BASE_URL
  ? {}
  : {
      webServer: {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 180_000,
      },
    };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  ...localWebServer,
});
