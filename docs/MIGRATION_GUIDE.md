# MIGRATION_GUIDE — 迁移与建库指南

> 文档版本 2026-12-12 · 对应仓库快照。
> 事实来源：`supabase/migrations/*.sql`（**49 个文件**）、`supabase/seed.sql`、`supabase/config.toml`、`scripts/verify-db.mjs`。
> 设计依据：`docs/database/migration-plan.md`（Phase 0 原则：Forward-only、只增不改、生产人工执行、备份 + PITR）。

---

## 1. 从零建库（三条路线）

### 路线 A：PGlite 离线重放（无需凭据 / 无需 Docker，本快照已验证）

```powershell
npm install          # 首次
npm run test:db      # = node scripts/verify-db.mjs
```

`scripts/verify-db.mjs` 会：

1. 创建 Auth 桩（`auth.users`、`auth.uid()`）与 `anon`/`authenticated`/`service_role` 角色；
2. 按文件名排序重放 `supabase/migrations/*.sql`（**49 个**）；
3. 执行结构断言（RLS 开启、只追加触发器、RPC/视图存在、`search_path`、`app_private` 封禁、迁移禁用语句检查）；
4. 逐个执行 `supabase/tests/*.sql` 断言并汇总 PASS/FAIL（结果见 `docs/TEST_REPORT.md`）。

> PGlite 基于 PostgreSQL WASM，`pgcrypto`/`pg_trgm`/`citext` 等扩展不可用，迁移已用 `do $$ ... exception $$` 包裹跳过；`storage` schema 不存在，Storage 相关迁移块自动跳过。**该路线只验证 SQL 可重放与策略结构，不替代真实 Supabase 验证。**

### 路线 B：本地 Supabase CLI（需要 Docker Desktop）

```powershell
npx supabase start            # 启动本地 PG/PostgREST/Storage/Studio（端口见 config.toml）
npx supabase db reset         # 重建库：重放 migrations + seed.sql
npx supabase test db          # 运行 supabase/tests/*.test.sql（pgTAP；需本地库支持）
npx supabase gen types typescript --local > packages/database-types/src/database.types.ts
npx supabase stop
```

`config.toml` 关键项：`[api].schemas = ["public","training"]`、`[db].major_version = 17`、
`[db.seed].sql_paths = ["./seed.sql"]`、`[auth].enable_confirmations = false`（开发期）。

### 路线 C：远程 Supabase 项目（无 Docker 时）

```powershell
npx supabase login                                        # 或设置 SUPABASE_ACCESS_TOKEN
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push                                      # 应用全部迁移
npx supabase gen types typescript --linked > packages/database-types/src/database.types.ts
```

远程库的 RLS 断言：可用 `psql "<DB_URL>" -f supabase/tests/0000_fixture.sql -f supabase/tests/0001_public_tenant_isolation.test.sql ...`
（每个测试文件自带事务/回滚；真实库执行前请确认不会污染数据），或按 `docs/RLS_SECURITY.md` §8.3 手工验证。

> 完整部署（项目创建、Exposed schema、Auth、SMTP、Vercel）见 `docs/DEPLOYMENT.md`。

---

## 2. 迁移清单（**49 个**，执行顺序 = 文件名字典序）

> 下表序号 `1–46` 为初始 46 个迁移的文档序号；后续 forward-only 追加的 3 个迁移以 `15b / 26b / 36b` 插入，
> 实际执行顺序仍由文件名字典序决定（`0016` 在 `0015` 后、`0111` 在 `0110` 后、`0210` 在 `0209` 后）。

命名规范：`<编号>_<领域>_<动作>.sql`；`0001–0099` 身份/租户，`0100–0199` 题库/题单，`0200–0299` 任务/执行，`0300–0399` 模拟赛，`0400–0499` 分析/加固。

### 2.1 Phase 1 — 身份与租户底座（0001–0016）

| # | 文件 | 内容 |
|---|---|---|
| 1 | `0001_extensions.sql` | Auth 桩（裸 PG 兜底）、角色兜底、可选扩展（pgcrypto/pg_trgm/citext，失败跳过）、建 `app_private` schema |
| 2 | `0002_core_helpers.sql` | `set_updated_at()` 触发器函数；`handle_new_user()`（注册只写 profiles，不写角色） |
| 3 | `0003_public_identity.sql` | `profiles`、`platform_roles`（唯一 user+role）；`on_auth_user_created` 触发器 |
| 4 | `0004_public_tenancy.sql` | `organizations`、`organization_members`（唯一 org+user，active 部分索引） |
| 5 | `0005_public_classes.sql` | `classes`（唯一 org+code）、`class_members`（唯一 class+user） |
| 6 | `0006_public_invites.sql` | `invites`（只存 SHA-256 + 4 位提示；scope/次数/使用上限约束） |
| 7 | `0007_training_audit_logs.sql` | 建 `training` schema；`audit_logs` 只追加 + `reject_mutation()` 触发器函数 |
| 8 | `0008_permission_functions.sql` | 身份/租户/班级判定函数 + 内部辅助（`current_user_id`/`sha256_hex`/`role_rank`/`write_audit`） |
| 9 | `0009_rls_public.sql` | 7 张 public 表 RLS + 12 条策略（角色字段无写策略） |
| 10 | `0010_rpc_org_tenant.sql` | 机构/成员/班级/邀请 RPC 10 个 + `public.is_platform_admin` / `get_my_platform_roles` |
| 11 | `0011_grants_and_exposure.sql` | schema usage、逐表 GRANT（UPDATE 列级）、`audit_logs` RLS、`pgrst.db_schemas`、`app_private` 封禁 |
| 12 | `0012_storage_buckets_phase1.sql` | `avatars`、`org-assets` bucket + 对象策略（仅 storage 存在时） |
| 13 | `0013_seed_reference_phase1.sql` | 占位（不 seed 业务数据，仅 `raise notice`） |
| 14 | `0014_types_and_docs.sql` | 表/列注释（便于类型生成与文档） |
| 15 | `0015_platform_roles_rpc.sql` | 追加 `profiles_select_platform_staff`；`grant_platform_role` / `revoke_platform_role`（受审计、禁止撤销最后一个 admin） |
| 15b | `0016_invite_revoke.sql` | **邀请码撤销授权**：列级 `grant update (revoked_at)` + RLS 策略 `invites_update_revoke`（owner/admin/coach，仅未撤销→非空 `revoked_at`）；**不新增 RPC**（应用端直接 UPDATE） |

### 2.2 Phase 2 — 题库与市场（0100–0111）

| # | 文件 | 内容 |
|---|---|---|
| 16 | `0100_training_problem_bank.sql` | `oj_platforms`、`problems`（URL 白名单触发器 `validate_problem_url`）、`tags`、`problem_tags` |
| 17 | `0101_training_sets.sql` | `training_sets`、`training_set_versions`（版本号自动分配触发器）、`sections`、`items`、延迟外键 `latest_version_id` |
| 18 | `0102_training_sets_market.sql` | `training_set_publications`（部分唯一索引：一题单一条在架/待审）、`favorites`、`copies` |
| 19 | `0103_perm_functions_training_sets.sql` | 题单可见性/管理权判定函数 6 个 |
| 20 | `0104_rls_problem_bank.sql` | 题库 RLS + 策略 + 列级 GRANT（anon 可读 problems 11 列） |
| 21 | `0105_rls_training_sets.sql` | 题单/版本/分组/题目 RLS；发布不可变触发器（版本 + 子项） |
| 22 | `0106_rls_market.sql` | 市场 RLS；上架审核触发器；`public.review_publication`；`training.list_marketplace`（匿名可调用） |
| 23 | `0107_rpc_publish_set.sql` | `training.publish_training_set_version`（checksum + 归档旧版本 + 审计） |
| 24 | `0108_rpc_copy_public_set.sql` | `training.copy_public_training_set`（独立副本 + copies 记录 + 审计） |
| 25 | `0109_reference_data.sql` | 生产参考数据：OJ 平台 8 条 + 标签 21 条（幂等 upsert） |
| 26 | `0110_storage_evidence.sql` | `submission-evidence` 私有 bucket（策略在 0209 追加） |
| 26b | `0111_section_item_insert_guard.sql` | **已发布版本子项 INSERT 守卫**：`training_set_sections`/`training_set_items` 只能写入 `draft` 版本；items 的 `section_id` 必须与 `version_id` 同版本（补 0105 只拦 UPDATE/DELETE 的缺口） |

### 2.3 Phase 3 — 任务与执行（0200–0210）

| # | 文件 | 内容 |
|---|---|---|
| 27 | `0200_training_assignments.sql` | `assignments`（状态机 + 时间 CHECK + 索引） |
| 28 | `0201_training_assignment_snapshot.sql` | `assignment_targets`（快照名 + 成员数）、`assignment_recipients`（唯一去重）、`assignment_recipient_sources`（多来源）、`assignment_sections`、`assignment_items`（题目快照） |
| 29 | `0202_training_submissions.sql` | `student_task_progress`、`student_submissions`（凭证唯一）、`coach_reviews`（只追加）+ 进度触发器函数 |
| 30 | `0203_training_notifications.sql` | `notifications` + 内部 `enqueue_notification` |
| 31 | `0204_perm_functions_assignments.sql` | 任务/审核/通知判定函数 7 个 |
| 32 | `0205_rls_assignments.sql` | 任务与快照表 RLS + 列级 GRANT |
| 33 | `0206_rls_submissions_reviews.sql` | 提交/审核/进度 RLS（客户端只授 SELECT） |
| 34 | `0207_rpc_create_assignment.sql` | `training.create_assignment(p_payload jsonb)`：targets → 接收人去重 → 来源 → 题目快照 → 进度初始化（含 idempotency_key） |
| 35 | `0208_rpc_submission_flow.sql` | `recalculate_progress`（触发器）、`register_submission`、`review_submission` |
| 36 | `0209_rpc_notify.sql` | `publish_assignment`、`close_assignment`、`mark_notification_read`；通知 RLS；`submission-evidence` 对象策略 |
| 36b | `0210_archive_assignment.sql` | **`training.archive_assignment(p_assignment_id uuid)`**：SECURITY DEFINER；`can_manage_assignment` 校验；仅 draft/closed 可归档（published 抛 22023），已归档幂等；写审计 `assignment.archived` |

### 2.4 Phase 4 — 模拟赛（0300–0303）

| # | 文件 | 内容 |
|---|---|---|
| 37 | `0300_training_contests.sql` | `contest_configs`（1:1 + 类型触发器）、`contest_score_events`（只追加） |
| 38 | `0301_rls_contests.sql` | `can_view_contest` / `is_contest_event_visible`（冻结窗口）+ RLS + 列级 GRANT |
| 39 | `0302_contest_views.sql` | `profile_display_name`；`v_contest_scoreboard`、`v_class_assignment_completion`（security_invoker） |
| 40 | `0303_rpc_contest_confirm.sql` | `confirm_contest_score`、`freeze_contest`（追加事件 + 审计） |

### 2.5 Phase 5 — 分析与加固（0400–0405）

| # | 文件 | 内容 |
|---|---|---|
| 41 | `0400_analytics_views.sql` | `v_org_assignment_overview`、`v_student_training_overview`（security_invoker） |
| 42 | `0401_index_optimization.sql` | 8 个面向真实查询模式的部分索引 |
| 43 | `0402_rate_limits.sql` | `app_private.rate_limit_buckets` + `consume_rate_limit` / `prune_rate_limits`（仅 service_role） |
| 44 | `0403_storage_exports.sql` | `exports` 私有 bucket + 对象策略 |
| 45 | `0404_audit_retention.sql` | `audit_retention_runs` + `record_audit_retention`（只统计不删除） |
| 46 | `0405_quota_interfaces.sql` | `org_quotas` + `get_org_quota` / `check_org_quota`；**最终授权收口**（service_role 全量、authenticated 仅 public/training 函数、`app_private` 保持封禁） |

> 迁移依赖是线性的（每个文件依赖前序文件）；**不要**重排或合并已发布的迁移文件。

---

## 3. 迁移约定（必须遵守）

| 原则 | 落地 |
|---|---|
| 只增不改 | 已合并到 `main` 的迁移文件不得修改；修正用新迁移（追加示例：`0015_platform_roles_rpc`、`0016_invite_revoke`、`0111_section_item_insert_guard`、`0210_archive_assignment`） |
| Forward-only | 不写 down 迁移；失败用新迁移修复或 PITR 恢复 |
| 幂等/可重放 | `create ... if not exists`、`create or replace function`、`drop policy if exists`、`on conflict do update` |
| 自包含 | 一个文件一个主题；表结构与 RLS/GRANT 分文件（Phase 1 例外：0001–0009 序列化拆分） |
| 不触碰系统表 | 不修改 `auth.*`（除触发器引用）、不修改 `storage.*` 结构（仅通过 storage API 建 bucket/策略） |
| 安全默认 | 新业务表必须 `enable row level security` + 策略 + 与策略匹配的 GRANT；`UPDATE` 优先列级授权 |
| 类型同步 | 每次结构变更后 `supabase gen types` 并同 PR 提交（当前为手写契约，需切换，见 `docs/DEPLOYMENT.md` §3.4） |
| 测试随阶段 | RLS 变更必须附 `supabase/tests/*.sql` 断言 |

---

## 4. 与 Academy 的兼容迁移（未来接入契约）

当前仓库**没有** Academy 代码/数据库（Phase 0 审计结论）。以下为将来真实接入时的步骤，**不得提前创建 Academy 领域表**。

### 4.1 触发条件

Academy 的代码/数据库真实出现，且需要与 Training Hub 共用用户/机构/班级。

### 4.2 五步流程

1. **字段差集审计**：对比 Academy `profiles` 与 `public.profiles` 字段，生成映射表；
2. **只加不删**：字段并集处理，只做加列/索引，不删列、不改主键、不重建表（契约 A-02）；
3. **身份体系检查**：若 Academy `profiles.id` 与 `auth.users.id` 不一致，或存在独立用户体系 → **停止实施**，先提交身份迁移方案并等确认；
4. **项目一致性检查**：若两产品使用不同 Supabase 项目 → **停止数据库实施**，先提交身份迁移与数据兼容方案；**禁止按邮箱自动合并用户**（契约 A-06）；
5. **迁移落地**：新增 `migrations/0009xx_academy_compat.sql`，先在 staging 全量演练，生产前全量备份 + 回滚预案，并重跑契约表（A-01 … A-06）。

### 4.3 兼容契约（Phase 0 冻结，迁移侧检查点）

| 契约 | 内容 | 迁移评审检查 |
|---|---|---|
| A-01 | 两产品共用同一 Supabase 项目与同一 `auth.users` | 环境变量项目 ref 一致 |
| A-02 | `public.profiles` 是唯一用户扩展表 | 不新建第二套用户表 |
| A-03 | Training Hub 不创建/修改 Academy 领域表（`courses`/`chapters`/`lessons`/`lesson_progress`） | 迁移中不得出现这些表名 |
| A-04 | 机构/班级主键与成员关系由 `public` 底座统一提供 | 不新建第二套 `organizations`/`classes` |
| A-05 | 冲突先出「字段映射 + 数据迁移」方案并经确认 | 不直接 DROP/重建 |
| A-06 | 不做按邮箱的跨项目用户合并 | 安全测试用例 |

> 若未来需要"训练任务关联教材"，只允许只读引用 Academy `courses.id`，并在 Academy 真实存在后新增迁移，不得反向写入 Academy 表。

---

## 5. 生产迁移 Runbook

### 5.1 变更准备（T-3 天）

1. 迁移 PR 通过评审；在 staging 完整重放（从零 `db reset` 或 `db push` 到 staging 空库）成功；
2. `npm run test:db` 与安全测试报告更新；记录已知失败项（如有）并确认可接受；
3. 准备**回滚预案**：若失败，是 forward-fix 还是 PITR 恢复（记录目标时间点）。

### 5.2 备份（T-1 天 / 执行前 1 小时）

1. 确认 Supabase 每日备份存在；生产建议已开启 PITR；
2. 记录备份时间点与 PITR 可恢复窗口；
3. 关键表 `pg_dump` 落到安全位置（见 `docs/DEPLOYMENT.md` §6.1）；
4. 检查 `audit_logs` 最近是否有异常操作。

### 5.3 执行窗口

- 时间：建议低活跃时段（22:00–23:00 Asia/Shanghai），提前通知；
- 执行人：单人执行 + 单人核对；
- 命令：

```powershell
npx supabase link --project-ref <PROD_PROJECT_REF>   # 确认指向生产
npx supabase migration list                          # 核对本地/远程差异
npx supabase db push                                 # 执行
```

### 5.4 验证（执行后 10 分钟内）

```powershell
# 应用冒烟（生产域名）
# 登录 → /admin（platform_admin 可访问）→ /org/<slug>/dashboard → 题单/任务列表可读
```

```sql
-- 结构冒烟（SQL Editor）
select count(*) from training.oj_platforms;          -- 8
select n.nspname, c.relname from pg_class c
 join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public','training') and c.relkind='r' and not c.relrowsecurity; -- 0 行
```

异常判定：出现 500 错误率上升、RLS 失效、核心 RPC 报 42P01/42501 异常 → 立即停止，按 §5.6 处理。

### 5.5 记录

写入变更记录（建议 `docs/development/change-log.md`，当前仓库尚未创建）：迁移编号、执行人、时间、结果、异常、验证截图/输出摘要。

### 5.6 回滚

| 场景 | 动作 |
|---|---|
| 单文件失败 | CLI 自动回滚该文件事务；修复后重跑（不重复已成功文件） |
| 已成功但逻辑错误 | 新迁移 forward-fix；紧急时 PITR 恢复到执行前时间点（评估数据丢失窗口） |
| 数据损坏/误删 | PITR/每日备份恢复 + 恢复演练记录 |

---

## 6. 演练记录模板

> 每阶段末（或每次生产迁移前）在 staging/dev 做一次从零重建 + 恢复演练，按模板记录。

| 项 | 内容 |
|---|---|
| 演练日期 | YYYY-MM-DD HH:mm（Asia/Shanghai） |
| 演练环境 | dev / staging（项目 ref：`__________`） |
| 执行人 / 核对人 |  |
| 代码/迁移版本（git commit 或迁移区间） |  |
| 重建方式 | `npx supabase db reset` / 空库 `db push` / PGlite `npm run test:db` |
| 结果 | 迁移文件数 `46`；成功 `__`；失败 `__`（附错误原文） |
| 结构断言 | RLS 未开启表数 `0`；无 search_path 的 definer 函数数 `0`；anon 可访问 app_private：`false` |
| 参考数据 | `oj_platforms = 8`；`tags = 21` |
| 安全断言 | 通过 `__`；失败 `__`（附失败文件与断言名） |
| 恢复演练 | 备份时间点：`__________`；恢复耗时：`__` 分钟；恢复后行数核对：`__________` |
| 异常与处理 |  |
| 结论 | 通过 / 需修复（列出） |

---

## 7. 迁移完成定义（DoD）

1. `supabase db reset`（或空库 `db push`）从零重放 **49 个**迁移无报错；
2. `npm run test:db` 可离线重放并通过结构断言（安全断言全绿为上线门槛）；
3. 每张业务表：RLS 开启 + 策略存在 + GRANT 匹配；
4. `supabase gen types` 产物与迁移同步（当前手写契约待切换）；
5. 变更记录、回滚说明、备份确认已写入文档；
6. 阶段由验收人确认后才进入下一阶段（Gate 机制）。

---

## 8. 故障速查

| 症状 | 可能原因 | 处理 |
|---|---|---|
| `supabase db push` 报 `supabase/config.toml` 缺失 | 未 `supabase init` | `npx supabase init` 后重试（本仓库已有 config.toml） |
| 迁移报 `function auth.uid() does not exist` | 非 Supabase 环境且 Auth 桩未建 | 使用 `npm run test:db`（自带桩），或先建最小 Auth 桩 |
| 迁移报 `permission denied for schema app_private` | 托管库手工改过权限 | 以 `postgres` 角色检查 `has_schema_privilege`；不要 `grant all` |
| `db push` 无输出/无变更 | 远程已应用全部迁移 | `npx supabase migration list` 核对 |
| Storage 迁移被跳过 | PGlite/裸 PG 无 `storage` schema | 预期行为；真实 Supabase 自动执行 |
| 类型生成后 `tsc` 大量报错 | 真实关系/可空性与手写契约不同 | 逐项修正（禁止 `as any`），优先修 `features/*/queries.ts` |

---

*文档版本 2026-12-12 · 对应仓库快照。*
