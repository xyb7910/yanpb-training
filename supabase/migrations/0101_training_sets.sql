-- 0101_training_sets.sql
-- 阶段：Phase 2 — 题单与不可变版本
-- 依赖：0100
--
-- 设计要点：
--   * training_sets 是机构资产（org_id 租户隔离键）；
--   * training_set_versions 版本号在机构内按 training_set 递增（触发器自动分配）；
--   * 已发布版本的不可变由 0105 的策略 + 触发器双保险保证；
--   * latest_version_id 为延迟外键（建完 versions 后补 FK）。

create table if not exists training.training_sets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  visibility text not null default 'private' check (visibility in ('private', 'team', 'public')),
  status text not null default 'active' check (status in ('active', 'archived')),
  latest_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table training.training_sets is '题单（机构资产）；public 仅表示可申请上架，能否公开由 publications 决定';

create trigger training_sets_set_updated_at
before update on training.training_sets
for each row execute function app_private.set_updated_at();

create index if not exists training_sets_org_visibility_idx on training.training_sets (org_id, visibility);
create index if not exists training_sets_owner_idx on training.training_sets (owner_id);
create index if not exists training_sets_updated_idx on training.training_sets (updated_at desc);

create table if not exists training.training_set_versions (
  id uuid primary key default gen_random_uuid(),
  training_set_id uuid not null references training.training_sets (id) on delete cascade,
  version_no integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  title_snapshot text not null check (char_length(btrim(title_snapshot)) between 1 and 120),
  description_snapshot text
    check (description_snapshot is null or char_length(description_snapshot) <= 2000),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  checksum text,
  parent_version_id uuid references training.training_set_versions (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  unique (training_set_id, version_no),
  constraint training_set_versions_published_at_check
    check (status <> 'published' or published_at is not null)
);

comment on table training.training_set_versions is '题单不可变版本；published 后禁止 UPDATE/DELETE（策略 + 触发器）';
comment on column training.training_set_versions.checksum is '发布时对 sections+items 规范化 JSON 的 sha256';

create index if not exists training_set_versions_set_published_idx
  on training.training_set_versions (training_set_id, published_at desc);
create index if not exists training_set_versions_status_idx on training.training_set_versions (status);

-- 版本号自动分配：insert 时 version_no <= 0 则取 max+1（首次为 1）
create or replace function app_private.assign_version_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.version_no is null or new.version_no <= 0 then
    select coalesce(max(v.version_no), 0) + 1
    into new.version_no
    from training.training_set_versions v
    where v.training_set_id = new.training_set_id;
  end if;
  return new;
end
$$;

revoke all on function app_private.assign_version_no() from public, anon, authenticated;

create trigger training_set_versions_assign_no
before insert on training.training_set_versions
for each row execute function app_private.assign_version_no();

create table if not exists training.training_set_sections (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references training.training_set_versions (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (version_id, sort_order)
);

create table if not exists training.training_set_items (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references training.training_set_versions (id) on delete cascade,
  section_id uuid references training.training_set_sections (id) on delete cascade,
  problem_id uuid not null references training.problems (id) on delete restrict,
  item_type text not null default 'required' check (item_type in ('required', 'optional', 'challenge')),
  sort_order integer not null default 0,
  note text check (note is null or char_length(note) <= 500),
  unique (version_id, problem_id)
);

create index if not exists training_set_items_version_order_idx
  on training.training_set_items (version_id, section_id, sort_order);
create index if not exists training_set_items_problem_idx on training.training_set_items (problem_id);

-- 延迟外键：training_sets.latest_version_id → training_set_versions
alter table training.training_sets
  add constraint training_sets_latest_version_id_fkey
  foreign key (latest_version_id) references training.training_set_versions (id) on delete set null;
