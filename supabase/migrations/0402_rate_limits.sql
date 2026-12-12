-- 0402_rate_limits.sql
-- 阶段：Phase 5 — 令牌桶限流（app_private，不暴露给客户端）
-- 依赖：0008
--
-- 设计：
--   * app_private.rate_limit_buckets 以 (bucket_key, window_start) 为固定窗口计数；
--   * consume_rate_limit(key, limit, window_seconds) 原子自增并返回是否放行；
--   * 敏感接口（登录/注册/兑换/提交/URL 解析）应在服务端或 RPC 内部调用；
--   * 表不暴露：enable RLS + revoke all from anon/authenticated；
--   * 函数不授予 authenticated（避免客户端刷别人桶）；service_role 可按需执行。

create table if not exists app_private.rate_limit_buckets (
  bucket_key text not null,
  window_start timestamptz not null,
  hit_count integer not null default 0 check (hit_count >= 0),
  primary key (bucket_key, window_start)
);

comment on table app_private.rate_limit_buckets is '固定窗口限流桶（内部表，不暴露给 PostgREST）';

alter table app_private.rate_limit_buckets enable row level security;
revoke all on table app_private.rate_limit_buckets from public, anon, authenticated;

create or replace function app_private.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := left(btrim(coalesce(p_key, '')), 200);
  v_window_start timestamptz;
  v_count integer;
begin
  if v_key = '' then
    raise exception '限流 key 不能为空' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds <= 0 then
    raise exception '限流窗口必须为正整数秒' using errcode = '22023';
  end if;
  if p_limit is null or p_limit <= 0 then
    return false;
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into app_private.rate_limit_buckets as b (bucket_key, window_start, hit_count)
  values (v_key, v_window_start, 1)
  on conflict (bucket_key, window_start) do update
    set hit_count = b.hit_count + 1
  returning hit_count into v_count;

  return v_count <= p_limit;
end
$$;

create or replace function app_private.prune_rate_limits(p_keep_seconds integer default 86400)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_keep_seconds is null or p_keep_seconds < 60 then
    raise exception '限流保留期不能少于 60 秒' using errcode = '22023';
  end if;

  delete from app_private.rate_limit_buckets
  where window_start < now() - make_interval(secs => p_keep_seconds);

  get diagnostics v_count = row_count;
  return v_count;
end
$$;

revoke all on function app_private.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function app_private.prune_rate_limits(integer) from public, anon, authenticated;
grant execute on function app_private.consume_rate_limit(text, integer, integer) to service_role;
grant execute on function app_private.prune_rate_limits(integer) to service_role;
