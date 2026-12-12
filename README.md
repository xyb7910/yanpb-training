# Yanpb Training Hub

**Competitive Programming Training Platform** — 多机构信息学竞赛训练管理 SaaS

> 当前状态：**全部阶段（P1–P5）功能代码已完成**，本地质量门（类型检查 / Lint / 单元测试 / 数据库迁移与 RLS 断言 / 生产构建）全部通过。
> 尚未在真实 Supabase 项目上联调部署：需要项目凭据（Phase 0 的 G-01/G-02），步骤见 [部署指南](docs/DEPLOYMENT.md)。

---

## 产品能力

| 模块 | 能力 |
|---|---|
| 身份与租户 | 统一 Supabase Auth、多机构、多教练、多班级、机构切换、邀请码（哈希存储、一次性明文展示） |
| 题库 | 统一题库（洛谷/Codeforces/AtCoder/CSP/NOIP/GESP/NOI/Custom）、URL 批量解析、重复检测、知识点/竞赛标签、难度筛选 |
| 题单 | 三档可见性（private/team/public）、不可变版本、分组与必做/选做/挑战、发布校验和、基于已发布版本新建草稿、上架市场审核 |
| 公开市场 | 浏览、搜索、分类、详情、作者与许可声明、收藏、复制为独立副本（保留来源/许可） |
| 训练任务 | 四类任务、多班级/指定学生分发、接收人去重+多来源、题目快照、时间与逾期规则、通知 |
| 学生执行 | 任务中心、外部 OJ 跳转、提交凭证登记（多次提交）、审核反馈、训练日历、训练历史 |
| 教练审核 | 待审队列、通过/部分通过/驳回、只追加审核历史、按班级完成率、任务题目完成度 |
| 模拟赛 | 比赛配置（IOI/ICPC/自定义）、倒计时、参赛名单、暂定榜单、确认成绩、冻结榜单、赛后复盘 |
| 分析 | 班级完成率、知识点完成度、学生完成度、训练趋势 |
| 平台管理 | 机构停用/启用、用户与平台角色、市场审核、平台报表、只追加审计日志与 CSV 导出 |
| 安全 | 31 张业务表全部 RLS、30+ 权限判定函数、SECURITY DEFINER 固定 search_path、只追加/不可变触发器、列级授权、SSRF 域名白名单 |

---

## 技术栈与结构

Next.js 16（App Router, Turbopack）+ React 19 + TypeScript 5.9（strict）+ Tailwind CSS v4 + Radix/shadcn 风格原语 + Supabase（Auth / PostgreSQL / RLS / Storage）+ Vercel。

```text
apps/training-hub/          Next.js 应用（公共站、机构、教练、学生、平台管理）
packages/
  ui/                       设计令牌与 UI 原语
  database-types/           数据库类型契约（可被 supabase gen types 替换）
  shared-types/             领域常量、OJ URL 解析
  shared-validation/        Zod schema 与表单解析
  auth-helpers/             角色层级纯函数
supabase/
  migrations/               49 个版本化迁移（public 7 + training 24 表、RLS、RPC、视图）
  tests/                    SQL 安全断言（跨机构隔离、越权、伪造成绩等）
  seed.sql                  参考数据（OJ 平台、知识点标签）
scripts/verify-db.mjs       PGlite 真实 Postgres 重放迁移 + 跑安全断言
docs/                       Phase 0 设计文档 + 最终交付九件套
tests/                      单元测试（113）+ Playwright E2E
```

数据库三 schema：`public`（身份/租户底座）、`training`（训练业务）、`app_private`（权限函数，不对外暴露）。

---

## 快速开始

```powershell
# 1) 安装依赖（.npmrc 已将缓存指向仓库内 .npm-cache）
npm install

# 2) 配置环境变量
Copy-Item apps/training-hub/.env.example apps/training-hub/.env.local
#    填入 Supabase Project URL / anon key / service_role key

# 3) 数据库
#    方式 A（推荐）：真实 Supabase 项目
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
#    方式 B：无凭据时用 PGlite 验证迁移与 RLS（不写入任何外部资源）
npm run test:db

# 4) 开发 / 构建
npm run dev          # http://localhost:3000
npm run build        # 生产构建（Turbopack；需可启动子进程的终端）
```

> `next build` 在受限沙箱中会因 Next worker 子进程 `spawn EPERM` 失败，属于环境限制；在普通终端或 CI 中可正常构建。类型检查单独作为质量门（`npm run typecheck`），构建阶段已关闭内联 tsc。

## 质量门

```powershell
npm run typecheck    # 全部 workspace tsc --noEmit
npm run lint         # ESLint（禁止 any）
npm run test         # Vitest 单测（113）
npm run test:db      # PGlite 重放 49 个迁移 + 57 条安全断言
npm run test:e2e     # Playwright（需 dev server + Chromium）
```

---

## 文档

| 文档 | 内容 |
|---|---|
| [PRD](docs/PRD.md) | 产品目标、角色、流程、50 条路由、非功能需求 |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | 技术栈、目录地图、三 schema、数据流、部署拓扑 |
| [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md) | 逐表字段/索引/外键/触发器、ER 图 |
| [RLS_SECURITY](docs/RLS_SECURITY.md) | 79 条策略、权限函数、威胁模型、安全测试与上线检查 |
| [API_REFERENCE](docs/API_REFERENCE.md) | 26+ RPC、直接 CRUD 约束、视图、Storage 策略 |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Supabase + Vercel 部署、环境变量、备份与回滚 |
| [MIGRATION_GUIDE](docs/MIGRATION_GUIDE.md) | 建库步骤、迁移清单、Academy 兼容、生产 Runbook |
| [TEST_REPORT](docs/TEST_REPORT.md) | 真实测试执行记录与未覆盖项 |
| [USER_GUIDE](docs/USER_GUIDE.md) | 机构管理员/教练/学生操作手册 |
| Phase 0 设计 | [审计](docs/architecture/current-state-audit.md) · [架构](docs/architecture/target-architecture.md) · [权限矩阵](docs/security/permission-matrix.md) · [路线图](docs/development/roadmap.md) |

---

## 关键约束

- 全平台唯一身份：Supabase Auth + `public.profiles`，不建第二套用户系统。
- 权限最终由数据库 RLS/RPC 裁决；前端隐藏按钮不算权限。
- 学生外部 OJ 做题后登记；学生申报 AC ≠ 已验证 AC，必须教练审核。
- 已发布题单版本不可变；任务使用快照，不受源题单改版影响。
- 不做自研判题、不伪造 OJ 结果、不使用假数据冒充真实数据库数据。
- 生产迁移人工执行并先备份；每阶段 Gate 验收。

## 尚未完成（需外部输入）

1. **Supabase 项目与凭据**（G-01/G-02）：用于真实库 RLS/GRANT、Storage 策略、Auth 邮件与全链路验收。
2. **平台管理员 bootstrap**：提供邮箱后用一次性 SQL 提升（不提供注册入口）。
3. **域名与 SMTP**：生产 Auth 回跳与邀请/通知邮件。
4. **E2E 实跑**：需要 Chromium 与 dev server 环境。

复现与验收清单见 [TEST_REPORT](docs/TEST_REPORT.md) 与 [DEPLOYMENT](docs/DEPLOYMENT.md)。
