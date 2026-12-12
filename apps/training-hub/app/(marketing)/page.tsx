import { getSession } from "@/lib/auth/session";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  Files,
  ListChecks,
  School,
  Send,
  Users,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@yanpb/ui";
import { Hero } from "@/components/marketing/hero";

export const metadata: Metadata = { title: "信息学竞赛训练管理平台" };

const workflows = [
  {
    role: "教练",
    steps: [
      [Files, "创建分层题单", "将题目分为必做、选做和挑战三组。", "/coach/training-sets/create"],
      [Send, "分发训练任务", "选择多个班级，统一设置截止时间。", "/coach/assignments"],
      [ClipboardCheck, "审核学生提交", "核对 OJ 凭证，确认成绩并写下评语。", "/coach/submissions"],
    ],
  },
  {
    role: "学生",
    steps: [
      [ListChecks, "查看我的任务", "按截止时间安排训练，从题目链接进入外部 OJ。", "/student/tasks"],
      [
        BookOpen,
        "查看提交记录",
        "在任务中登记提交后，查看审核状态与教练反馈。",
        "/student/submissions",
      ],
      [CalendarDays, "安排训练日程", "在日历中查看任务截止日期。", "/student/calendar"],
    ],
  },
  {
    role: "机构",
    steps: [
      [School, "创建机构", "设置机构名称与标识，建立团队工作区。", "/org/new"],
      [Users, "选择机构", "打开训练中心的机构菜单，选择要管理的团队。", "/student/home"],
      [ChartColumn, "查看训练分析", "有教练权限的成员可查看班级和学生进度。", "/coach/analytics"],
    ],
  },
] as const;

export default async function LandingPage() {
  const session = await getSession();
  return (
    <>
      <Hero />
      <section id="capabilities" className="page-container scroll-mt-20 pt-10 pb-16 lg:pt-12">
        <Tabs defaultValue="教练">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-[26px] font-bold tracking-tight">训练工作台</h2>
            <TabsList
              aria-label="选择角色"
              className="h-auto gap-1 rounded-full border bg-card p-1"
            >
              {workflows.map(({ role }) => (
                <TabsTrigger
                  key={role}
                  value={role}
                  className="min-h-9 rounded-full px-6 data-[state=active]:bg-foreground data-[state=active]:text-background"
                >
                  {role}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {workflows.map(({ role, steps }) => (
            <TabsContent key={role} value={role} className="mt-6 grid gap-5 md:grid-cols-3">
              {steps.map(([Icon, title, description, href], index) => (
                <Link
                  key={href}
                  href={session ? href : `/login?next=${encodeURIComponent(href)}`}
                  prefetch={false}
                  className="desk-link group relative isolate overflow-hidden rounded-2xl border bg-card p-6 lg:p-7"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="size-6 text-primary" strokeWidth={1.8} />
                    <h3 className="text-lg font-semibold lg:text-xl">{title}</h3>
                  </div>
                  <p className="mt-3 max-w-[18em] text-pretty text-sm leading-6 text-muted-foreground">
                    {description}
                  </p>
                  <ArrowRight
                    aria-hidden
                    className="mt-6 size-5 text-primary transition-transform group-hover:translate-x-1"
                  />
                  <span aria-hidden className="contours" data-variant={index} />
                </Link>
              ))}
            </TabsContent>
          ))}
        </Tabs>
        <p className="mt-5 text-sm text-muted-foreground">
          登录后可进入对应工作区。学生可使用教练提供的邀请码加入班级。
        </p>
      </section>
    </>
  );
}
