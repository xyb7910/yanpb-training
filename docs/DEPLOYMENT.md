# DEPLOYMENT — 部署手册

> 文档版本 2026-12-12 · 对应仓库快照。
> 前置：本仓库尚未连接任何真实 Supabase / Vercel 项目（Phase 0 阻塞项 G-01/G-02 未解除）。**本手册中标注「需凭据后执行」的步骤尚未实际验证**，执行时请逐条核对命令输出。
> 事实来源：`supabase/config.toml`、`apps/training-hub/.env.example`、`apps/training-hub/middleware.ts`、`package.json`、`scripts/verify-db.mjs`。

---

## 1. 部署拓扑

| 组件 | 平台 | 内容 |
|---|---|---|
| 应用 | Vercel（Next.js 16） | 公共站、机构/教练/学生/平台后台 |
| 数据库 | Supabase PostgreSQL（三 schema） | `public`、`training`、`app_private` |
| 身份 | Supabase Auth | Email/Password；密码重置邮件 |
| 文件 | Supabase Storage | `avatars`、`org-assets`、`submission-evidence`、`exports` |
| 代码 | Git 仓库（main → Production） | — |

环境建议：dev / staging / production 三个独立 Supabase 项目（Phase 0 ADR-012 建议；本快照未创建）。

---

## 2. Supabase 项目创建与配置（需凭据后执行）

### 2.1 创建项目

1. 登录 Supabase Dashboard → **New project**。
2. 参数建议：
   - Name：`yanpb-training-dev` / `-staging` / `-prod`
   - Region：`ap-southeast-1`（新加坡，靠近中国大陆访问）
   - Database password：强随机口令，存入密码管理器（**不要**写入仓库）
   - Plan：开发可用 Free；生产建议 Pro（PITR 备份能力）
3. 记录 **Project URL**、**anon key**、**service_role key**（Project Settings → API）。

### 2.2 暴露 schema（关键，漏配会导致前端 404）

Dashboard → **Project Settings → API → Exposed schemas**：确认包含

```text
public, training
```

> `app_private` **不要**加入。迁移 `0011_grants_and_exposure.sql` 还会尝试
> `alter role authenticator set pgrst.db_schemas = 'public,training'`；若托管环境权限不足而报错，
> 以 Dashboard 配置为准（该迁移块已用 `if exists (select 1 from pg_roles ...)` 包裹，失败不影响其他语句）。
> `training` 未暴露时的典型症状：`PGRST106 / 404`「The schema must be one of the following」。

### 2.3 Auth 配置

Dashboard → **Authentication**：

| 配置项 | 开发 | 生产 |
|---|---|---|
| Email provider | 启用 | 启用 |
| Confirm email | 建议**关闭**（开发） | 开启（配合 SMTP） |
| Site URL | `http://localhost:3000` | `https://<你的域名>` |
| Redirect URLs | `http://localhost:3000/reset-password` | `https://<你的域名>/reset-password` |
| JWT expiry | 3600 | 3600 |

> ⚠️ 仓库 `supabase/config.toml` 当前写的是 `additional_redirect_urls = ["http://localhost:3000/auth/callback"]`，
> 但应用**没有** `/auth/callback` 路由；密码重置流程（`features/auth/actions.ts`）实际回跳
> `${NEXT_PUBLIC_APP_URL}/reset-password`，由 `/reset-password` 页面的客户端组件
> `exchangeCodeForSession` 完成 PKCE 交换。**请在 Supabase Dashboard 配置 `/reset-password`**，
> 并同步修正 `config.toml`（本套文档不修改代码与配置文件）。

### 2.4 SMTP（生产必需）

Dashboard → **Authentication → Emails → SMTP Settings**：填写 SMTP 主机/端口/用户名/密码/发件人。
开发期可关闭邮箱确认；邀请通知首版仅为站内通知，不发邮件。

### 2.5 Storage

迁移会自动创建 4 个 bucket（`0012`、`0110`、`0403`）。若 bucket 未出现，检查迁移是否全部执行成功：

```sql
select id, name, public, file_size_limit
from storage.buckets
order by id;
```

### 2.6 平台管理员 bootstrap（G-13）

平台角色**没有**注册接口。首个 `platform_admin` 必须用一次性 SQL（在 SQL Editor 执行，不进迁移）：

```sql
-- 1) 先在应用 /register 注册该管理员账号（邮箱确认完成）
-- 2) 再用其邮箱提升（把 <admin-email> 替换为真实邮箱）
insert into public.platform_roles (user_id, role, note)
select id, 'platform_admin', 'initial bootstrap'
from auth.users
where email = '<admin-email>'
on conflict (user_id, role) do nothing;

-- 3) 验证
select u.email, pr.role from public.platform_roles pr join auth.users u on u.id = pr.user_id;
```

> 之后可用 `public.grant_platform_role(p_user_id, 'support')`（仅 platform_admin）授予支持角色。

---

## 3. 数据库迁移执行（需凭据后执行）

### 3.1 本地登录并 link

```powershell
# 安装/使用 Supabase CLI（npx 方式无需全局安装）
npx supabase --version

# 登录（或设置 SUPABASE_ACCESS_TOKEN 环境变量）
npx supabase login

# 关联远程项目（<PROJECT_REF> 在 Dashboard → Project Settings → General 可查）
npx supabase link --project-ref <PROJECT_REF>
```

### 3.2 预览变更并推送

```powershell
# 查看待应用迁移（CLI 版本不同输出略有差异）
npx supabase migration list

# 推送到远程库（按文件名顺序执行 supabase/migrations/*.sql）
npx supabase db push
```

> 要求：
> - **Forward-only**：没有 down 迁移；出错用新迁移修复或 PITR 恢复。
> - 生产 `db push` 必须**人工执行**，执行前完成 §6 备份。
> - `supabase/seed.sql` **不会**被 `db push` 应用到远程；生产参考数据来自迁移
>   `0109_reference_data.sql`（OJ 平台 8 条 + 标签 21 条，幂等 upsert）。
> - 若迁移失败，CLI 会停在首个报错文件；修复后重跑（迁移用 `if not exists` / `create or replace`
>   保证大部分幂等，但已成功文件不会重复执行）。

### 3.3 迁移后自检（真实库）

```sql
-- RLS 是否全部开启
select n.nspname, c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public','training') and c.relkind = 'r' and not c.relrowsecurity;

-- 每表策略数
select schemaname, tablename, count(*) as policies
from pg_policies where schemaname in ('public','training')
group by 1,2 order by 1,2;

-- definer 函数是否固定 search_path
select n.nspname, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'app_private' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
                  where cfg like 'search_path=%');

-- anon 是否能访问 app_private（应为 false）
select has_schema_privilege('anon','app_private','usage');

-- 参考数据
select count(*) from training.oj_platforms;  -- 8
select count(*) from training.tags;          -- 21
```

也可在本地先跑离线校验（无需凭据）：

```powershell
npm run test:db    # = node scripts/verify-db.mjs（PGlite 重放 49 个迁移 + 结构/RLS 断言）
```

### 3.4 生成 TypeScript 类型（M7：迁移与类型同步）

```powershell
# 已 link 后
npx supabase gen types typescript --linked > packages/database-types/src/database.types.ts

# 使用本地 supabase start 时
npx supabase gen types typescript --local > packages/database-types/src/database.types.ts
```

> 当前 `packages/database-types/src/database.types.ts` 是**手写契约**（文件头注释已说明），
> `Relationships` 为空（因此 AGENTS.md 禁止嵌套 select）。生成真实类型后：
> 1. 保留 `packages/database-types/src/index.ts` 的 re-export；
> 2. 重新执行 `npm run typecheck`，修正因真实关系/可空性变化导致的类型错误；
> 3. PowerShell 重定向注意编码：如出现 BOM/乱码，用 `| Out-File -Encoding utf8 <path>`。

---

## 4. Vercel 部署

### 4.1 导入项目

1. Vercel → **Add New… → Project → Import Git Repository**。
2. **Root Directory**：`apps/training-hub`（npm workspaces 由 Vercel 自动识别仓库根并安装依赖）。
3. Framework Preset：Next.js（自动识别）。Build Command 默认 `npm run build`（workspace 脚本 `next build`）。
4. Node.js Version：`22.x` 或更高（根 `package.json` `engines.node >= 22`）。
5. 先不要部署，先配置 §4.2 环境变量。

### 4.2 环境变量清单（Vercel → Project → Settings → Environment Variables）

| 变量 | 环境 | 说明 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production / Preview / Development | Supabase Project URL，如 `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 同上 | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **仅 Production / Preview（服务端）** | 绝不可加 `NEXT_PUBLIC_` 前缀；仅 `lib/supabase/admin.ts` 使用 |
| `NEXT_PUBLIC_APP_URL` | 同上 | 生产 `https://<域名>`；开发 `http://localhost:3000` |
| `E2E_BASE_URL`、`E2E_*_EMAIL`、`E2E_*_PASSWORD` | Development（可选） | E2E/联调账号，见 `.env.example` |

> 变量模板：`apps/training-hub/.env.example`。任何新增 env 变量都必须同步该文件（AGENTS.md §9）。
> `middleware.ts` 在缺少 Supabase 变量时跳过鉴权（应用仍渲染但无法登录），
> 因此 **Preview 环境也必须配置变量**，否则受保护路由不会被拦截。

### 4.3 本地开发环境

```powershell
# 1) 复制模板
Copy-Item apps\training-hub\.env.example apps\training-hub\.env.local
# 2) 填入真实值（.env.local 已在 .gitignore 中）
# 3) 安装依赖（首次）
npm install
# 4) 启动
npm run dev
```

`.gitignore` 已忽略 `.env*`（保留 `.env.example`）、`.next`、`node_modules` 等；**不要把 `.env.local` 提交进仓库**。

---

## 5. 域名与 Auth Redirect URL

1. Vercel → Settings → Domains：添加 `app.<域名>` 或 `training.<域名>`，按提示配置 DNS。
2. 将 `NEXT_PUBLIC_APP_URL` 改为 `https://<域名>`（Vercel 生产变量），重新部署。
3. Supabase → Authentication → URL Configuration：
   - Site URL：`https://<域名>`
   - Redirect URLs：`https://<域名>/reset-password`（**必须**，否则重置邮件回跳失败）
   - 开发环境额外加：`http://localhost:3000/reset-password`
4. 如启用邮箱确认：确认邮件模板中的 `{{ .ConfirmationURL }}` 会使用 Site URL，需与域名一致。

---

## 6. 备份与回滚

### 6.1 上线前备份

1. Supabase Dashboard → Database → Backups：确认**每日备份**存在，记录最近一次备份时间点。
2. 生产建议开启 **PITR（Point-in-Time Recovery）**（Pro 计划附加能力）；若未开启，需接受"只能恢复到最近每日备份"。
3. 关键表额外导出（可选，落到安全位置）：

```powershell
# <DB_URL> 从 Dashboard → Database → Connection string 获取（含密码，勿入仓库）
pg_dump "<DB_URL>" --schema=public --schema=training --format=custom --file="backup_$(Get-Date -Format yyyyMMdd_HHmm).dump"
```

4. 记录：迁移编号区间、备份时间点、执行人、变更窗口（建议 22:00–23:00 Asia/Shanghai）。

### 6.2 回滚策略

| 场景 | 处理 |
|---|---|
| 迁移脚本中途报错 | Supabase CLI 按文件事务执行，失败文件自动回滚；修复后重跑 `npx supabase db push` |
| 迁移成功但逻辑错误 | **Forward-fix**：新增迁移修正；紧急情况用 PITR 恢复到迁移前时间点（会丢失窗口内新数据，需评估） |
| RLS 配置错误导致越权 | 立即新增迁移收紧策略；用 `audit_logs` 排查是否已被越权访问 |
| 数据误删 | PITR/每日备份恢复；每阶段末做一次恢复演练并记录耗时 |
| 应用故障 | Vercel → Deployments → 选择上一个正常版本 **Promote to Production**（不回滚数据库） |

**硬性禁止**：生产库不得执行 `DROP DATABASE`、`DROP SCHEMA public CASCADE`、手改 `auth.users`；`DROP TABLE` 必须单独立项并书面确认（`scripts/verify-db.mjs` 也会静态拦截迁移中的这些语句）。

---

## 7. 上线检查清单

### 7.1 数据库

- [ ] `npx supabase db push` 成功，`supabase/migrations` 全部 **49 个**文件已应用（以 `supabase migration list` 核对）
- [ ] Exposed schemas = `public, training`；`app_private` 未暴露
- [ ] §3.3 四条自检 SQL 返回预期值（无未开 RLS 表、definer 函数均有 search_path、anon 无 app_private 权限、参考数据 8/21 条）
- [ ] 首个 `platform_admin` 已 bootstrap（§2.6），并验证 `/admin` 可访问
- [ ] `npm run test:db` 结果已记录（见 `docs/TEST_REPORT.md`：本快照 49 迁移 / 57 断言 / 14 结构断言 PASS；真实库仍需按 `docs/RLS_SECURITY.md` §8.3 补测 Storage 与多角色）

### 7.2 Auth / Storage

- [ ] Site URL / Redirect URLs 指向生产域名与 `/reset-password`
- [ ] SMTP 发信成功（注册确认 / 密码重置各测一次）
- [ ] 4 个 bucket 存在，权限符合 `docs/API_REFERENCE.md` §5
- [ ] 提交凭证 bucket 为**私有**，前端使用签名 URL

### 7.3 应用（Vercel）

- [ ] 4 个环境变量已配置；`service_role` 未出现在任何 `NEXT_PUBLIC_*`
- [ ] `npm run build` 在生产环境变量下成功（本地无凭据构建通过，见 `docs/TEST_REPORT.md`）
- [ ] 域名生效、HTTPS 正常
- [ ] `GET https://<域名>/api/health` 返回 `status: "ok"`、`database: "up"`（未配置凭据时为 `degraded/unconfigured`）
- [ ] 冒烟：注册 → 登录 → 创建机构 → 建班 → 邀请学生 → 建任务 → 学生登记 → 教练审核 → 查看统计
- [ ] 越权冒烟：机构 A 用户访问 `/org/<机构B>` → 404；学生访问 `/coach/*` → 无权限页
- [ ] 日志/错误监控（Sentry 等）按 Phase 5 计划接入（当前未接入）

### 7.4 变更记录

- [ ] 迁移编号、执行人、时间、结果、异常写入变更记录（建议 `docs/development/change-log.md`，当前仓库尚无该文件）
- [ ] 备份时间点与 PITR 状态已记录

---

## 8. 常见部署问题

| 症状 | 原因 | 处理 |
|---|---|---|
| 前端查询 `training.*` 返回 404 / `PGRST106` | `training` 未加入 Exposed schemas | Dashboard → API → Exposed schemas 添加 `training` |
| 登录后所有页面 500 / 跳登录 | Vercel 缺 `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` | 配置环境变量并重新部署 |
| 注册报「缺少 Supabase 环境变量」 | 同上（`lib/env.ts` 抛出中文提示） | 同上 |
| 密码重置邮件回跳 404 | Supabase Redirect URLs 未包含 `/reset-password` | 补配 Redirect URL；确认 `NEXT_PUBLIC_APP_URL` 正确 |
| `supabase db push` 报 `permission denied for schema` | 迁移在托管库以非预期角色执行 / 手工改过权限 | 用 Dashboard SQL Editor 以 `postgres` 检查；不要在生产手工 `grant all` |
| 迁移在 `0012/0110/0403` 的 storage 块跳过 | 非 Supabase 环境（PGlite/裸 PG）无 `storage` schema | 属预期行为；真实 Supabase 会自动执行 |
| `next build` 报 "Another next build process is already running" | 同时运行了两次构建 | 等待前一个构建结束再重试 |
| 页面访问数据库时报「表不存在」 | 迁移未执行/未 push 到该环境 | 执行 `npx supabase db push` 并核对 `migration list` |

---

*文档版本 2026-12-12 · 对应仓库快照。*
