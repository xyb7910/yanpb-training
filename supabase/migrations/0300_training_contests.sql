-- 0300_training_contests.sql
-- 阶段：Phase 4 — 模拟赛配置与成绩事件
-- 依赖：0200–0202
--
-- 设计要点：
--   * contest_configs 与 assignments 1:1（assignment_type='contest'，触发器校验）；
--   * 成绩 = contest_score_events 聚合（追加语义），不新增"成绩表"；
--   * contest_score_events 只追加（无 UPDATE/DELETE 策略 + 触发器）；
--   * 确认成绩后配置不可再改（RLS + RPC 双重）。

create table if not exists training.contest_configs (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references training.assignments (id) on delete cascade,
  duration_seconds integer not null check (duration_seconds between 600 and 86400),
  scoring_mode text not null default 'ioi' check (scoring_mode in ('ioi', 'icpc', 'custom')),
  penalty_seconds integer not null default 1200 check (penalty_seconds >= 0),
  scoreboard_visibility text not null default 'participants'
    check (scoreboard_visibility in ('public', 'participants', 'coaches', 'hidden')),
  freeze_seconds integer not null default 0 check (freeze_seconds >= 0),
  rules_md text check (rules_md is null or char_length(rules_md) <= 5000),
  score_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table training.contest_configs is '模拟赛配置（1:1 assignments）；确认成绩后不可再改';

create trigger contest_configs_set_updated_at
before update on training.contest_configs
for each row execute function app_private.set_updated_at();

create table if not exists training.contest_score_events (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references training.assignments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete restrict,
  submission_id uuid references training.student_submissions (id) on delete set null,
  assignment_item_id uuid references training.assignment_items (id) on delete set null,
  event_type text not null check (event_type in ('score', 'penalty', 'freeze', 'confirm', 'adjust')),
  score_delta numeric(6, 2) not null default 0,
  penalty_delta integer not null default 0,
  reason text check (reason is null or char_length(reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table training.contest_score_events is '成绩事件（只追加）；最终成绩 = 事件聚合';

create index if not exists contest_score_events_assignment_student_idx
  on training.contest_score_events (assignment_id, student_id);
create index if not exists contest_score_events_assignment_created_idx
  on training.contest_score_events (assignment_id, created_at);

create trigger contest_score_events_append_only
before update or delete on training.contest_score_events
for each row execute function app_private.reject_mutation();

/* 配置只能挂在 contest 类型任务上 */
create or replace function app_private.guard_contest_config()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  select a.assignment_type into v_type
  from training.assignments a
  where a.id = new.assignment_id;
  if v_type is null then
    raise exception '任务不存在' using errcode = '22023';
  end if;
  if v_type <> 'contest' then
    raise exception '只有 assignment_type=contest 的任务可以配置模拟赛' using errcode = '22023';
  end if;
  return new;
end
$$;

revoke all on function app_private.guard_contest_config() from public, anon, authenticated;

create trigger contest_configs_guard_type
before insert or update of assignment_id on training.contest_configs
for each row execute function app_private.guard_contest_config();
