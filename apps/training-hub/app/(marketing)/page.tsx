import type { Metadata } from "next";
import Link from "next/link";
import {
  BarChart3,
  ClipboardCheck,
  GitBranch,
  Library,
  Trophy,
  Users,
} from "lucide-react";
import { Button, Separator } from "@yanpb/ui";
import { Hero } from "@/components/marketing/hero";
import { FeatureCard } from "@/components/marketing/feature-card";
import { WorkflowSteps } from "@/components/marketing/workflow";
import { RoleSection } from "@/components/marketing/role-cards";

export const metadata: Metadata = {
  title: "Yanpb Training Hub · 信息学竞赛训练管理平台",
  description:
    "面向信息学竞赛教练与学员的训练管理平台：统一题库、题单版本、多班级分发、外部 OJ 提交登记与教练审核、模拟赛与训练分析。",
};

const CAPABILITIES = [
  {
    icon: <Library className="size-4" />,
    title: "统一题库",
    description: "一个题库管理多个 OJ 平台的题目，按平台、编号、难度、知识点与比赛标签检索。",
    points: ["批量粘贴链接导入，自动解析平台与编号", "同一平台同一编号自动去重并提示冲突", "自定义平台题目由平台审核后进入题库"],
  },
  {
    icon: <GitBranch className="size-4" />,
    title: "题单版本",
    description: "题单按版本发布，历史版本不可修改，任何一次分发都能准确回溯。",
    points: ["草稿可反复编辑，发布后冻结", "分组：基础训练 / 核心必做 / 提高训练 / 综合训练 / 挑战选做", "版本发布后可作为任务与公开上架的快照"],
  },
  {
    icon: <Users className="size-4" />,
    title: "多班级分发",
    description: "一份题单同时发布给多个班级或指定学生，系统自动去重接收人。",
    points: ["同一学生处于多个班级时只生成一条接收记录", "可设开始与截止时间、是否允许逾期", "按班级分别统计完成情况"],
  },
  {
    icon: <ClipboardCheck className="size-4" />,
    title: "外部 OJ 登记与教练审核",
    description: "平台不自研判题：学生跳转外部 OJ 做题，登记提交链接，教练审核后进度才计入完成。",
    points: ["学生自报结果与已验证结果严格分离", "教练审核通过 AC 后才更新训练进度", "审核记录只追加，不可篡改"],
  },
  {
    icon: <Trophy className="size-4" />,
    title: "模拟赛",
    description: "复用题单与任务能力组织一场模拟赛，管理参赛名单、提交记录与榜单。",
    points: ["比赛与日常训练分别统计", "支持 IOI / ICPC / 自定义计分", "教练确认后形成最终榜单"],
  },
  {
    icon: <BarChart3 className="size-4" />,
    title: "训练分析",
    description: "从班级、学生与知识点三个维度观察完成率与训练趋势，发现掉队与薄弱环节。",
    points: ["班级完成率与学生进度", "知识点完成度与训练日历", "训练报告导出（按机构权限）"],
  },
] as const;

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="max-w-2xl space-y-2">
      <p className="text-xs font-medium tracking-wide text-primary">{eyebrow}</p>
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}

export default function LandingPage() {
  return (
    <>
      <Hero />

      <section id="capabilities" className="page-container scroll-mt-20 py-16 sm:py-20">
        <SectionHeading
          eyebrow="核心能力"
          title="从题库到训练分析，覆盖信息学训练全流程"
          description="每个环节都围绕同一个目标：让教练少做重复劳动，让学生看到清晰的任务与真实进度。"
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((capability) => (
            <FeatureCard
              key={capability.title}
              icon={capability.icon}
              title={capability.title}
              description={capability.description}
              points={[...capability.points]}
            />
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-muted/20">
        <div className="page-container py-16 sm:py-20">
          <SectionHeading
            eyebrow="工作流"
            title="四步完成一次规范训练"
            description="题库与题单在机构内复用，分发与统计由平台自动完成。"
          />
          <div className="mt-8">
            <WorkflowSteps />
          </div>
        </div>
      </section>

      <section className="page-container py-16 sm:py-20">
        <SectionHeading
          eyebrow="角色"
          title="每个角色都只看到自己需要的内容"
          description="权限由数据库最终裁决：前端隐藏入口，后端按机构与班级成员关系校验。"
        />
        <div className="mt-8">
          <RoleSection />
        </div>
      </section>

      <section className="border-t border-border">
        <div className="page-container py-16 sm:py-20">
          <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-8 sm:p-12">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-40" />
            <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl space-y-2">
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">把训练流程搬到同一个平台</h2>
                <p className="text-sm text-muted-foreground">
                  注册后可创建自己的机构；如果你是被邀请的学生或教练，请使用机构提供的邀请码加入。
                </p>
                <p className="text-xs text-muted-foreground">
                  平台不承诺未上线的能力；具体可用功能以当前版本与机构开通范围为准。
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" asChild>
                  <Link href="/register">免费注册</Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <Link href="/marketplace">先看看公开题单</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Separator />
    </>
  );
}
