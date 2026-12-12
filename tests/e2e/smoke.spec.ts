import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * 冒烟 E2E 骨架。
 *
 * 运行前提：
 * - 有可用的 dev server（Playwright webServer 会自动 `npm run dev`；也可手动启动后用 E2E_BASE_URL 指向）。
 * - 本环境没有 Supabase 凭据，因此：
 *   - 公共页面（/、/pricing、/marketplace）可正常断言；
 *   - 市场页在未配置数据库时渲染“题单市场暂不可用”提示（断言兼容两种状态）
 *   - 未配置 Supabase 时仍检查服务端登录跳转。
 *
 * 检测不到 dev server 时全部用例自动 skip，而不是报错。
 */

const SKIP_NO_SERVER =
  "未检测到 dev server。请先 `npm run dev`，或让 Playwright 通过 playwright.config.ts 的 webServer 启动。";
async function serverIsUp(request: APIRequestContext): Promise<boolean> {
  try {
    const response = await request.get("/", { timeout: 5_000 });
    return response.ok();
  } catch {
    return false;
  }
}

test.describe("公共页面", () => {
  test("首页可访问且标题包含 Yanpb", async ({ page, request }) => {
    test.skip(!(await serverIsUp(request)), SKIP_NO_SERVER);

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Yanpb/);
  });

  test("/pricing 可访问并渲染定价页标题", async ({ page, request }) => {
    test.skip(!(await serverIsUp(request)), SKIP_NO_SERVER);

    const response = await page.goto("/pricing");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/定价/);
  });

  test("/marketplace 可访问（数据库未配置时显示提示而非 500）", async ({ page, request }) => {
    test.skip(!(await serverIsUp(request)), SKIP_NO_SERVER);

    const response = await page.goto("/marketplace");
    // 未配置数据库不应 500：要么显示未配置提示，要么（已配置时）显示市场页面/空态。
    expect(response?.status()).toBe(200);
    await expect(
      page.getByText(/题单市场暂不可用|市场暂时还没有公开题单|由教练上架、平台审核的题单/).first(),
    ).toBeVisible();
  });
});

test.describe("认证与访问控制", () => {
  test("未登录访问 /coach/assignments 会被重定向到 /login", async ({ page, request }) => {
    test.skip(!(await serverIsUp(request)), SKIP_NO_SERVER);

    await page.goto("/coach/assignments", { waitUntil: "domcontentloaded" });

    // requireUser 也会在服务端组件加载时重定向，等待流式响应完成。
    await expect(page).toHaveURL(/\/login/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/coach/assignments");
  });

  test("/login 页面包含邮箱/密码表单", async ({ page, request }) => {
    test.skip(!(await serverIsUp(request)), SKIP_NO_SERVER);

    const response = await page.goto("/login");
    expect(response?.status()).toBe(200);
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "登录", exact: true })).toBeVisible();
  });
});

test("手机端角色切换、登录回跳和密码可见性", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "打开导航菜单" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "打开导航菜单" })).toBeFocused();
  await page.getByRole("tab", { name: "学生" }).click();
  await page.getByRole("link", { name: /查看我的任务/ }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/student/tasks");
  const password = page.locator('input[name="password"]');
  await page.getByRole("button", { name: "显示密码" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "隐藏密码" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("未登录访问分发链接，登录和注册均保留机构与版本", async ({ page }) => {
  const target = "/coach/assignments/new?org=team&version=published";
  await page.goto(target);
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.locator('input[name="next"]')).toHaveValue(target);
  await page.getByRole("link", { name: "没有账号？注册" }).click();
  await expect(page.locator('input[name="next"]')).toHaveValue(target);
  await page.getByRole("link", { name: "直接登录" }).click();
  await expect(page.locator('input[name="next"]')).toHaveValue(target);
});

test("九个工作台入口的登录目标相互独立", async ({ page }) => {
  await page.goto("/");
  const routes = {
    教练: ["/coach/training-sets/create", "/coach/assignments", "/coach/submissions"],
    学生: ["/student/tasks", "/student/submissions", "/student/calendar"],
    机构: ["/org/new", "/student/home", "/coach/analytics"],
  };
  for (const [name, paths] of Object.entries(routes)) {
    await page.getByRole("tab", { name, exact: true }).click();
    const links = page.getByRole("tabpanel").getByRole("link");
    await expect(links).toHaveCount(3);
    for (const [index, path] of paths.entries()) {
      await expect(links.nth(index)).toHaveAttribute(
        "href",
        `/login?next=${encodeURIComponent(path)}`,
      );
    }
  }
});
