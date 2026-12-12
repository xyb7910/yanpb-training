import { Alert, EmptyState } from "@yanpb/ui";
import { RankTable } from "@/components/charts";
import type { ContestScoreRow } from "../queries";

/**
 * 暂定排行榜：优先读 `training.v_contest_scoreboard`；
 * 视图不可用时回退到 `student_submissions` 聚合，并明确标注「视图尚未就绪」。
 */
export function ContestScoreboard({
  rows,
  itemCount,
  source,
  error,
}: {
  rows: ContestScoreRow[];
  itemCount: number;
  source: "view" | "fallback";
  error: string | null;
}) {
  return (
    <div className="space-y-3">
      {source === "fallback" ? (
        <Alert variant="warning" title="榜单视图尚未就绪">
          数据库视图 training.v_contest_scoreboard 暂不可用（{error ?? "未知原因"}
          ），已回退到「已审核提交」的临时聚合。该榜单仅供参考，正式成绩以教练确认结果为准。
        </Alert>
      ) : (
        <p className="text-xs text-muted-foreground">
          数据来源：training.v_contest_scoreboard（按总分降序，同分按罚时升序）。
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          title="还没有上榜成绩"
          description="学生审核通过的提交会进入暂定榜单；也可以在比赛结束后确认成绩生成最终榜单。"
          className="py-8"
        />
      ) : (
        <RankTable
          rows={rows.map((row, index) => ({
            id: row.studentId,
            rank: index + 1,
            label: row.displayName,
            value: `${row.totalScore} 分`,
            detail: `通过 ${row.solvedCount} / 罚时 ${row.totalPenalty}`,
            percent: itemCount > 0 ? Math.round((row.solvedCount / itemCount) * 100) : undefined,
          }))}
          valueLabel="总分"
          detailLabel="通过 / 罚时"
        />
      )}
    </div>
  );
}
