import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cn,
} from "@yanpb/ui";

export const metadata: Metadata = {
  title: "定价与套餐",
  description: "Yanpb Training Hub 的免费版、机构版与旗舰版说明；按团队规模选择训练方案。",
};

type Plan = {
  name: string;
  audience: string;
  price: string;
  priceHint: string;
  cta: string;
  href: string;
  featured?: boolean;
  features: string[];
};

const PLANS: readonly Plan[] = [
  {
    name: "免费版",
    audience: "个人教练、社团与试用团队",
    price: "免费",
    priceHint: "适合首次组织训练的团队",
    cta: "免费注册",
    href: "/register",
    features: [
      "创建 1 个机构并邀请教练、学生",
      "统一题库：平台题目浏览与按 URL 导入",
      "题单编辑、发布版本与历史版本回溯",
      "任务分发到班级，学生接收与提交登记",
      "外部 OJ 提交凭证登记与教练审核",
    ],
  },
  {
    name: "机构版",
    audience: "培训学校、校队与多教练协作团队",
    price: "按机构规模配置",
    priceHint: "席位与额度在开通时确认",
    cta: "注册并创建机构",
    href: "/register",
    featured: true,
    features: [
      "多教练共同管理班级与题单",
      "多班级分发与接收人去重",
      "题单公开上架（平台审核通过后进入市场）",
      "模拟赛组织、榜单与成绩确认",
      "班级 / 学生 / 知识点训练分析",
      "机构角色与成员管理，跨机构数据隔离",
    ],
  },
  {
    name: "旗舰版",
    audience: "学校、大型机构与需要定制治理的团队",
    price: "定制",
    priceHint: "按部署方式与治理需求协商",
    cta: "注册后联系开通",
    href: "/register",
    features: [
      "包含机构版的全部训练流程能力",
      "机构级审计日志与数据导出",
      "额度、席位与权限策略定制",
      "部署与数据备份方案协商",
    ],
  },
] as const;

export default function PricingPage() {
  return (
    <div className="page-container py-14 sm:py-20">
      <div className="mx-auto max-w-2xl space-y-4 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">选择适合团队的训练方案</h1>
        <p className="text-base leading-7 text-muted-foreground">
          所有方案均支持题单管理、任务分发与提交审核。在线计费尚未开放。
        </p>
      </div>

      <div className="mt-10 grid gap-5 lg:grid-cols-3">
        {PLANS.map((plan) => (
          <Card
            key={plan.name}
            className={cn(
              "relative isolate flex h-full flex-col overflow-hidden rounded-2xl p-2",
              plan.featured ? "border-primary shadow-xl shadow-primary/10" : undefined,
            )}
          >
            <CardHeader className="relative isolate mb-6 overflow-hidden rounded-xl bg-muted/50">
              <span className="contours" aria-hidden />
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">{plan.name}</CardTitle>
                {plan.featured ? <Badge variant="success">推荐</Badge> : null}
              </div>
              <CardDescription>{plan.audience}</CardDescription>
              <div className="pt-2">
                <p className="text-3xl font-bold tracking-tight">{plan.price}</p>
                <p className="text-xs text-muted-foreground">{plan.priceHint}</p>
              </div>
            </CardHeader>

            <CardContent className="flex-1 space-y-4">
              <ul className="space-y-4 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <span className="text-muted-foreground">{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>

            <CardFooter>
              <Button
                className="h-11 w-full"
                variant={plan.featured ? "default" : "outline"}
                asChild
              >
                <Link href={plan.href}>{plan.cta}</Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      <div className="mx-auto mt-10 max-w-3xl space-y-3 text-center text-sm leading-6 text-muted-foreground">
        <p>机构版与旗舰版的席位、额度、定制功能和价格需在开通前确认。当前不支持在线购买。</p>
        <p>学生在外部 OJ 做题，登记凭证后由教练审核。平台不代登录或自动判题。</p>
        <Link href="/marketplace" className="inline-flex items-center text-primary hover:underline">
          浏览公开题单 →
        </Link>
      </div>
    </div>
  );
}
