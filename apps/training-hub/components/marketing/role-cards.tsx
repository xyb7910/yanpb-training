import { ShieldCheck, UserCog, GraduationCap } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@yanpb/ui";

const ROLES = [
  {
    icon: <UserCog className="size-4" />,
    title: "教练",
    description: "把重复的组题、分发与统计交给系统，专注教学与讲评。",
    points: [
      "从统一题库与公开市场快速组装题单",
      "一次发布到多个班级，自动去重接收人",
      "审核外部 OJ 提交凭证，掌握真实完成情况",
      "查看班级与学生的训练分析",
    ],
  },
  {
    icon: <GraduationCap className="size-4" />,
    title: "学生",
    description: "一个入口看清今天要做什么，做完直接登记。",
    points: [
      "接收教练分发的训练任务与模拟赛",
      "跳转外部 OJ 做题，登记提交链接与自报结果",
      "查看审核结果与训练进度",
      "按机构邀请码加入，无需自建账号体系",
    ],
  },
  {
    icon: <ShieldCheck className="size-4" />,
    title: "机构管理员",
    description: "多教练、多班级协作，数据严格隔离。",
    points: [
      "邀请教练与学生，按角色分配权限",
      "多个教练共同管理同一班级",
      "跨机构数据隔离，成员只看自己机构",
      "机构资料与成员角色集中管理",
    ],
  },
] as const;

/** 角色价值区：教练 / 学生 / 机构管理员。 */
export function RoleSection() {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {ROLES.map((role) => (
        <Card key={role.title} className="h-full">
          <CardHeader>
            <div className="mb-2 grid size-9 place-items-center rounded-lg bg-accent/10 text-accent">{role.icon}</div>
            <CardTitle>{role.title}</CardTitle>
            <CardDescription>{role.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {role.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
