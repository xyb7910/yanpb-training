-- 0013_seed_reference_phase1.sql
-- 阶段：Phase 1 — 参考数据占位
--
-- Phase 1 不 seed 任何业务数据：不创建用户、机构、班级、题单，
-- 避免"假数据冒充真实数据"。平台管理员 bootstrap 使用一次性 SQL（不进迁移）。
-- OJ 平台与标签参考数据在 0109_reference_data.sql（生产也执行）。

do $$
begin
  raise notice '0013: Phase 1 无参考数据需要写入（业务参考数据见 0109）';
end
$$;
