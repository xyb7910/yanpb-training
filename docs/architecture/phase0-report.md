# PHASE 0 阶段报告（提交件）

> 项目：Yanpb Training Hub　|　阶段：PHASE 0 — 项目审计与技术方案确认
> 日期：2026-12-12　|　状态：**待你验收（Gate 0）**
> 本轮范围：只交付审计报告 + 技术方案文档；未写业务代码、未建数据库、未部署、未接触任何生产资源。

---

## 1. 一句话结论

本机**不存在** Yanpb Algo Academy 的代码、数据库与 Supabase 项目（全盘扫描 + 你确认），因此本轮以"**零存量基线**"执行 PHASE 0：把 Prompt 中"复用既有系统"的要求改写为"**面向未来的单一身份/租户兼容契约**"，并冻结了数据库、RLS、迁移与实施计划。当前唯一硬阻塞是 **Supabase 项目与凭据**（G-01/G-02）。

---

## 2. 本轮产出清单

```text
C:\Users\Hetao\Desktop\题单\
├─ README.md
└─ docs\
   ├─ architecture\
   │  ├─ current-state-audit.md   ← 审计报告（环境/资产/缺口/决策）
   │  ├─ target-architecture.md   ← 目标架构 + 12 条 ADR + Academy 兼容契约
   │  └─ phase0-report.md         ← 本文件
   ├─ database\
   │  ├─ existing-schema.md       ← 存量结论 + 7+24 张目标表字段规格 + 索引 + 种子
   │  └─ migration-plan.md        ← 0001–0405 迁移序列 + Runbook + 回滚 + 风险
   ├─ security\
   │  └─ permission-matrix.md     ← 三层角色矩阵 + RLS 函数/策略 + 16 项安全测试
   └─ development\
      └─ roadmap.md               ← 6 阶段计划 + Gate + Phase 1 任务分解 + 里程碑
```

---

## 3. 按 Prompt PART 10 的 7 项提交要求逐条答复

### 3.1 当前项目架构分析

- **现状**：无应用代码。工作区 `C:\Users\Hetao\Desktop\题单` 为空；本机仅有与本产品无关的 `Algo_carton`（React 教学可视化）、`StarQuest-2.0.5`（原生 JS 星愿墙，自带另一套 Supabase schema）、WorkBuddy 历史 Vue 静态站。
- **工具链**：Node 24.15.0、npm 11.12.1、git 可用；无 pnpm / Supabase CLI / gh；Vercel CLI 已装未登录；npm 网络可达。
- **目标架构**：单 Next.js 应用（App Router + TS strict + Tailwind + shadcn/ui）+ npm workspaces monorepo；Supabase 单项目、三 schema（`public` / `training` / `app_private`）；模块化单体，权限最终由 RLS/RPC 裁决。
- 详见 `target-architecture.md` §1–§6、§14（ADR-001…012）。

### 3.2 已有功能清单

- 存量功能：**无**可迁移功能。
- 可复用**非代码资产**：Yanpb 算法模板/讲义（知识点与题单种子）、GESP 强化题单 xlsx、vjudge 批量脚本、OJ 中间结果处理器（统计口径参考）、StarQuest 的 RLS 写法参考。
- 详见 `current-state-audit.md` §3。

### 3.3 数据库差异清单

- 存量表：**0 张**（无 Supabase 项目、无 migrations、无 `.env`）。
- 目标：`public` 7 张 + `training` 24 张 + `app_private` 函数集；与 Prompt 表名完全一致，不新增重名表。
- Academy 预留表（`courses`/`chapters`/`lessons`/`lesson_progress` 等）**不创建**，未来由 Academy 拥有，只读引用。
- 详见 `existing-schema.md` §1–§10。

### 3.4 身份认证兼容方案

5 条契约：① 唯一用户表 `auth.users` + 唯一映射 `public.profiles`；② 平台角色独立表、不进 JWT；③ 机构/班级角色分表存放；④ 注册零角色，授权只走"创建机构 RPC"或"邀请码兑换 RPC"；⑤ 未来 Academy 共用同一 Supabase 项目，禁止按邮箱跨项目合并用户。
详见 `current-state-audit.md` §5、`target-architecture.md` §7/§15、ADR-001/002。

### 3.5 RLS 风险分析

已识别 14 类风险（递归、`search_path`、schema 暴露漏配 GRANT、学生伪造 AC、已发布版本被改、市场泄露、多班重复分配、`service_role` 误用、Storage 越权、平台管理员缺审计、策略性能等），并给出 16 项可执行安全测试（T-01–T-16）。
详见 `permission-matrix.md` §7–§8。

### 3.6 数据迁移方案

- 本次**无需身份/数据迁移**（无存量）。
- 未来 Academy 接入触发条件与 5 步兼容流程已明确：字段差集审计 → 只加不删 → 身份体系不一致则**停止实施并提交方案** → 不同项目则**停止数据库实施** → 禁止邮箱自动合并。
- 迁移工程：`0001–0014`（P1）、`0100–0110`（P2）、`0200–0209`（P3）、`0300–0303`（P4）、`0400–0405`（P5）；Forward-only、生产人工执行、备份 + PITR 回滚、DoD 6 条。
- 详见 `migration-plan.md`。

### 3.7 Phase 1 具体实施计划

12 项任务（脚手架 → 工程规范 → Supabase 接入 → 迁移 → RLS/RPC → 认证页 → 机构 → 成员 → 班级 → 邀请码 → 类型/服务层 → 测试文档），含前置依赖、验收清单、风险对策。
详见 `roadmap.md` §3。

---

## 4. 关键决策（需你确认）

| ID | 决策 | 默认建议 | 状态 |
|---|---|---|---|
| D-01 | 存量基线按"无系统"处理 | 采纳 | ✅ 已确认 |
| D-02 | 工作区 = `C:\Users\Hetao\Desktop\题单` | 采纳 | ✅ 已确认 |
| D-03 | 本轮只交文档、不写代码 | 采纳 | ✅ 已确认 |
| D-04 | 先由你创建 Supabase dev 项目 | 采纳 | ✅ 已确认，待执行 |
| D-05 | 包管理：npm workspaces（非 pnpm） | 采纳（本机无 pnpm） | ⏳ 待确认 |
| D-06 | 前端：Next.js App Router + Tailwind v4 + shadcn/ui | 采纳（Prompt 指定方向） | ⏳ 待确认 |
| D-07 | 三 schema 暴露策略：`public`+`training` 暴露、`app_private` 不暴露 | 采纳 | ⏳ 待确认 |
| D-08 | 角色实时查库，不进 JWT | 采纳 | ⏳ 待确认 |
| D-09 | staging 独立 Supabase 项目 | 建议采纳 | ⏳ 待确认 |
| D-10 | 开发期关闭邮箱确认，P3 前接 SMTP | 建议采纳 | ⏳ 待确认 |
| D-11 | 市场默认隐藏机构名 | 建议采纳 | ⏳ 待确认 |
| D-12 | 逾期可登记但不计入"按时完成率" | 建议采纳 | ⏳ 待确认 |

---

## 5. 硬阻塞与所需输入

| 编号 | 事项 | 需要你做什么 |
|---|---|---|
| G-01 | Supabase dev 项目 | 创建项目（建议区域 `ap-southeast-1`，名 `yanpb-training-dev`），提供 URL + anon key + service_role key |
| G-02 | 数据库访问 | 提供 `Database → Connect → URI`（含密码）或 Supabase Access Token |
| G-03 | Docker / 远程路线 | 确认本机是否可 `docker version`；不可则走远程 dev 库 + SQL 断言 |
| G-13 | 平台管理员邮箱 | 提供首个 `platform_admin` 的邮箱（bootstrap 用，不走注册接口） |
| G-06 | OJ 域名白名单 | 确认 Luogu/Codeforces/AtCoder/自建 OJ 允许域名 |
| G-05 | 邮件策略 | 确认开发期关闭邮箱确认；生产前提供 SMTP |

> 上述凭据请通过**安全渠道**（如直接在 Supabase Dashboard 复制、或本机写入 `.env.local`）提供；`service_role` 不得出现在任何前端变量或聊天公开记录中。

---

## 6. PHASE 0 验收自检

| Prompt 验收项 | 结论 | 证据 |
|---|---|---|
| 明确哪些表已经存在 | ✅ 0 张 | `existing-schema.md` §1 |
| 明确哪些表需要扩展 | ✅ 无扩展对象；Academy 预留表策略明确 | `existing-schema.md` §10 |
| 明确哪些表需要新增 | ✅ 7 + 24 + 函数集 | `existing-schema.md` §4–§6 |
| 确认两产品是否同一 Supabase 项目 | ✅ 当前均无；契约要求未来共用 | `target-architecture.md` §15 |
| 不破坏现有用户和教材数据 | ✅ 无此类数据，且本阶段零数据库操作 | `current-state-audit.md` §3 |

**Gate 0 结论：本报告及配套 6 份文档满足 PHASE 0 的输出要求；等待你验收并解除 G-01/G-02 后，进入 PHASE 1。**

---

## 7. 下一步建议

1. 你通读本文件 + `current-state-audit.md`（其余文档可按需抽查）；
2. 回复 §4 的 D-05…D-12 是否采纳默认建议，以及 §5 的 G-01/G-02/G-13/G-06/G-05；
3. 你创建 Supabase 项目后，我方立即解锁 Phase 1 任务 1–3（脚手架，可先行），随后接库执行迁移与 RLS 验证；
4. 每阶段结束按 `roadmap.md` §2 的 Gate 机制提交阶段报告，等待验收后再进入下一阶段。
