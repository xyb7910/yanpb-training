# 权限矩阵与 RLS 安全设计（Permission Matrix & RLS）

> 项目：Yanpb Training Hub　|　文档版本：v1.0　|　阶段：PHASE 0 设计规格
> 依据：总控 Prompt PART 5（RLS 安全体系）、PART 4（业务规则）、PART 8.3（安全规范）
> 状态：设计规格，尚未在真实数据库验证。验证计划见 §8、§10。

---

## 1. 角色模型

### 1.1 三层角色（互不替代）

| 域 | 角色 | 存储 | 授予方式 |
|---|---|---|---|
| 平台 | `platform_admin`、`support` | `public.platform_roles` | 仅受控 SQL / 一次性 bootstrap RPC |
| 机构 | `owner`、`admin`、`coach`、`assistant`、`student` | `public.organization_members.role` | 创建机构（owner）或邀请码兑换 / 管理 RPC |
| 班级 | `instructor`、`assistant`、`student` | `public.class_members.role` | 班级管理 RPC / 班级范围邀请码 |

### 1.2 角色能力边界（硬规则）

1. **注册不得授予任何角色**：`auth.users` → `profiles` 触发器只写展示名，角色为空；新用户看不到任何业务数据。
2. **不得跨机构**：任何机构角色只在其 `org_id` 内有效。
3. **不得越级授权**：`coach` 不能授予 `admin/owner`；`admin` 不能授予/撤销 `owner`；只有现任 `owner` 可转移所有权；平台角色不得授予本机构角色以外的权限。
4. **班级角色不放大机构角色**：班级 `instructor` 若机构角色只是 `student`（异常配置），不得获得机构级管理权；设计上要求班级 `instructor` 必须同时具备机构角色 ∈ (`owner`,`admin`,`coach`)，由 RPC 强制。
5. **平台管理员受审计**：`platform_admin` 的敏感操作（机构停用、市场审核、数据导出、角色干预）必须写 `audit_logs` 且不可被普通用户调用。

### 1.3 符号约定（权限矩阵）

| 符号 | 含义 |
|---|---|
| — | 无权限 |
| R | 可读（受策略过滤） |
| R* | 仅读"公开/已审核/本人"子集 |
| W | 可创建/更新（受策略与 RPC 限制） |
| W* | 仅写自己的记录或受限字段 |
| A | 审核/确认/管理类写操作 |
| P | 平台级管理（受审计） |

---

## 2. 权限矩阵（资源 × 角色）

### 2.1 `public` 底座

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | 机构 admin | 机构 owner | 平台 support | 平台 admin |
|---|---|---|---|---|---|---|---|---|
| `profiles` 读本人 | — | R | R | R | R | R | R | R |
| `profiles` 读同机构成员展示名 | — | R* | R* | R* | R* | R* | R* | R* |
| `profiles` 改本人（display_name/avatar/bio/timezone） | — | W* | W* | W* | W* | W* | W* | W* |
| `profiles` 改他人 | — | — | — | — | — | — | — | —（仅受控脚本） |
| `platform_roles` 读 | — | — | — | — | — | — | R | R |
| `platform_roles` 写 | — | — | — | — | — | — | — | P |
| `organizations` 读 | — | R*（所属） | R* | R* | R* | R* | R*（全部） | R（全部） |
| `organizations` 改（名称/描述/logo） | — | — | — | — | W | W | — | P |
| `organizations` 停用/启用 | — | — | — | — | — | — | — | P |
| `organization_members` 读本机构名单 | — | R*（仅同班/展示） | R | R | R | R | R | R |
| `organization_members` 邀请/移除/改角色 | — | — | — | — | W（≤coach/assistant/student） | W（≤admin） | — | P |
| `organization_members` 授予/撤销 owner | — | — | — | — | — | W（转移） | — | P |
| `classes` 读 | — | R*（本人所在班） | R* | R* | R* | R* | R* | R |
| `classes` 建/改/归档 | — | — | — | W | W | W | — | P |
| `class_members` 读名单 | — | R*（本班） | R* | R* | R* | R* | R* | R |
| `class_members` 加/移除/改角色 | — | — | — | W | W | W | — | P |
| `invites` 读（含 hint，不含明文码） | — | — | — | R*（自己创建） | R | R | R | R |
| `invites` 创建/撤销 | — | — | — | W | W | W | — | P |
| `invites` 兑换（RPC） | — | W*（登录后） | W* | W* | W* | W* | W* | W* |

### 2.2 `training` 题库与题单

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | 机构 admin | 机构 owner | support | platform admin |
|---|---|---|---|---|---|---|---|---|
| `oj_platforms` 读 | R* | R | R | R | R | R | R | R |
| `oj_platforms` 写（含 allowed_hosts） | — | — | — | — | — | — | — | P |
| `problems` 读（统一题库） | R*（仅公开检索字段） | R | R | R | R | R | R | R |
| `problems` 录入/编辑 | — | — | — | W | W | W | — | P |
| `problems` 删除 | — | — | — | — | — | — | — | P（且优先归档） |
| `tags` / `problem_tags` 读 | R | R | R | R | R | R | R | R |
| `tags` / `problem_tags` 写 | — | — | — | W | W | W | — | P |
| `training_sets` 读 private | — | — | — | R*（owner/授权） | R*（授权） | R*（机构） | R | R |
| `training_sets` 读 team | — | — | R*（同机构可见范围内） | R* | R* | R* | R | R |
| `training_sets` 读 public（已审核发布版本） | R* | R* | R* | R* | R* | R* | R* | R* |
| `training_sets` 建/改（草稿） | — | — | — | W | W | W | — | — |
| `training_set_versions` 发布 | — | — | — | W | W | W | — | — |
| 已发布版本改/删 | — | — | — | —（禁止） | —（禁止） | —（禁止） | — | —（禁止） |
| `training_set_publications` 申请上架 | — | — | — | W*（自己题单） | W* | W* | — | — |
| `training_set_publications` 审核 | — | — | — | — | — | — | A | A |
| `training_set_favorites` 收藏 | — | W* | W* | W* | W* | W* | W* | W* |
| `training_set_copies` 复制到本机构 | — | — | — | W* | W* | W* | — | — |

### 2.3 `training` 任务与执行

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | 机构 admin | 机构 owner | support | platform admin |
|---|---|---|---|---|---|---|---|---|
| `assignments` 读 | — | R*（接收人） | R*（授权班） | R*（授权班/自己创建） | R*（机构） | R*（机构） | R | R |
| `assignments` 建/改/发布/关闭 | — | — | — | W | W | W | — | — |
| `assignment_targets` / `assignment_recipients` / `sources` 读 | — | R*（本人接收） | R*（授权班） | R* | R* | R* | R | R |
| `assignment_sections` / `assignment_items` 读 | — | R*（接收任务的） | R* | R* | R* | R* | R | R |
| `assignment_items` 改 | — | — | — | W（任务未发布） | W | W | — | — |
| `student_task_progress` 读 | — | R*（本人） | R*（授权班） | R* | R* | R* | R | R |
| `student_task_progress` 写 | — | —（仅 RPC） | — | — | — | — | — | — |
| `student_submissions` 读 | — | R*（本人） | R*（授权班） | R* | R* | R* | R | R |
| `student_submissions` 登记提交 | — | W*（本人、任务开放期、RPC） | — | — | — | — | — | — |
| `student_submissions` 改 status / 验证结果 | — | —（禁止） | — | —（仅 RPC） | — | — | — | — |
| `coach_reviews` 读 | — | R*（本人相关） | R*（授权班） | R* | R* | R* | R | R |
| `coach_reviews` 写审核 | — | — | W*（授权班，RPC） | W*（授权班，RPC） | W* | W* | — | — |
| `coach_reviews` 改/删 | — | — | — | —（禁止） | — | — | — | — |
| `notifications` 读 | — | R*（本人） | R* | R* | R* | R* | R* | R* |
| `notifications` 标记已读 | — | W* | W* | W* | W* | W* | W* | W* |

### 2.4 `training` 比赛与分析

| 资源 / 操作 | 匿名 | 学生 | 助教 | 教练 | 管理员/owner | support | platform admin |
|---|---|---|---|---|---|---|---|
| `contest_configs` 读 | — | R*（按榜单可见性） | R* | R* | R* | R | R |
| `contest_configs` 建/改 | — | — | — | W（发布前） | W | — | — |
| `contest_score_events` 读 | — | R*（public 榜单时） | R* | R* | R* | R | R |
| `contest_score_events` 写 | — | — | — | A（RPC） | A（RPC） | — | — |
| 确认成绩 / 冻结榜单 | — | — | — | A（RPC） | A（RPC） | — | — |
| 分析视图（班级完成率/学生画像/知识点） | — | R*（本人） | R*（授权班） | R* | R* | R | R |
| 导出报告 | — | — | — | W*（授权范围） | W* | — | P |
| `audit_logs` 读 | — | — | — | — | R*（本机构） | R | R |
| `audit_logs` 写 | — | — | — | — | —（仅系统） | — | — |

---

## 3. RLS 判定函数目录（`app_private`）

### 3.1 实现模板（所有函数统一）

```sql
create or replace function app_private.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''          -- 固定，杜绝 search_path 注入
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.org_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

revoke all on function app_private.is_org_member(uuid) from public, anon;
grant execute on function app_private.is_org_member(uuid) to authenticated;
```

安全要点：

| 要点 | 原因 |
|---|---|
| `security definer` | 绕过成员表自身的 RLS，避免策略递归 |
| `set search_path = ''` + 全限定表名 | 防 `search_path` 劫持提权 |
| `stable` | 同语句内结果稳定，可被计划器优化/缓存 |
| `revoke ... from public, anon` | 匿名不得直接调用探测函数 |
| 函数体只读、无动态 SQL | 杜绝注入面 |
| 函数所有者非普通业务角色 | Supabase 中由 `postgres` 创建即可 |

### 3.2 函数清单

| 函数 | 返回 | 语义 | 关键实现点 |
|---|---|---|---|
| `is_platform_admin()` | boolean | 当前用户为 platform_admin | 查 `platform_roles`；`auth.uid()` 为空返回 false |
| `is_support()` | boolean | 当前用户为 support | 同上 |
| `is_org_member(org_id)` | boolean | 机构 active 成员 | 状态过滤；不 JOIN 其他表 |
| `has_org_role(org_id, roles text[])` | boolean | 指定机构角色之一 | `role = any(roles)` |
| `is_class_member(class_id)` | boolean | 班级 active 成员且机构成员 active | 需同时校验机构层 |
| `is_class_student(class_id)` | boolean | 班级 role=student | |
| `can_manage_class(class_id)` | boolean | 机构 (owner,admin,coach) 或班级 instructor | 两条来源 OR |
| `can_review_class(class_id)` | boolean | 机构 (owner,admin,coach) 或班级 (instructor,assistant) | |
| `is_assignment_recipient(assignment_id)` | boolean | 当前用户在 `assignment_recipients` | 以 `(assignment_id, student_id)` 索引命中 |
| `can_manage_assignment(assignment_id)` | boolean | assignments.org_id 下 (owner,admin,coach) | 先取 org，再判角色；避免策略内 JOIN |
| `can_read_training_set(set_id)` | boolean | 按 visibility + 作者 + 机构 + 发布状态 | public 需存在 approved 发布；team 需同机构；private 需 owner/管理员 |
| `can_review_submission(submission_id)` | boolean | 提交所属任务的授权教练/助教 | 经 assignment 溯源 |
| `can_view_contest(assignment_id)` | boolean | 按 `scoreboard_visibility` + 身份 | `hidden` 仅教练；`participants` 需接收人 |
| `current_org_ids()` | uuid[] | 当前用户 active 机构集合 | 供列表页批量过滤（可选，注意性能） |

---

## 4. 逐表策略设计

策略命名：`<table>_<action>_<audience>`，如 `assignments_select_recipient`。

### 4.1 通用规则

- 所有表：`alter table ... enable row level security;` 并 `force row level security`（表所有者同样受限，除显式 BYPASSRLS 的 service_role）。
- 默认无策略 = 拒绝；`select` 未命中策略返回 0 行（不报错），`insert/update/delete` 未命中抛 `42501`。
- `update` 策略使用 `using` + `with check` 成对出现，防止改 `org_id` 逃逸。
- 触发器补充"不可变/只追加"：策略禁止之外的二次拦截（防 SECURITY DEFINER 误用）。

### 4.2 `public` 表示例

```sql
-- profiles：本人读写；同机构成员可读展示名（通过安全视图/RPC 暴露，不直接放宽行策略）
create policy profiles_select_self on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- organization_members：仅本机构成员可读；写只经 RPC（无 insert/update/delete 策略）
create policy org_members_select_member on public.organization_members
  for select to authenticated
  using (app_private.is_org_member(org_id) or user_id = (select auth.uid()));

-- classes：成员/管理可见
create policy classes_select on public.classes
  for select to authenticated
  using (app_private.is_class_member(id) or app_private.can_manage_class(id));
```

> 说明：`profiles` 的"同机构看展示名"若放开为行策略会泄露全部用户行。推荐做法：`select` 仅本人，机构成员列表通过 `security_invoker` 视图或 RPC 仅返回 `id/display_name/avatar_url` 三列，避免邮箱等敏感列泄露。

### 4.3 `training` 表策略要点

| 表 | select | insert | update | delete |
|---|---|---|---|---|
| `problems` | 登录用户可读（题库共享） | 教练/管理员（本机构或平台 admin 公共录入） | 同 insert | 仅 platform_admin（优先归档） |
| `training_sets` | `can_read_training_set(id)` | `has_org_role(org_id, {owner,admin,coach})` | 同 insert 且 `status='active'` | 无（归档代替） |
| `training_set_versions` | 随题单可读 | 有题单写权限 | 仅 `status='draft'`（触发器再拦 published） | 仅 draft |
| `training_set_items/sections` | 随版本可读 | draft 版本可写 | 同 insert | 仅 draft |
| `training_set_publications` | `status='approved'` 公开；本机构成员可见自己的；平台可读全部 | 题单作者/机构管理员 | 仅平台审核人改 status；作者仅 withdraw | 无 |
| `training_set_favorites` | `user_id = auth.uid()` | 本人 | 无 | 本人 |
| `training_set_copies` | 目标题单可读即可见 | 有复制权限（RPC） | 无 | 无 |
| `assignments` | 接收人 OR 机构管理角色 OR platform | 机构管理角色 | 同 insert，且非 `archived` | 无（归档） |
| `assignment_*`（targets/recipients/sources/items/sections） | 接收人 OR 机构管理 | 仅 RPC（无直接 insert 策略） | 仅 RPC | 无 |
| `student_task_progress` | 本人 OR 授权教练/管理员 | 仅 RPC | 仅 RPC | 无 |
| `student_submissions` | 本人 OR 授权教练 | 本人（RPC，限接收任务/开放期/白名单 URL） | 仅 RPC（改 status/指针） | 无 |
| `coach_reviews` | 提交者本人 OR 授权教练 | 授权教练/助教（RPC） | **无策略（只追加）** | **无策略** |
| `contest_configs` | 任务可读者 | 机构管理 | 机构管理（`score_confirmed_at is null`） | 无 |
| `contest_score_events` | 任务可读者（按榜单可见性） | 仅 RPC | 无策略 | 无策略 |
| `notifications` | `user_id = auth.uid()` | 仅 RPC/触发器 | 本人（仅 `read_at`） | 无 |
| `audit_logs` | 机构管理员（本机构）OR platform | 无策略（仅函数写入） | 无 | 无 |

---

## 5. 防提权与不可变设计

1. **角色字段禁止直接写**：`organization_members.role`、`class_members.role`、`platform_roles.role` 无 `update` 策略；所有变更走 RPC（函数内校验层级并写审计）。
2. **注册零权限**：`handle_new_user()` 不写角色；`invites` 兑换是唯一自助入口，且受码/期限/次数/目标范围约束。
3. **层级校验**（RPC 内）：
   - `coach` 只能授予/管理 `assistant`、`student`；
   - `admin` 可管理 `coach` 及以下，不得动 `owner`；
   - `owner` 可管理除自身外的所有角色，转让所有权需显式 `transfer_ownership`；
   - 任何角色不得给自己升权（`target_user_id = auth.uid()` 时拒绝提升）。
4. **不可变对象**：已发布题单版本、`coach_reviews`、`contest_score_events`、`audit_logs` —— 策略禁写 + 触发器 `raise exception`（SQLSTATE `P0001` 或自定义 `42501`）。
5. **防 RLS 递归**：策略只调用 `app_private` 函数，不在策略内对同表做子查询；`organization_members` 的策略调用 `is_org_member` 是安全的（函数以 definer 身份读表，绕过 RLS）。
6. **`auth.uid()` 必须显式 `select` 包裹**：`(select auth.uid())` 让 Postgres 只求值一次，避免逐行调用（Supabase 官方性能建议）。
7. **不信任客户端字段**：`org_id`/`student_id`/`status` 等由 RPC 从会话推导或校验，不直接取请求体。

---

## 6. 业务安全规则（Prompt PART 4/8 对应）

| 规则 | 实现 |
|---|---|
| 学生申报 AC ≠ 已验证 AC | `self_reported_result` 与 `status` 分离；`verified` 只能由 `review_submission` RPC 写入 |
| 教练只能审核授权范围 | `can_review_submission` 经 assignment → class/org 授权链判定 |
| 教练只能管理授权班级 | `can_manage_class` 双来源（机构角色或班级 instructor） |
| 机构隔离 | 所有 training 表带 `org_id` 且策略校验成员关系；跨机构返回 0 行 |
| 公开题单不泄露机构内部 | 市场只暴露 `approved` 发布版本 + 展示名 + 许可；无成员/学生/内部字段 |
| 文件上传越权 | Storage 路径前缀 `org_id`；策略校验成员关系与角色；私有 bucket 用签名 URL |
| 不允许任意 URL 抓取（SSRF） | `problems.url`/`submission_url` 白名单校验（平台 `allowed_hosts`）；服务端不 fetch 用户 URL |
| 不允许用户自定义角色提权 | 角色枚举为 CHECK；写入只经 RPC；平台角色无任何客户端写入路径 |
| 审核记录只追加 | 无 UPDATE/DELETE 策略 + 触发器 |
| 生产日志脱敏 | 应用层日志过滤邮箱/手机号/提交内容；仅记录 `ip_hash`/`ua_hash` |
| 敏感配置 | `service_role`、`DB_URL` 仅服务端环境变量；`.gitignore` + secret 扫描 |
| 速率限制 | Phase 5：登录/注册/兑换/提交/URL 解析接口令牌桶 + 数据库计数 |

---

## 7. RLS 风险分析（Phase 0 提交要求 5）

| ID | 风险 | 触发场景 | 影响 | 缓解措施 | 验证 |
|---|---|---|---|---|---|
| R-01 | 策略递归导致查询失败 | `organization_members` 策略引用自身 | 功能不可用 | 判定函数 SECURITY DEFINER 绕过 RLS；策略不 JOIN 同表 | pgTAP 断言 |
| R-02 | 函数 `search_path` 被利用提权 | SECURITY DEFINER 未固定 search_path | 高（提权） | 全部函数 `set search_path=''` + 全限定名 + 代码评审 | 静态检查 + 越权测试 |
| R-03 | `training` schema 暴露但未配策略 | 新增表漏开 RLS | 高（全量泄露） | 迁移模板强制 `enable row level security`；CI 检查每表策略数 >0 | SQL 断言逐表 |
| R-04 | GRANT 过宽（`grant all to authenticated`） | 图省事批量授权 | 高 | 显式逐表 grant；CI 校验 `information_schema.role_table_grants` | 断言 |
| R-05 | 学生可改 `status`/验证结果 | 前端表单直传字段或策略过宽 | 高（伪造 AC） | 学生仅 RPC 写、字段白名单；status 由服务端推导 | 安全测试 T-04 |
| R-06 | 已发布版本被改 | 更新策略只判断作者 | 中（历史失真） | 触发器拦截 + 策略限 draft | 测试 T-11 |
| R-07 | 公开市场泄露私有题单 | `can_read_training_set` 误判 | 高 | 三档可见性单测；市场查询强制 `publication.status='approved'` | 测试 T-08 |
| R-08 | 多班级任务重复发放 | 接收人去重缺失 | 中（数据污染） | `unique(assignment_id, student_id)` + RPC 合并 | 测试 T-10 |
| R-09 | `service_role` 误用/泄露 | 服务端代码或环境变量泄露 | 极高 | 使用点白名单 + grep CI + 只在 server 文件 import | 代码评审 + 扫描 |
| R-10 | 存储对象越权访问 | bucket 公开或策略缺失 | 高（凭证泄露） | 私有 bucket + 路径前缀策略 + 短时签名 URL | 测试 T-09 |
| R-11 | 平台管理员无审计 | 敏感操作缺日志 | 中（合规） | 所有 P 级操作强制写 `audit_logs`（RPC 内） | 审计测试 |
| R-12 | 策略性能差导致超时 | `auth.uid()` 逐行求值、缺索引 | 中 | `(select auth.uid())` + 判定列建索引 + STABLE 函数 | `explain analyze` |
| R-13 | 通知/进度表被伪造 | 客户端直写 | 中 | 无直接写策略，仅 RPC/触发器 | 测试 |
| R-14 | 邀请码被暴力枚举 | 短码可猜 | 中 | 高熵随机码（≥16 字符）、哈希存储、限流、过期/次数 | 测试 T-12 |

---

## 8. 数据库安全测试计划（必须全绿才可上线）

工具：pgTAP（`supabase/tests/*.test.sql`）。测试身份（对应 Prompt PART 8.4）：平台管理员、机构 A 管理员、A 教练、A 助教、A 学生、机构 B 管理员、B 学生、匿名。

| ID | 用例 | 方法 | 期望 |
|---|---|---|---|
| T-01 | 跨机构数据隔离 | 以 A 教练 JWT 查 B 机构题单/任务/提交 | 0 行，且无报错信息泄露 |
| T-02 | 跨班级隔离 | A 教练查未授权班级名单/任务 | 0 行 |
| T-03 | 学生越权读取 | A 学生查同班他人提交/他班任务 | 0 行 |
| T-04 | 学生伪造 AC | 学生直接 `update student_submissions set status='verified'`；或 `insert` 带 `verified` | 被拒绝（42501） |
| T-05 | 教练越权审核 | A 教练审核 B 机构/A 未授权班级提交 | 被拒绝 |
| T-06 | 普通用户提权 | 学生 `insert into organization_members(role='owner')` / 调 `change_member_role` 升自己 | 被拒绝 |
| T-07 | 公开题单权限 | 匿名/他机构读 approved 发布版本 | 可读；仅限公开字段 |
| T-08 | 私有题单泄露 | 他机构读 private/team 题单及版本 | 0 行 |
| T-09 | 文件上传越权 | A 学生尝试写 B 机构路径 / 读取他人凭证 | 被 Storage 策略拒绝 |
| T-10 | 多班级任务重复分配 | 将同一学生所在 A/B 两班同时设为目标并发布 | `assignment_recipients` 仅 1 行，`sources` 2 行 |
| T-11 | 已发布版本不可改 | `update training_set_versions set title_snapshot=...` 已发布 | 被拒绝 |
| T-12 | 邀请码攻击 | 过期码/超次数码/伪造码/暴力枚举 | 全部失败且有限流 |
| T-13 | 审核记录不可改 | `update/delete coach_reviews` | 被拒绝 |
| T-14 | 审计只追加 | `update/delete training.audit_logs` | 被拒绝 |
| T-15 | 平台管理员审计 | platform_admin 执行机构停用/市场审核 | `audit_logs` 新增对应记录 |
| T-16 | 榜单可见性 | `hidden` 榜单对学生/匿名 | 不可见；教练可见 |

示例（T-04 片段）：

```sql
begin;
select plan(1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"<student_uuid>","role":"authenticated"}';
select throws_ok(
  $$ update training.student_submissions
        set status = 'verified'
      where student_id = '<student_uuid>' $$,
  '42501', null, '学生不得自行标记已验证 AC'
);
select * from finish();
rollback;
```

---

## 9. 威胁模型（STRIDE 简表）

| 威胁 | 示例 | 控制 |
|---|---|---|
| Spoofing | 伪造他人 JWT/会话 | Supabase Auth + HttpOnly cookie + 服务端会话校验 |
| Tampering | 改任务/提交/成绩字段 | RLS + RPC + 只追加 + 触发器 |
| Repudiation | 教练否认审核过 | `coach_reviews` + `audit_logs` 不可改 |
| Information disclosure | 跨机构/学生隐私泄露 | 租户隔离策略 + 市场字段最小化 + 日志脱敏 |
| Denial of service | 暴力枚举邀请码/刷提交 | 限流 + 唯一约束 + 高熵码 |
| Elevation of privilege | 学生变管理员 | 角色写入只经 RPC + 层级校验 + 平台角色无客户端路径 |

---

## 10. 上线前安全检查清单（Gate 检查点）

- [ ] 所有业务表 `relrowsecurity = true`（SQL 查询 `pg_class` 逐表断言）
- [ ] 每表至少 1 条 select 策略；写表有对应写策略或明确"仅 RPC"设计
- [ ] `app_private` 对 `anon/authenticated` 无任何 usage/execute 超额授权
- [ ] 所有 SECURITY DEFINER 函数 `proconfig` 含 `search_path=`（回查 `pg_proc`）
- [ ] `service_role` 仅出现在 `lib/supabase/admin.ts` 与迁移脚本，grep 无其他使用点
- [ ] 无 `.env`/密钥进入 git（`git log -p | rg 'service_role|SUPABASE_DB_URL'`）
- [ ] 16 项安全测试（T-01–T-16）全绿并归档报告
- [ ] 平台管理员敏感操作留审计
- [ ] 前端不展示未授权数据（服务端已过滤，前端仅渲染）
- [ ] 学生端网络面板确认：`student_submissions` 无 `status` 可写字段暴露
