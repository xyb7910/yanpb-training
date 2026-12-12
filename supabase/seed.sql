-- supabase/seed.sql — 仅本地开发参考数据
--
-- 严格规则：
--   * 只放"参考数据"（OJ 平台、知识点/竞赛标签），与 0109_reference_data.sql 保持一致且幂等；
--   * 不 seed 任何用户 / 机构 / 班级 / 题单 / 任务 —— 避免"假数据冒充真实数据"；
--   * 平台管理员 bootstrap 必须用一次性 SQL（需管理员邮箱），不走注册、不进 seed。
--
-- 生产环境只执行 0109 迁移中的参考数据，不执行本文件。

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
  ('csp', 'CSP 认证', 'https://www.noi.cn', array['noi.cn', 'www.noi.cn'], null),
  ('noip', 'NOIP 联赛', 'https://www.noi.cn', array['noi.cn', 'www.noi.cn'], null),
  ('gesp', 'GESP 等级考试', 'https://gesp.ccf.org.cn', array['gesp.ccf.org.cn'], null),
  ('noi', 'NOI 全国赛', 'https://www.noi.cn', array['noi.cn', 'www.noi.cn'], null),
  ('custom', '自建 OJ', 'https://example.com', '{}'::text[], null)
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

-- 平台管理员 bootstrap（示例，勿在本文件执行）：
--   insert into public.platform_roles (user_id, role, note)
--   select id, 'platform_admin', 'initial bootstrap'
--   from auth.users where email = '<admin-email>'
--   on conflict (user_id, role) do nothing;
