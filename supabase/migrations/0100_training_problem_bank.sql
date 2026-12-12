-- 0100_training_problem_bank.sql
-- 阶段：Phase 2 — 统一题库：oj_platforms / problems / tags / problem_tags
-- 依赖：0014
--
-- 设计要点：
--   * problems 平台级共享（不带 org_id），但 URL 域名必须命中该平台 allowed_hosts（触发器双重校验，防 SSRF）；
--   * oj_platforms.allowed_hosts 为空 = 该平台尚未配置白名单，仅平台管理员可录入题目；
--   * 不存第三方完整题面（版权合规）：只存自写 summary；
--   * 统一 text + CHECK，不使用 PG enum。

create table if not exists training.oj_platforms (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  homepage_url text not null check (homepage_url ~* '^https?://'),
  allowed_hosts text[] not null default '{}'::text[],
  url_pattern text,
  created_at timestamptz not null default now()
);

comment on table training.oj_platforms is 'OJ 平台注册表（参考数据，8 条由 0109 幂等写入）';
comment on column training.oj_platforms.allowed_hosts is 'SSRF 白名单；空数组表示仅平台管理员可录入该平台题目';

create table if not exists training.problems (
  id uuid primary key default gen_random_uuid(),
  platform_id uuid not null references training.oj_platforms (id) on delete restrict,
  external_id text not null check (char_length(btrim(external_id)) between 1 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  url text not null check (url ~* '^https?://'),
  difficulty_original text check (difficulty_original is null or char_length(difficulty_original) <= 40),
  difficulty_internal smallint check (difficulty_internal is null or difficulty_internal between 1 and 10),
  competition_tags text[] not null default '{}'::text[],
  summary text check (summary is null or char_length(summary) <= 1000),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform_id, external_id)
);

comment on table training.problems is '统一题库（平台级共享）；URL 域名由触发器按平台白名单校验';
comment on column training.problems.summary is '自写摘要/提示，不存第三方完整题面（版权合规）';

create trigger problems_set_updated_at
before update on training.problems
for each row execute function app_private.set_updated_at();

create index if not exists problems_external_id_idx on training.problems (external_id);
create index if not exists problems_difficulty_idx on training.problems (difficulty_internal);
create index if not exists problems_competition_tags_idx on training.problems using gin (competition_tags);
create index if not exists problems_platform_idx on training.problems (platform_id);

create table if not exists training.tags (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('knowledge', 'algorithm', 'competition')),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  created_at timestamptz not null default now(),
  unique (kind, slug)
);

comment on table training.tags is '知识点/算法/竞赛标签（参考数据由 0109 幂等写入）';

create index if not exists tags_kind_idx on training.tags (kind);

create table if not exists training.problem_tags (
  problem_id uuid not null references training.problems (id) on delete cascade,
  tag_id uuid not null references training.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (problem_id, tag_id)
);

create index if not exists problem_tags_tag_idx on training.problem_tags (tag_id);

/* -------------------------------------------------------------------------- */
/* problems.url 白名单校验触发器（服务端 + 触发器双重校验，防 SSRF）            */
/* -------------------------------------------------------------------------- */

create or replace function app_private.validate_problem_url()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hosts text[];
  v_host text;
  v_url text := btrim(coalesce(new.url, ''));
begin
  select op.allowed_hosts into v_hosts
  from training.oj_platforms op
  where op.id = new.platform_id;

  if v_hosts is null then
    raise exception 'OJ 平台不存在' using errcode = '22023';
  end if;

  v_host := lower(split_part(split_part(v_url, '://', 2), '/', 1));
  v_host := split_part(v_host, ':', 1);

  if v_host = '' then
    raise exception '题目链接格式不合法' using errcode = '22023';
  end if;

  if array_length(v_hosts, 1) is null then
    if not app_private.is_platform_admin() then
      raise exception '该 OJ 平台尚未配置允许域名，只有平台管理员可以录入题目'
        using errcode = '42501';
    end if;
  elsif not (v_host = any (v_hosts)) then
    raise exception '题目链接域名 % 不在平台允许列表内', v_host using errcode = '22023';
  end if;

  return new;
end
$$;

revoke all on function app_private.validate_problem_url() from public, anon, authenticated;

create trigger problems_validate_url
before insert or update of url, platform_id on training.problems
for each row execute function app_private.validate_problem_url();
