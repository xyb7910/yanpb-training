-- 0401_index_optimization.sql
-- 阶段：Phase 5 — 索引优化（面向真实查询模式的补充索引）
-- 依赖：0001–0303
--
-- 均为幂等 `create index if not exists`，不重建/不删除既有索引。
-- 目标：
--   * 教练审核队列：待审提交按机构 + 时间；
--   * 学生任务中心：未读通知、逾期任务；
--   * 市场检索：approved 上架按分类；
--   * 班级完成率统计：接收人按班级维度（通过 student_id 索引命中）。

-- 待审核队列（机构维度）
create index if not exists student_submissions_pending_review_idx
  on training.student_submissions (org_id, created_at)
  where status = 'pending_review';

-- 未读通知（红点查询）
create index if not exists notifications_unread_idx
  on training.notifications (user_id, created_at desc)
  where read_at is null;

-- 已发布任务按截止时间（学生任务中心）
create index if not exists assignments_published_due_idx
  on training.assignments (org_id, due_at)
  where status = 'published';

-- 已完成接收记录（班级完成率聚合）
create index if not exists assignment_recipients_completed_idx
  on training.assignment_recipients (assignment_id)
  where status = 'completed';

-- 市场检索：approved 上架按分类 + 更新时间
create index if not exists training_set_publications_approved_idx
  on training.training_set_publications (category, updated_at desc)
  where status = 'approved';

-- 审计按对象追查
create index if not exists audit_logs_object_idx
  on training.audit_logs (object_type, object_id, created_at desc)
  where object_id is not null;

-- 题单版本发布记录（按发布时间倒序取最新）
create index if not exists training_set_versions_published_only_idx
  on training.training_set_versions (training_set_id, version_no desc)
  where status = 'published';

-- 教练待处理通知（按 type 过滤）
create index if not exists notifications_type_idx
  on training.notifications (user_id, type, created_at desc);
