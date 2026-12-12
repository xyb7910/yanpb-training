import { Badge, Card } from "@yanpb/ui";

function Bar({ className }: { className?: string }) {
  return <div className={`rounded bg-muted-foreground/20 ${className ?? "h-2 w-full"}`} aria-hidden />;
}

/**
 * 落地页的产品界面示意图。
 * 纯 CSS 结构，不使用任何数据库数据或统计数字，避免伪造真实内容。
 */
export function ProductPreview() {
  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute -inset-4 rounded-3xl bg-gradient-to-br from-primary/20 via-transparent to-accent/20 blur-2xl"
      />
      <Card className="relative overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-destructive/60" aria-hidden />
          <span className="size-2.5 rounded-full bg-warning/60" aria-hidden />
          <span className="size-2.5 rounded-full bg-success/60" aria-hidden />
          <span className="ml-2 text-xs text-muted-foreground">教练工作台 · 题单编辑器</span>
          <Badge variant="success" className="ml-auto">
            草稿自动保存
          </Badge>
        </div>

        <div className="grid gap-px bg-border sm:grid-cols-[1.1fr_1.5fr_1fr]">
          <div className="space-y-2.5 bg-card p-3.5">
            <p className="text-xs font-medium text-muted-foreground">统一题库</p>
            <div className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5">
              <span className="size-3 rounded-sm border border-border" aria-hidden />
              <span className="text-[11px] text-muted-foreground">平台 / 编号 / 标题</span>
            </div>
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">OJ</span>
                  <Bar className="h-1.5 w-14" />
                </div>
                <Bar className="h-2 w-4/5" />
                <Bar className="h-1.5 w-1/2" />
              </div>
            ))}
          </div>

          <div className="space-y-2.5 bg-card p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">题单分组与题目</p>
              <span className="text-[10px] text-muted-foreground">拖拽排序</span>
            </div>
            <div className="space-y-1.5 rounded-md border border-border/70 p-2">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-primary" aria-hidden />
                <span className="text-[11px] text-foreground">基础训练</span>
              </div>
              {[0, 1].map((index) => (
                <div key={index} className="flex items-center gap-2 rounded bg-muted/30 px-2 py-1.5">
                  <Bar className="h-1.5 w-8" />
                  <Bar className="h-1.5 flex-1" />
                  <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">必做</span>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 rounded-md border border-border/70 p-2">
              <div className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-accent" aria-hidden />
                <span className="text-[11px] text-foreground">提高训练</span>
              </div>
              {[0, 1].map((index) => (
                <div key={index} className="flex items-center gap-2 rounded bg-muted/30 px-2 py-1.5">
                  <Bar className="h-1.5 w-8" />
                  <Bar className="h-1.5 flex-1" />
                  <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">选做</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 bg-card p-3.5">
            <p className="text-xs font-medium text-muted-foreground">题单属性</p>
            <div className="space-y-1.5">
              <p className="text-[10px] text-muted-foreground">可见性</p>
              <div className="rounded-md border border-border bg-background px-2 py-1.5 text-[11px] text-foreground">机构内共享</div>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] text-muted-foreground">版本</p>
              <div className="rounded-md border border-border bg-background px-2 py-1.5 text-[11px] text-foreground">
                历史版本不可修改
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] text-muted-foreground">发布对象</p>
              <div className="flex flex-wrap gap-1">
                <Badge variant="outline">班级 A</Badge>
                <Badge variant="outline">班级 B</Badge>
                <Badge variant="outline">班级 C</Badge>
              </div>
            </div>
            <div className="rounded-md bg-primary px-2 py-1.5 text-center text-[11px] font-medium text-primary-foreground">
              发布并分发
            </div>
          </div>
        </div>
      </Card>
      <p className="mt-3 text-center text-xs text-muted-foreground">产品界面结构示意（非真实数据）</p>
    </div>
  );
}
