-- 0202_training_submissions.sql
-- 阶段：Phase 3 — 学生执行、提交登记、教练审核
-- 依赖：0201
--
-- 安全要点：
--   * student_submissions.status / self_reported_result 分离：学生申报 ≠ 已验证；
--     status 只能由 review_submission RPC（SECURITY DEFINER）写入；
--   * student_task_progress 仅由 RPC/触发器维护（客户端无写权限）；
--   * coach_reviews 只追加：无 UPDATE/DELETE 策略 + 触发器拦截；
--   * 同一凭证去重：唯一 (assignment_item_id, student_id, submission_url)。

create table if not exists training.student_task_progress (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete restrict,
  items_total integer not null default 0 check (items_total >= 0),
  items_accepted integer not null default 0 check (items_accepted >= 0),
  items_pending_review integer not null default 0 check (items_pending_review >= 0),
  completion_ratio numeric(5, 4) not null default 0
    check (completion_ratio >= 0 and completion_ratio <= 1),
  last_submission_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

comment on table training.student_task_progress is '每任务每学生一行进度；仅由 RPC/触发器维护，客户端无写权限';

create trigger student_task_progress_set_updated_at
before update on training.student_task_progress
for each row execute function app_private.set_updated_at();

create index if not exists student_task_progress_student_idx
  on training.student_task_progress (student_id, updated_at desc);

create table if not exists training.student_submissions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete restrict,
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  assignment_item_id uuid not null references training.assignment_items (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete restrict,
  problem_id uuid not null references training.problems (id) on delete restrict,
  submission_url text not null check (submission_url ~* '^https?://'),
  submission_external_id text check (
    submission_external_id is null or char_length(submission_external_id) <= 80
  ),
  self_reported_result text not null
    check (self_reported_result in ('accepted', 'partial', 'wrong_answer', 'not_submitted')),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'verified', 'rejected', 'superseded')),
  current_review_id uuid,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table training.student_submissions is '提交登记（可多次）；status 只能由 review_submission 写入，学生申报不等于验证';
comment on column training.student_submissions.self_reported_result is '学生自报结果，不等于已验证；验证以 status + coach_reviews 为准';

create trigger student_submissions_set_updated_at
before update on training.student_submissions
for each row execute function app_private.set_updated_at();

create unique index if not exists student_submissions_unique_idx
  on training.student_submissions (assignment_item_id, student_id, submission_url);
create index if not exists student_submissions_assignment_student_idx
  on training.student_submissions (assignment_id, student_id);
create index if not exists student_submissions_status_idx
  on training.student_submissions (status);
create index if not exists student_submissions_student_created_idx
  on training.student_submissions (student_id, created_at desc);

create table if not exists training.coach_reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references training.student_submissions (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete restrict,
  decision text not null check (decision in ('verified_accepted', 'verified_partial', 'rejected')),
  score numeric(6, 2) check (score is null or score >= 0),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

comment on table training.coach_reviews is '教练审核记录：只追加，无 UPDATE/DELETE 策略 + 触发器拦截';

create index if not exists coach_reviews_submission_idx
  on training.coach_reviews (submission_id, created_at desc);
create index if not exists coach_reviews_reviewer_idx
  on training.coach_reviews (reviewer_id, created_at desc);

create trigger coach_reviews_append_only
before update or delete on training.coach_reviews
for each row execute function app_private.reject_mutation();

-- 循环 FK：student_submissions.current_review_id → coach_reviews（建表后补）
alter table training.student_submissions
  add constraint student_submissions_current_review_id_fkey
  foreign key (current_review_id) references training.coach_reviews (id) on delete set null;
