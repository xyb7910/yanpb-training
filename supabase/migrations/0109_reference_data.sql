-- 0109_reference_data.sql
-- 阶段：Phase 2 — 参考数据（OJ 平台 8 条 + 知识点/竞赛标签初始集）
-- 依赖：0100
--
-- 参考数据不是"假数据"：生产环境也执行（migration-plan §8）。
-- 幂等：on conflict do update；重复执行不会产生重复行。
-- 本迁移不写入任何用户 / 机构 / 班级 / 题单。

insert into training.oj_platforms (key, name, homepage_url, allowed_hosts, url_pattern)
values
  (
    'luogu', '洛谷', 'https://www.luogu.com.cn',
    array['luogu.com.cn', 'www.luogu.com.cn'],
    '^https?://(www\.)?luogu\.com\.cn/(problem|training|contest)/[A-Za-z0-9-]+'
  ),
  (
    'codeforces', 'Codeforces', 'https://codeforces.com',
    array['codeforces.com', 'www.codeforces.com'],
    '^https?://(www\.)?codeforces\.com/(problemset/problem|contest)/[0-9]+'
  ),
  (
    'atcoder', 'AtCoder', 'https://atcoder.jp',
    array['atcoder.jp'],
    '^https?://atcoder\.jp/contests/[A-Za-z0-9_-]+/tasks/[A-Za-z0-9_-]+'
  ),
  (
    'csp', 'CSP 认证', 'https://www.noi.cn',
    array['noi.cn', 'www.noi.cn'],
    null
  ),
  (
    'noip', 'NOIP 联赛', 'https://www.noi.cn',
    array['noi.cn', 'www.noi.cn'],
    null
  ),
  (
    'gesp', 'GESP 等级考试', 'https://gesp.ccf.org.cn',
    array['gesp.ccf.org.cn'],
    null
  ),
  (
    'noi', 'NOI 全国赛', 'https://www.noi.cn',
    array['noi.cn', 'www.noi.cn'],
    null
  ),
  (
    'custom', '自建 OJ', 'https://example.com',
    '{}'::text[],
    null
  )
on conflict (key) do update
  set name = excluded.name,
      homepage_url = excluded.homepage_url,
      allowed_hosts = excluded.allowed_hosts,
      url_pattern = excluded.url_pattern;

insert into training.tags (kind, name, slug)
values
  ('algorithm', '枚举', 'enum'),
  ('algorithm', '排序', 'sort'),
  ('algorithm', '二分', 'binary-search'),
  ('algorithm', '前缀和', 'prefix-sum'),
  ('algorithm', '差分', 'difference'),
  ('algorithm', '贪心', 'greedy'),
  ('algorithm', '动态规划', 'dp'),
  ('algorithm', '图论', 'graph'),
  ('algorithm', '树', 'tree'),
  ('algorithm', '并查集', 'union-find'),
  ('algorithm', '线段树', 'segment-tree'),
  ('algorithm', '字符串', 'string'),
  ('algorithm', '数论', 'number-theory'),
  ('algorithm', '组合数学', 'combinatorics'),
  ('algorithm', '计算几何', 'computational-geometry'),
  ('competition', 'CSP-J', 'csp-j'),
  ('competition', 'CSP-S', 'csp-s'),
  ('competition', 'NOIP', 'noip'),
  ('competition', 'GESP', 'gesp'),
  ('competition', 'NOI', 'noi'),
  ('competition', 'ICPC', 'icpc')
on conflict (kind, slug) do update
  set name = excluded.name;
