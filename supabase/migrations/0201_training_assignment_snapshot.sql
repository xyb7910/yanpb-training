-- 0201_training_assignment_snapshot.sql
-- 阶段：Phase 3 — 任务发布对象与题目快照
-- 依赖：0200
--
-- 核心不变式：
--   * assignment_recipients 唯一 (assignment_id, student_id) —— 同一学生只一条接收记录；
--   * assignment_recipient_sources 记录多来源（班级/直接指定），唯一 (recipient_id, source_type, class_id)；
--   * assignment_targets 保存目标名快照（源改名不影响历史）；
--   * assignment_items 保存题目字段快照（平台 key / external_id / 标题 / URL / 难度），
--     problem_id 仅作溯源，展示用快照。
-- NULL 归一化唯一索引用 '00000000-0000-0000-0000-000000000000' 哨兵值。

create table if not exists training.assignment_targets (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  target_type text not null check (target_type in ('class', 'student')),
  class_id uuid references public.classes (id) on delete restrict,
  student_id uuid references public.profiles (id) on delete restrict,
  target_label text not null check (char_length(btrim(target_label)) between 1 and 80),
  member_count_snapshot integer check (member_count_snapshot is null or member_count_snapshot >= 0),
  created_at timestamptz not null default now(),
  constraint assignment_targets_kind_check check (
    (target_type = 'class') = (class_id is not null)
    and (target_type = 'student') = (student_id is not null)
  )
);

create unique index if not exists assignment_targets_unique_idx
  on training.assignment_targets (
    assignment_id,
    target_type,
    coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(student_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create index if not exists assignment_targets_class_idx
  on training.assignment_targets (class_id) where class_id is not null;
create index if not exists assignment_targets_student_idx
  on training.assignment_targets (student_id) where student_id is not null;

create table if not exists training.assignment_recipients (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete restrict,
  status text not null default 'assigned'
    check (status in ('assigned', 'in_progress', 'completed', 'overdue', 'exempt')),
  assigned_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

comment on table training.assignment_recipients is '去重后的接收人：唯一 (assignment_id, student_id)';

create trigger assignment_recipients_set_updated_at
before update on training.assignment_recipients
for each row execute function app_private.set_updated_at();

create index if not exists assignment_recipients_student_status_idx
  on training.assignment_recipients (student_id, status);
create index if not exists assignment_recipients_assignment_status_idx
  on training.assignment_recipients (assignment_id, status);

create table if not exists training.assignment_recipient_sources (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references training.assignment_recipients (id) on delete cascade,
  source_type text not null check (source_type in ('class', 'direct')),
  class_id uuid references public.classes (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint assignment_recipient_sources_kind_check check (
    (source_type = 'class') = (class_id is not null)
  )
);

comment on table training.assignment_recipient_sources is '接收人多来源追溯：同一学生通过多个班级收到同一任务时保留多条来源';

create unique index if not exists assignment_recipient_sources_unique_idx
  on training.assignment_recipient_sources (
    recipient_id,
    source_type,
    coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create index if not exists assignment_recipient_sources_class_idx
  on training.assignment_recipient_sources (class_id) where class_id is not null;

create table if not exists training.assignment_sections (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (assignment_id, sort_order)
);

create table if not exists training.assignment_items (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  section_id uuid references training.assignment_sections (id) on delete cascade,
  problem_id uuid not null references training.problems (id) on delete restrict,
  platform_key_snapshot text not null,
  external_id_snapshot text not null,
  title_snapshot text not null,
  url_snapshot text not null check (url_snapshot ~* '^https?://'),
  difficulty_snapshot text,
  item_type text not null default 'required'
    check (item_type in ('required', 'optional', 'challenge')),
  sort_order integer not null default 0,
  points numeric(6, 2) default 0,
  created_at timestamptz not null default now(),
  unique (assignment_id, problem_id)
);

comment on table training.assignment_items is '任务题目快照：展示字段全部来自快照，problem_id 仅作溯源';

create index if not exists assignment_items_order_idx
  on training.assignment_items (assignment_id, section_id, sort_order);
create index if not exists assignment_items_problem_idx on training.assignment_items (problem_id);
