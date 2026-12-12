const STEPS = [
  {
    title: "建题库",
    description: "按 URL 批量导入洛谷 / Codeforces / AtCoder 题目，自动解析平台与编号并去重；也可手动录入自定义题目。",
  },
  {
    title: "组题单并发布版本",
    description: "把题目组织成分组题单（基础 / 核心必做 / 提高 / 综合 / 挑战），发布为不可修改的历史版本，随时回溯。",
  },
  {
    title: "一次分发多个班级",
    description: "选择题单版本与目标班级，系统去重生成学生接收记录；同一学生跨多个班级也只收到一次任务。",
  },
  {
    title: "登记、审核与复盘",
    description: "学生跳转外部 OJ 做题并登记提交链接，教练审核后进度自动更新；模拟赛与训练数据进入分析视图。",
  },
] as const;

/** 训练工作流 4 步。 */
export function WorkflowSteps() {
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((step, index) => (
        <li key={step.title} className="relative rounded-lg border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {index + 1}
            </span>
            <h3 className="text-sm font-semibold">{step.title}</h3>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
        </li>
      ))}
    </ol>
  );
}
