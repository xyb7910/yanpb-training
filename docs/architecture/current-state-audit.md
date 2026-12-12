# 当前状态审计报告（PHASE 0）

> 项目：Yanpb Training Hub — Competitive Programming Training Platform
> 文档版本：v1.0-audit　|　审计日期：2026-12-12　|　阶段：PHASE 0
> 审计执行：DSH 主控代理（lead）　|　审计对象：本机开发环境、代码资产、数据库资产、身份资产
> 结论：**零存量基线（Greenfield Baseline）** — 本机与用户确认均不存在可交付的 Yanpb Algo Academy 代码、数据库与 Supabase 项目。

---

## 0. 结论摘要（TL;DR）

| 审计项 | 结果 | 证据强度 |
|---|---|---|
| 现有 Academy 代码仓库 | **不存在** | 全盘扫描 + 用户确认 |
| 现有数据库 / Migration | **不存在**（无 `supabase/` 目录、无 SQL 迁移、无 `.env`） | 全盘扫描 |
| 现有 Supabase 项目与凭据 | **不存在**（无 CLI 登录、无 Project URL/Key） | 全盘扫描 + 工具探测 |
| 现有认证 / RLS / Edge Functions | **不存在** | 全盘扫描 |
| 现有部署配置 | **不存在**（Vercel CLI 已装但未登录） | 工具探测 |
| 可复用组件 / 设计资产 | **不存在**（仅有与本产品无关的两个静态项目） | 资产盘点 |
| 目标工作区 | `C:\Users\Hetao\Desktop\题单` 为空目录，可作为 monorepo 根 | 目录扫描 |

**对总控 Prompt 的直接冲击**：Prompt PART 2 假定存在 Academy 并可复用 `profiles` / `staff_roles` / `organizations` 等表。该前提不成立。
因此本阶段把"复用既有实现"改写为两条等效约束：

1. **兼容契约（Compatibility Contract）**：即使现在从零建库，`public` schema 的身份/机构/班级底座也必须按"未来 Academy 可直接接入同一 Supabase 项目"的形态设计（详见 `target-architecture.md` §15、ADR-001/002）。
2. **不做假审计**：本文档不虚构任何存量表结构；`existing-schema.md` 中被审计层如实记录为"待新建"，目标规格明确标注为设计规格而非既成事实。

风险等级：**中**（可通过上述契约与分阶段实施消化；不构成项目终止条件）。

---

## 1. 审计范围与方法

### 1.1 扫描范围

| 位置 | 深度 | 目的 |
|---|---|---|
| `C:\Users\Hetao\Desktop\题单`（会话工作区） | 全量 | 目标目录是否已有代码 |
| `C:\Users\Hetao\Desktop` | 5 层 | 本地项目候选 |
| `C:\Users\Hetao\Downloads` | 5 层 | 压缩包/离线交付物候选 |
| `C:\Users\Hetao\Documents`、`OneDrive`、`WorkBuddy`、`~/.workbuddy` | 4–5 层 | 历史 AI 工作区与笔记 |
| `C:\Users\Hetao\Documents\deepseek-harness`（DSH checkout） | 全量 | 排除误放在工具目录中的项目 |
| 根目录旁路：`C:\E14`、`C:\hetao`、`C:\hetao-teacher`、`C:\insolu`、`C:\HTXA`、`C:\temp`、`C:\tmp`、`C:\baidunetdiskdownload`、`C:\FilePackage` | 1 层 | 排除他处项目根 |

### 1.2 判断规则

满足以下**任一**特征的目标视为 Academy 候选，然后逐个人工核实：

- `package.json` 依赖含 `vite` + `react` + `@supabase/supabase-js`；
- 存在 `supabase/migrations/*.sql`、`supabase/config.toml` 或 `supabase/functions/`；
- 存在含 `SUPABASE_URL` / `SUPABASE_ANON_KEY` 的 `.env*`；
- 源码或 SQL 中出现 `profiles` / `staff_roles` / `organization_members` / `class_members` / `lesson_progress` / `training_sets` 等标识。

### 1.3 采用的检索手段（可复现）

```powershell
# 1) 空工作区确认
Get-ChildItem -Force C:\Users\Hetao\Desktop\题单

# 2) 含 supabase 依赖的 package.json
Get-ChildItem C:\Users\Hetao\Desktop,C:\Users\Hetao\Downloads,C:\Users\Hetao\Documents `
  -Recurse -Depth 3 -Filter package.json -File |
  Where-Object FullName -notmatch 'node_modules' |
  Where-Object { (Get-Content $_.FullName) -match 'supabase' }

# 3) Academy schema 标识全文检索（排除 node_modules/.git）
Get-ChildItem <同上根目录> -Recurse -Depth 5 -File |
  Where-Object { $_.Length -lt 2000000 -and $_.Extension -match '\.(sql|ts|tsx|js|json|md|toml|env|example)$' } |
  Select-String 'staff_roles|lesson_progress|organization_members|training_sets|Algo Academy'

# 4) 所有 .env 文件清单
Get-ChildItem <同上根目录> -Recurse -Depth 5 -File -Force |
  Where-Object Name -like '.env*'

# 5) CLI / 运行时探测
node -v; npm -v; git --version
vercel whoami      # 结果：Logged out
Get-Command supabase, gh, pnpm   # 结果：均未安装
npm ping           # 结果：PONG（registry 可达）
```

### 1.4 扫描结果（关键命中）

| 命中 | 判定 | 理由 |
|---|---|---|
| `Yanpb Training Hub — SaaS 级产品开发总控 Prompt.txt` | 非代码 | 本次任务的需求来源 |
| `Desktop\Algo_carton` | **排除** | Vite + React 19 + TS 的 AI Studio 教学可视化站（"算法排序与高精度可视化教学网"），依赖无 `@supabase/supabase-js`，无 migrations；远端为 `git@github.com:xyb7910/Algo_carton.git`，仅 1 个提交 |
| `Desktop\StarQuest-2.0.5` | **排除** | 原生 JS "星愿计划"投稿墙，自带 `supabase/schema.sql`，但表为 `dreams` / `dream_owner_tokens` / `audit_logs`，与本产品身份/机构/题单模型无交集；且 README 明确"云模式未联调" |
| `WorkBuddy\2026-05-23-*\oi-frontend` | **排除** | Vue 3 + Vite 的"信奥赛学习规划"静态知识站，无后端、无 Supabase |
| `Desktop\vjudge`、`OJ中间结果处理器`、`个人讲解sso`、各类 PDF/视频/zip | **排除** | 教学材料与效率脚本，非 SaaS 工程 |
| `Downloads\Yanpb算法模板*`、`layered-graph-lecture.md` 等 | **排除** | 教学内容资产，后续可作题单/教材数据来源，但不是代码基线 |

---

## 2. 环境事实（已实测）

| 项 | 实测值 | 对项目的影响 |
|---|---|---|
| OS | Windows 11（PowerShell 5.1 默认） | 脚本/命令需兼容 pwsh 与 Windows 路径 |
| Node.js | `v24.15.0` | 满足 Next.js 运行要求 |
| npm | `11.12.1` | monorepo 采用 npm workspaces（无需额外安装 pnpm） |
| pnpm | 未安装 | 不采用 pnpm workspace，避免引入额外前置依赖 |
| git | 可用 | 需要 `git init` 初始化新仓库 |
| Git 身份 | `xyb7910~` / `11374341+xyb7910@user.noreply.gitee.com` | 提交身份可用 |
| GitHub SSH | `~/.ssh/id_ed25519` 存在，`Algo_carton` 远端为 GitHub | 私有仓库具备克隆条件（Academy 无仓库，此能力暂不使用） |
| Gitee | 账号 `xyb7910`，公开仓库仅 `algo_cpp` 等 | 无 Academy 公开仓库 |
| Supabase CLI | 未安装 | Phase 1 需 `npm i -g supabase` 或 `npx supabase` |
| gh CLI | 未安装 | 不依赖 GitHub API 自动化 |
| Vercel CLI | `68.6.0` 已安装，**未登录** | Phase 5 部署前需登录或提供 Token |
| 网络 | npm registry PONG 1260ms；web_fetch 可访问外网 | 依赖安装可行 |
| Docker | 未验证 | 本地 Supabase（`supabase start`）依赖 Docker；若不可用则走"远程 dev 项目"路线 |

> 待验证：Docker Desktop 是否安装（影响本地 Postgres/pgTAP 执行方式）。Phase 1 开始前用 `docker version` 确认；不可用时改用远程 dev Supabase 项目 + SQL 测试。

---

## 3. 已有功能清单（存量能力盘点）

由于不存在 Academy 工程，本节的"已有功能"指**本机可复用的非代码资产**，用于后续题库/教材/导入器的数据来源与设计参考：

| 资产 | 类型 | 可复用点 | 复用方式 |
|---|---|---|---|
| `Downloads\Yanpb算法模板.md/.pdf/.docx`、`算法模板.pdf` | 教学内容 | 知识点/难度体系、教材素材 | 作为 `tags`/`problems` 的初始种子与 Phase 2 批量导入样本 |
| `Downloads\layered-graph-lecture.md`、`分层图与状态扩展最短路_学习讲义.md` | 教学讲义 | 题单分组与"专项训练"模板样式 | Phase 2 题单编辑器样例数据（人工确认后入库） |
| `Downloads\2026年9月_GESP_1-8级同类型强化题单.xlsx`、`vjudge-workbook-template.xlsx/.csv` | 结构化题单 | 题单/题目字段映射参考 | 设计 CSV 导入字段与去重规则 |
| `Desktop\vjudge\vjudge-workbook-bulk-add.user.js` | 用户脚本 | 题目批量采集的自动化先例 | 借鉴 URL 批量导入交互，不直接复用 |
| `Desktop\OJ中间结果处理器\oj_processor.py` + `教学数据看板.html` | 脚本 + 看板 | 成绩/完成率统计口径与可视化 | Phase 5 训练分析指标的参考口径 |
| `Desktop\StarQuest-2.0.5\supabase\schema.sql` | 安全设计样例 | 匿名投稿 + 只追加审计 + 教练 RPC 的写法 | 仅作 RLS/SECURITY DEFINER 风格参考，**不得复制其表结构** |
| 本机 Vercel / GitHub / Gitee 账号 | 账号资产 | 部署与代码托管通道 | Phase 5 使用 |

**结论**：功能层面同样不存在"Academy 已有功能"可供迁移；本次交付按 Prompt PART 9 的全量功能清单从零建设。

---

## 4. 数据库差异清单（审计层）

| Prompt PART 3.2 列出的表 | 实际状态 | 差异处理 |
|---|---|---|
| `public.profiles` / `platform_roles` / `organizations` / `organization_members` / `classes` / `class_members` / `invites` | **未存在** | 作为 Phase 1 基线新建，同时承担"未来 Academy 接入点"角色 |
| `training.*`（24 张） | **未存在** | Phase 2–4 按迁移序列新建 |
| `app_private.*`（安全函数/RPC） | **未存在** | 随各阶段迁移一同新建 |
| Academy 侧 `staff_roles` / `courses` / `chapters` / `lessons` / `lesson_progress` | **未存在** | 不建、不删；在兼容契约中声明"Academy 自有，Training Hub 不写"，详见 `existing-schema.md` §10 |
| 实际 migration 版本号 / 历史 | **不存在** | 从 `0001` 开始独立编号，无历史冲突 |

差异清单的完整字段级规格见 `docs/database/existing-schema.md` §4–§6。

---

## 5. 身份认证兼容方案（审计层结论）

因不存在既有身份系统，本方案 = **面向未来的单点身份契约**，核心 5 条：

1. 全平台唯一用户表为 Supabase `auth.users`；业务侧唯一映射表为 `public.profiles`（`id uuid PK references auth.users(id) on delete cascade`），任何应用不得自建第二套用户表。
2. `public.staff_roles` 类"平台级岗位"与 `platform_roles` 合并为单一 `platform_roles`（`platform_admin` / `support`），**不进入 JWT claims**，一律由数据库函数读取判定。
3. 机构角色只存 `organization_members.role`，班级角色只存 `class_members.role`；**注册请求永远不能直接写入以上任何角色字段**，角色变更只能经 SECURITY DEFINER RPC 且写审计。
4. 注册路径：Auth 注册 → 触发器创建空 `profiles`（无角色）→ 通过"邀请码兑换 RPC"或"创建机构 RPC"获得首个角色。
5. 若未来 Academy 以同一 Supabase 项目接入，它直接复用 `profiles` / `organizations` / `classes`，禁止按邮箱跨项目合并用户（Prompt 硬性要求）；本项目通过 ADR-001 冻结该契约。

详细字段与 RLS 影响见 `target-architecture.md` §7、`permission-matrix.md` §3。

---

## 6. 缺口与阻塞清单

| ID | 缺口 | 影响 | 解除条件 | 需要谁 |
|---|---|---|---|---|
| G-01 | 无 Supabase 项目（URL/ref/anon key/service_role） | 阻断 Phase 1 数据库与联调 | 你在 Supabase 创建 dev 项目并提供凭据（见 §8 步骤） | 你 |
| G-02 | 无数据库连接串 / 无 CLI 登录 | 阻断 migration 应用与 pgTAP | 提供 DB 密码 + 连接串，或 `supabase login` 的 Access Token | 你 |
| G-03 | Docker 未验证 | 影响本地起库跑 RLS 测试 | `docker version` 可跑则用本地；否则用远程 dev 库 | 环境 |
| G-04 | 无 Vercel 登录/Token | 阻断 Phase 5 部署 | `vercel login` 或提供 Token | 你 |
| G-05 | 无产品域名与邮件服务（SMTP） | Auth 注册确认/邀请邮件不可用 | 开发期先关闭邮箱确认；生产前接入 SMTP（Resend/SES/腾讯企业邮） | 你 |
| G-06 | OJ 域名白名单未定 | 影响 URL 识别与 SSRF 防护 | 确认：Luogu / Codeforces / AtCoder / 洛谷国际站 / 自建 OJ 域名清单 | 你 |
| G-07 | 公开市场许可协议文本、审核责任人未定 | 影响 public 题单发布流程 | 确认许可枚举（如 CC-BY-NC-SA / All Rights Reserved）与审核人 | 你 |
| G-08 | 计费/机构额度策略未定（`pricing` 页） | 影响 Phase 5 额度接口形态 | 先做"额度接口预留"，定价文案后置 | 你 |
| G-09 | 通知渠道未定（站内/邮件/企微） | 影响 Phase 3 通知实现范围 | 首版建议仅站内 + 邮件 | 你 |
| G-10 | 生产数据备份策略与 RPO/RTO 未定 | 影响 Phase 5 上线标准 | 建议 Supabase Pro + PITR，RPO≤15min | 你 |
| G-11 | 时区/语言策略 | 影响日历、截止时间展示 | 默认 `Asia/Shanghai` + 中文界面 | 已默认，待确认 |
| G-12 | 平台管理员初始账号（bootstrap） | 无管理员则无法审核市场 | 用 `seed.sql`/一次性 RPC 指定首个 `platform_admin`，不走注册接口 | 你 + 我方 |

**G-01 / G-02 是唯一硬阻塞**，其余可在 Phase 1 起步后并行确认。

---

## 7. 已确认的产品决策（来自总控 Prompt，不再重议）

多租户 SaaS；自用并向其他机构开放注册；多机构/多教练/多班级；题单团队共享 + 公开市场；与 Academy 统一 Supabase Auth；学生外部 OJ 做题后登记；日常/专项/集训/模拟赛四类训练；Next.js + TS + Supabase + PostgreSQL + Storage + Vercel；RBAC + RLS。

本次（2026-12-12）新增确认：

- **D-01 存量基线**：按"无存量系统"处理，不虚构 Academy 代码与数据库。
- **D-02 工作区**：`C:\Users\Hetao\Desktop\题单` 作为 `yanpb-platform` monorepo 根目录。
- **D-03 本轮范围**：只交付 PHASE 0 审计报告 + 6 份技术方案文档；经你确认后才进入 Phase 1 编码。
- **D-04 数据库**：需先由你创建开发用 Supabase 项目（或授权我用你的账号创建），本阶段不创建、不迁移。

---

## 8. 需要你提供的最小输入（解除 G-01/G-02）

登录 [supabase.com](https://supabase.com/dashboard) 新建项目（建议 Region：`ap-southeast-1` 新加坡 或 `ap-northeast-1` 东京；名称建议 `yanpb-training-dev`），创建后提供：

1. `Project URL`（`https://<ref>.supabase.co`）
2. `anon`（publishable）key
3. `service_role` key（**只在服务端使用**，我会写入 `.env.local` 并加入 `.gitignore`，绝不进前端）
4. 数据库连接串（`Database → Connect → URI`，含密码；或单独给 DB 密码）
5. 可选：`supabase login` 的 Personal Access Token（用于 CLI 迁移）

同时建议在 `Authentication → Providers` 中：开发阶段关闭 `Confirm email`，保留 Email 登录；生产阶段再开启并接入 SMTP。

---

## 9. PHASE 0 验收自检（对应总控 Prompt 的 4 条验收）

| 验收点 | 状态 | 依据 |
|---|---|---|
| 明确哪些表已经存在 | ✅ 已完成 | §4：全部不存在（0 张存量表） |
| 明确哪些表需要扩展 | ✅ 已完成 | §4：无扩展对象；Academy 预留表策略见 `existing-schema.md` §10 |
| 明确哪些表需要新增 | ✅ 已完成 | §4 + `existing-schema.md` §4–§6：public 7 + training 24 + app_private 函数集 |
| 确认两个产品是否使用同一 Supabase 项目 | ✅ 结论：当前均无项目；契约要求未来共用同一项目 | §5 + ADR-001 |
| 不破坏现有用户和教材数据 | ✅ 无可破坏对象 | 本阶段未执行任何数据库操作 |

**阶段门（Gate 0）**：本报告 + 6 份文档经你评审确认后，方可进入 Phase 1。Phase 1 开始前需要 G-01/G-02 已解除。

---

## 10. 本轮交付物索引

| 提交要求（Prompt PART 10） | 对应文档 |
|---|---|
| 1. 当前项目架构分析 | 本文件 §2–§3；`target-architecture.md` |
| 2. 已有功能清单 | 本文件 §3 |
| 3. 数据库差异清单 | 本文件 §4；`existing-schema.md` §4–§10 |
| 4. 身份认证兼容方案 | 本文件 §5；`target-architecture.md` §7、§15 |
| 5. RLS 风险分析 | `security/permission-matrix.md` §7–§8 |
| 6. 数据迁移方案 | `database/migration-plan.md` |
| 7. Phase 1 具体实施计划 | `development/roadmap.md`（Phase 1 章节）；`architecture/phase0-report.md` |
