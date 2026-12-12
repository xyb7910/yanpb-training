# 数据库迁移方案（Migration Plan）

> 项目：Yanpb Training Hub　|　文档版本：v1.0　|　阶段：PHASE 0 设计规格
> 前置：本机无存量数据库（见 `existing-schema.md` §1）。本方案从 `0001` 起全新建库，无历史迁移需要兼容。
> 硬性约束（来自总控 Prompt）：版本化 SQL、禁止未批准的 DROP TABLE、禁止直接改生产数据、所有业务表开启 RLS、安全测试通过才能上生产。

---

## 1. 迁移原则

| # | 原则 | 落地 |
|---|---|---|
| M1 | 迁移文件**只增不改** | 已合并到 `main` 的迁移文件不得修改；修正用新迁移 |
| M2 | Forward-only | 不写 `down` 迁移；失败用"新迁移修复"或 PITR 恢复（见 §7） |
| M3 | 幂等/可重放 | 使用 `if not exists` / `create or replace`（函数）；数据迁移带条件判断 |
| M4 | 每个迁移自包含且可单独 review | 一个文件一个主题；RLS 与表结构分文件，便于审查 |
| M5 | 不触碰系统表 | 不修改 `auth.*`（除官方支持的触发器函数引用）、不修改 `storage.*` 结构 |
| M6 | 生产迁移人工执行 | 不经 CI 自动 push；需备份 + 审批 + 记录 |
| M7 | 类型同步 | 每次结构变更后立即 `supabase gen types` 并提交生成物 |
| M8 | 安全测试随阶段 | 每阶段 RLS 变更必须附带 pgTAP 用例，未通过不得进入下一阶段 |

---

## 2. 目录与命名规范

```text
supabase/
├─ config.toml
├─ migrations/
│  ├─ 0001_extensions.sql
│  ├─ 0002_core_helpers.sql
│  ├─ ...
│  ├─ 0100_training_problem_bank.sql
│  ├─ ...
│  ├─ 0200_training_assignments.sql
│  ├─ ...
│  ├─ 0300_training_contests.sql
│  └─ 0400_analytics_and_hardening.sql
├─ tests/
│  ├─ 0001_public_tenant_isolation.test.sql
│  ├─ 0100_problem_bank_rls.test.sql
│  ├─ 0200_assignment_flow_rls.test.sql
│  ├─ 0300_contest_rls.test.sql
│  └─ 0400_hardening.test.sql
├─ functions/            # 仅在确有需要时创建（首版预计为空）
└─ seed.sql              # 仅本地/dev；生产仅用 0108 参考数据迁移
```

编号策略：`0001–0099` 身份/租户底座；`0100–0199` 题库与题单；`0200–0299` 任务与学生执行；`0300–0399` 模拟赛；`0400–0499` 分析与加固。编号预留 100 号段，避免插队重排。

文件命名：`<编号>_<领域>_<动作>.sql`（小写下划线），如 `0207_rpc_create_assignment.sql`。

---

## 3. 迁移清单（按阶段）

### 3.1 Phase 1 — 统一身份与 SaaS 租户底座

| 迁移 | 内容 | 依赖 | 验收要点 |
|---|---|---|---|
| `0001_extensions.sql` | `pgcrypto`（gen_random_uuid）、`pg_trgm`（搜索，可选）、`citext`（邮箱/码大小写不敏感，可选）；建 `app_private` schema | — | 扩展可用；`app_private` 无任何 `anon/authenticated` 权限 |
| `0002_core_helpers.sql` | `set_updated_at()` 触发器函数；`handle_new_user()` 触发器：插入 `profiles`（仅 id/display_name，无角色）；`citext` 可选 | 0001 | 注册后自动建 profile；无角色产生 |
| `0003_public_identity.sql` | `profiles`、`platform_roles` + 约束/索引 | 0002 | 1:1 约束生效；平台角色只能受控写入 |
| `0004_public_tenancy.sql` | `organizations`、`organization_members` | 0003 | 唯一约束 `(org_id,user_id)`；slug 格式 CHECK |
| `0005_public_classes.sql` | `classes`、`class_members` | 0004 | `(org_id,code)` 唯一；成员机构一致性由 RPC 保证 |
| `0006_public_invites.sql` | `invites` + `code_hash` 唯一索引 | 0005 | 明文不落库 |
| `0007_training_audit_logs.sql` | `training` schema、`training.audit_logs` | 0004 | 只追加（策略/触发器） |
| `0008_permission_functions.sql` | `app_private` 判定函数：`is_platform_admin`、`is_support`、`is_org_member`、`has_org_role`、`is_class_member`、`can_manage_class`、`can_review_class`、`is_class_student` | 0003–0007 | 所有函数 `security definer` + `search_path=''` + `revoke` |
| `0009_rls_public.sql` | 7 张 public 表 `enable row level security` + 策略 | 0008 | 默认拒绝；跨机构查询返回 0 行 |
| `0010_rpc_org_tenant.sql` | `create_organization`、`create_invite`、`redeem_invite`、`change_member_role`、`remove_member`、`transfer_ownership` | 0008 | 事务内写审计；不得越权授予 owner/admin |
| `0011_grants_and_exposure.sql` | schema usage、表/函数 grant、`app_private` 封禁 | 0009–0010 | 仅策略匹配的表有 `select/insert/...` |
| `0012_storage_buckets_phase1.sql` | `avatars`、`org-assets` bucket + storage 策略 | 0011 | 路径前缀与机构一致；非成员不可写 |
| `0013_seed_reference_phase1.sql` | （可选）无；Phase 1 不 seed 业务数据 | — | 不产生假数据 |
| `0014_types_and_docs.sql` | 注释（`comment on`）便于生成类型文档 | 全部 | 类型生成成功 |

### 3.2 Phase 2 — 题库与题单市场

| 迁移 | 内容 | 验收要点 |
|---|---|---|
| `0100_training_problem_bank.sql` | `oj_platforms`、`problems`、`tags`、`problem_tags` | `(platform_id,external_id)` 唯一；`problems.url` 域名校验 |
| `0101_training_sets.sql` | `training_sets`、`training_set_versions`、`training_set_sections`、`training_set_items` | 版本号唯一；`published` 后不可变 |
| `0102_training_sets_market.sql` | `training_set_publications`、`training_set_favorites`、`training_set_copies` | 部分唯一索引（一题单一条在架记录） |
| `0103_perm_functions_training_sets.sql` | `can_read_training_set`、`training_set_org` 等 | 私有/团队/公开三档判定正确 |
| `0104_rls_problem_bank.sql` | 题库读策略（登录可读；`custom` 平台仅授权可写）；标签读写策略 | 匿名不可写 |
| `0105_rls_training_sets.sql` | 题单/版本/分组/题目策略 + 发布不可变触发器 | 机构 A 读不到机构 B 的 private/team |
| `0106_rls_market.sql` | publications/favorites/copies 策略 | 仅 `approved` 版本公开；收藏仅本人；复制目标必须本机构 |
| `0107_rpc_publish_set.sql` | `publish_training_set_version`（checksum + 冻结） | 重复发布拒绝；草稿可编辑 |
| `0108_rpc_copy_public_set.sql` | `copy_public_training_set` | 生成独立副本 + copies 记录 |
| `0109_reference_data.sql` | OJ 平台 8 条 + 标签初始集（**生产也执行**，属参考数据非假数据） | 应用后市场/导入可用 |
| `0110_storage_evidence.sql` | `submission-evidence` 私有 bucket 策略 | 仅提交者/授权教练可读 |

### 3.3 Phase 3 — 训练任务与学生执行

| 迁移 | 内容 | 验收要点 |
|---|---|---|
| `0200_training_assignments.sql` | `assignments` | 时间约束 CHECK；`draft/published` 状态 |
| `0201_training_assignment_snapshot.sql` | `assignment_targets`、`assignment_recipients`、`assignment_recipient_sources`、`assignment_sections`、`assignment_items` | 接收人去重唯一索引；快照字段 not null |
| `0202_training_submissions.sql` | `student_submissions`、`coach_reviews`、`student_task_progress` | 提交去重唯一；审核只追加 |
| `0203_training_notifications.sql` | `notifications` | 仅本人可读；写走 RPC/触发器 |
| `0204_perm_functions_assignments.sql` | `is_assignment_recipient`、`can_manage_assignment`、`can_review_assignment` | 班级/直接指定两路来源均覆盖 |
| `0205_rls_assignments.sql` | assignments/targets/recipients/sources/sections/items 策略 | 学生仅见自己接收的任务；教练仅见授权班级 |
| `0206_rls_submissions_reviews.sql` | submissions/reviews/progress 策略 | 学生只能写自己的申报；不能改 status/验证结果 |
| `0207_rpc_create_assignment.sql` | `create_assignment`（targets→recipients 去重→sources→items 快照→progress 初始化→通知） | 同学生多班只 1 条；items 快照完整 |
| `0208_rpc_submission_flow.sql` | `register_submission`、`review_submission`、`recalculate_progress` | 重复提交/越权审核被拒；进度重算正确 |
| `0209_rpc_notify.sql` | 批量通知 RPC（发布任务/审核结果） | 通知幂等 |

### 3.4 Phase 4 — 模拟赛

| 迁移 | 内容 | 验收要点 |
|---|---|---|
| `0300_training_contests.sql` | `contest_configs`、`contest_score_events` | 1:1 assignment；事件只追加 |
| `0301_rls_contests.sql` | 比赛配置/事件/榜单策略 | 榜单可见性按 `scoreboard_visibility` 生效 |
| `0302_contest_views.sql` | `v_contest_scoreboard`（含冻结逻辑）、`v_class_assignment_completion` | 视图 `security_invoker = true` 或走 RPC，防泄漏 |
| `0303_rpc_contest_confirm.sql` | `confirm_contest_score`、`freeze_contest` | 确认后不可再改分；审计留痕 |

### 3.5 Phase 5 — 分析与加固

| 迁移 | 内容 | 验收要点 |
|---|---|---|
| `0400_analytics_views.sql` | 学生画像、班级完成率、知识点完成度、训练日历视图 | 仅机构内可见；不跨租户聚合 |
| `0401_index_optimization.sql` | 基于 `pg_stat_statements` 的索引补充/调整 | 迁移前后执行计划对比 |
| `0402_rate_limits.sql` | `app_private.rate_limit_buckets` 表 + `consume_rate_limit()` 函数 | 敏感接口有限流；表不暴露 |
| `0403_storage_exports.sql` | `exports` bucket + 过期清理函数 | 导出文件仅本人/管理员可读 |
| `0404_audit_retention.sql` | 审计清理任务（分区或定期归档） | 不物理删审计（仅归档） |
| `0405_quota_interfaces.sql` | 机构额度接口预留（表/函数占位） | 不影响现有功能 |

---

## 4. 本地与 CI 执行流程

### 4.1 路线 A：本地 Supabase（需 Docker）

```powershell
npx supabase --version
npx supabase init                     # 若尚未 init（会生成 supabase/config.toml）
npx supabase start                    # 启动本地 PG/PostgREST/Storage/Studio
npx supabase db reset                 # 重放全部 migrations + seed.sql
npx supabase test db                  # 运行 supabase/tests/*.test.sql（pgTAP）
npx supabase gen types typescript --local > packages/database-types/src/database.types.ts
```

### 4.2 路线 B：远程 dev 项目（无 Docker 时）

```powershell
npx supabase login                                    # 或使用 SUPABASE_ACCESS_TOKEN
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push                                  # 应用 migrations 到 dev 项目
npx supabase gen types typescript --linked > packages/database-types/src/database.types.ts
# RLS 测试：用 psql 连接 dev 库执行 supabase/tests/*.test.sql（需 pgTAP 扩展，或改写为 SQL 断言脚本）
```

### 4.3 CI（GitHub Actions，Phase 1 建立）

```text
PR 流水线：lint → typecheck → unit test → supabase db start/reset → pgTAP → build
合并 main：同上 + 部署 Vercel Preview
生产发布：手动 workflow（需环境审批）→ 备份确认 → supabase db push → 冒烟测试
```

质量门：pgTAP 任一用例失败即阻断合并；`db diff` 存在未提交结构变更即阻断。

---

## 5. 环境策略

| 环境 | 数据库 | 迁移来源 | 数据 |
|---|---|---|---|
| 本地 | 本地 Supabase（Docker）或 dev 项目 | 工作目录 | seed.sql 参考数据 |
| dev | Supabase `yanpb-training-dev` | `main` 分支 | 参考数据 + 测试机构（可清空） |
| staging | Supabase `yanpb-training-staging`（建议新建，ADR-012） | 发布候选分支 | 参考数据 + 验收用测试机构 |
| 生产 | Supabase `yanpb-training-prod` | 发布 tag | 参考数据 + 真实机构 |

环境变量隔离：每个环境独立 `.env`；`SUPABASE_SERVICE_ROLE_KEY` 与 `SUPABASE_DB_URL` 只存在于对应环境（Vercel Environment Variables / 本机 `.env.local`，均加入 `.gitignore`）。

---

## 6. 生产迁移执行程序（Runbook）

1. **变更准备**：迁移 PR 通过 review + 在 staging 全量重放成功 + 安全测试报告更新。
2. **备份**：确认 Supabase 自动备份/PITR 状态；记录备份时间点；对关键表导出 `pg_dump --table=...` 至安全位置。
3. **窗口**：选择低活跃时段（建议 22:00–23:00 Asia/Shanghai），提前在状态页/群公告。
4. **执行**：`supabase db push`（或 `supabase migration up`），记录输出与迁移版本。
5. **验证**：执行 `docs/development/` 中的冒烟 SQL（关键表存在、RLS 开启、核心 RPC 可用）；抽查 1 个机构数据；核对行数。
6. **回滚判定**：出现数据不一致/RLS 失效/500 错误率上升 → 立即停止后续操作，按 §7 处理。
7. **记录**：`docs/development/change-log.md` 记录迁移编号、执行人、时间、结果、异常。

---

## 7. 回滚与灾难恢复

| 场景 | 处理 |
|---|---|
| 迁移脚本报错中断 | 迁移在事务内（Supabase CLI 默认按文件事务），失败自动回滚该文件；修复后重跑 |
| 迁移成功但逻辑错误 | 写新迁移修正（forward-fix）；紧急情况用 PITR 恢复到迁移前时间点（需确认丢失窗口内数据的影响） |
| RLS 配置错误导致越权 | 立即用新迁移收紧策略；同时排查审计日志确认是否发生越权访问 |
| 数据误删 | 从 PITR/每日备份恢复；恢复演练每阶段末执行一次并记录耗时 |
| 生产数据库不可用 | Supabase 状态页 + 支持工单；应用侧只读降级（可选） |

**硬性禁止**：任何情况下不得对生产库执行 `DROP DATABASE` / `DROP SCHEMA public CASCADE` / 手改 `auth.users`；`DROP TABLE` 必须单独立项、经你书面确认（Prompt 要求）。

---

## 8. 数据种子与参考数据

| 数据 | 方式 | 目标环境 |
|---|---|---|
| OJ 平台注册表（8 条） | `0109_reference_data.sql` 迁移（幂等 upsert） | dev/staging/prod |
| 知识点/竞赛标签初始集 | 同上 | dev/staging/prod |
| 测试机构/班级/题单 | `seed.sql`（本地）或 PSQL 脚本（dev） | 仅本地/dev |
| 平台管理员 bootstrap | 一次性 SQL（需你提供邮箱），**不进迁移** | 各环境执行一次并记录 |
| 学生/教练账号 | 通过真实邀请流程创建 | 各环境 |

原则：生产环境**不导入**任何演示数据；验收必须使用真实 Supabase + 真实身份（Prompt PART 9）。

---

## 9. 身份迁移方案

- **本次无需迁移**：不存在 Academy 数据库与用户，`profiles` 随 Phase 1 从零建立。
- **未来 Academy 接入时**（触发条件：Academy 代码与数据库真实出现）：
  1. 审计 Academy `profiles` 实际字段与 Training Hub 基线字段的差集；
  2. 生成字段映射表（Academy → 统一 profiles），只做加列/索引，不删列、不改主键；
  3. 若 Academy `profiles.id` 与 `auth.users.id` 不一致或存在独立用户体系 → **停止实施**，提交身份迁移方案待确认（Prompt PART 2 硬性要求）；
  4. 若两产品使用不同 Supabase 项目 → **停止数据库实施**，先提交"身份迁移与数据兼容方案"，不做按邮箱自动合并（Prompt 明文禁止）；
  5. 迁移脚本写入 `00xx_academy_compat.sql`，先在 staging 演练，生产前做全量备份与回滚预案。

---

## 10. 风险登记册

| ID | 风险 | 概率/影响 | 缓解 |
|---|---|---|---|
| MR-01 | RLS 策略递归（成员表自引用） | 中/高 | 判定函数用 SECURITY DEFINER + `search_path=''`；策略内不 JOIN 同表；pgTAP 覆盖 |
| MR-02 | 暴露 schema 未配 GRANT/策略 → 越权或全不可用 | 中/高 | `0011_grants_and_exposure.sql` 显式清单 + 安全测试逐表断言 |
| MR-03 | `training` schema 忘记加入 Exposed Schemas → 前端 404 | 高/中 | 部署检查清单；健康检查接口查询 `oj_platforms` |
| MR-04 | 迁移文件被后改导致环境漂移 | 中/高 | M1 原则 + CI `db diff` 检查 |
| MR-05 | 类型生成物与迁移不同步 | 中/中 | 每次迁移后同 PR 提交 types；CI 校验 |
| MR-06 | 生产直接 DROP/改数据 | 低/极高 | 禁止清单 + 生产执行需审批 + 备份 |
| MR-07 | 无 Docker 导致本地 pgTAP 无法跑 | 中/中 | 走远程 dev 项目 + SQL 断言；或 Phase 1 前安装 Docker |
| MR-08 | 迁移耗时长锁表（大表增列） | 低/中 | 新库无大数据；后续大表变更用 `add column ... default null` 分步 |
| MR-09 | 服务端误用 service_role 导致越权 | 中/高 | 代码评审规则 + grep CI 检查 `service_role` 使用点 + 审计 |
| MR-10 | 凭证泄露（DB URL / service key 进 git） | 中/极高 | `.gitignore` + pre-commit secret 扫描 + 仅 Vercel 环境变量 |

---

## 11. 待解除的阻塞项（Phase 1 开始前）

| 编号 | 阻塞 | 解除方式 | 责任方 |
|---|---|---|---|
| G-01 | 无 Supabase dev 项目 | 你创建并提供 URL/anon/service_role | 你 |
| G-02 | 无数据库凭据/CLI 登录 | 提供 DB URI 或 Access Token | 你 |
| G-03 | Docker 状态未知 | 执行 `docker version` 确认，或确认走远程 dev 路线 | 环境/你 |
| G-13 | 平台管理员邮箱未定 | 提供邮箱用于 bootstrap | 你 |
| G-06 | OJ 域名白名单未定 | 确认允许域名清单（Luogu/CF/AtCoder/自建） | 你 |

> 未解除 G-01/G-02 前，Phase 1 只能产出"可 review 的迁移 SQL + 本地静态检查"，不能声称数据库已打通或 RLS 已验证。

---

## 12. 迁移完成定义（DoD）

1. `supabase db reset`（或 dev `db push`）从零重放全部 migrations 无报错；
2. `supabase test db` 全绿，至少覆盖：跨机构隔离、跨班级隔离、学生越权、教练越权、提权尝试、公开/私有题单、文件上传越权、多班级去重；
3. `supabase gen types` 产物已提交且 `tsc` 通过；
4. 每张业务表：RLS 开启 + 策略存在 + GRANT 匹配（用 SQL 断言逐表检查）；
5. 变更记录、回滚说明、备份确认均已写入文档；
6. 阶段验收由你确认后，才允许进入下一阶段（Prompt PART 7/10 的 Gate 要求）。
