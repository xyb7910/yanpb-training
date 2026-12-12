-- 0102_training_sets_market.sql
-- 阶段：Phase 2 — 公开市场：publications / favorites / copies
-- 依赖：0101
--
-- 设计要点：
--   * 一个题单同一时刻只允许一条 pending_review/approved 上架记录（部分唯一索引）；
--   * 收藏仅本人；复制记录保留来源作者/源版本/许可快照（源归档不影响副本）；
--   * 上架审核流：draft → pending_review → approved/rejected/withdrawn。

create table if not exists training.training_set_publications (
  id uuid primary key default gen_random_uuid(),
  training_set_id uuid not null references training.training_sets (id) on delete restrict,
  version_id uuid not null references training.training_set_versions (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  summary text check (summary is null or char_length(summary) <= 500),
  category text check (category is null or char_length(category) <= 40),
  license text not null
    check (license in ('cc-by-nc-sa-4.0', 'cc-by-4.0', 'all-rights-reserved')),
  status text not null default 'pending_review'
    check (status in ('draft', 'pending_review', 'approved', 'rejected', 'withdrawn')),
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table training.training_set_publications is '题单上架记录；审核只经 public.review_publication';

create trigger training_set_publications_set_updated_at
before update on training.training_set_publications
for each row execute function app_private.set_updated_at();

create index if not exists training_set_publications_status_category_idx
  on training.training_set_publications (status, category);
create index if not exists training_set_publications_set_idx
  on training.training_set_publications (training_set_id);
create unique index if not exists training_set_publications_active_uidx
  on training.training_set_publications (training_set_id)
  where status in ('pending_review', 'approved');

create table if not exists training.training_set_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  training_set_id uuid not null references training.training_sets (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, training_set_id)
);

create index if not exists training_set_favorites_set_idx
  on training.training_set_favorites (training_set_id);

create table if not exists training.training_set_copies (
  id uuid primary key default gen_random_uuid(),
  source_set_id uuid not null references training.training_sets (id) on delete restrict,
  source_version_id uuid not null references training.training_set_versions (id) on delete restrict,
  target_set_id uuid not null references training.training_sets (id) on delete cascade,
  copied_by uuid not null references public.profiles (id) on delete restrict,
  license_snapshot text not null,
  created_at timestamptz not null default now()
);

comment on table training.training_set_copies is '公开题单复制记录：保留来源题单/版本/许可快照，副本独立';

create index if not exists training_set_copies_source_idx on training.training_set_copies (source_set_id);
create index if not exists training_set_copies_target_idx on training.training_set_copies (target_set_id);
