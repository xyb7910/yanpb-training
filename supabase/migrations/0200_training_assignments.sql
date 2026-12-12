-- 0200_training_assignments.sql
-- 阶段：Phase 3 — 训练任务
-- 依赖：0101（来源题单）
--
-- 设计要点：
--   * assignments 带 org_id 租户隔离键；
--   * 状态机：draft → published → closed → archived；
--   * 时间约束 CHECK：截止必须晚于开始，逾期截止不早于截止；
--   * 发布/关闭只经 RPC（0209），写审计并生成通知。

create table if not exists training.assignments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  assignment_type text not null default 'daily_training'
    check (assignment_type in ('daily_training', 'special_training', 'intensive_training', 'contest')),
  source_training_set_id uuid references training.training_sets (id) on delete set null,
  source_version_id uuid references training.training_set_versions (id) on delete set null,
  start_at timestamptz,
  due_at timestamptz,
  allow_late boolean not null default true,
  late_until_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'closed', 'archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignments_time_check check (
    due_at is null or start_at is null or due_at > start_at
  ),
  constraint assignments_late_check check (
    late_until_at is null or due_at is null or late_until_at >= due_at
  )
);

comment on table training.assignments is '训练任务（机构内）；学生可见性由 assignment_recipients + RLS 决定';

create trigger assignments_set_updated_at
before update on training.assignments
for each row execute function app_private.set_updated_at();

create index if not exists assignments_org_status_due_idx
  on training.assignments (org_id, status, due_at);
create index if not exists assignments_created_by_idx on training.assignments (created_by);
create index if not exists assignments_source_set_idx
  on training.assignments (source_training_set_id) where source_training_set_id is not null;
