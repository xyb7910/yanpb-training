import { BarChart, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@yanpb/ui";
import type { ContestItemStatRow, ScoreDistributionBucket } from "../queries";

/**
 * 赛后复盘：每题通过人数 + 学生得分分布（服务端渲染的轻量 BarChart）。
 */
export function ContestReview({
  itemStats,
  distribution,
  participantCount,
}: {
  itemStats: ContestItemStatRow[];
  distribution: ScoreDistributionBucket[];
  participantCount: number;
}) {
  const itemData = itemStats.map((row, index) => ({
    label: `${index + 1}. ${row.item.title_snapshot}`,
    value: row.verifiedStudents,
    hint: `${row.verifiedStudents}/${row.submittedStudents} 人通过`,
  }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>每题通过人数</CardTitle>
          <CardDescription>
            统计口径：已审核通过（verified）的去重学生数；共 {itemStats.length} 题、{participantCount} 名参赛学生。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {itemStats.length === 0 ? (
            <EmptyState title="比赛还没有题目" description="题目快照来自来源题单已发布版本。" className="py-8" />
          ) : (
            <BarChart data={itemData} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>学生得分分布</CardTitle>
          <CardDescription>以榜首得分为基准划分区间；未得分学生计入 0 分档。</CardDescription>
        </CardHeader>
        <CardContent>
          {distribution.length === 0 ? (
            <EmptyState title="暂无得分数据" description="比赛结束并确认成绩后，这里会显示得分分布。" className="py-8" />
          ) : (
            <BarChart data={distribution.map((bucket) => ({ label: bucket.label, value: bucket.value, hint: `${bucket.value} 人` }))} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
