import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, cn } from "@yanpb/ui";

export const metadata: Metadata = {
  title: "定价与套餐",
  description: "Yanpb Training Hub 的免费版、机构版与旗舰版说明；额度与计费接口预留，本页不构成报价承诺。",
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
  reserved?: string[];
};

const PLANS: readonly Plan[] = [
  {
    name: "免费版",
    audience: "个人教练、社团与试用团队",
    price: "免费",
    priceHint: "用于熟悉平台与跑通训练流程",
    cta: "免费注册",
    href: "/register",
    features: [
      "创建 1 个机构并邀请教练、学生",
      "统一题库：平台题目浏览与按 URL 导入",
      "题单编辑、发布版本与历史版本回溯",
      "任务分发到班级，学生接收与提交登记",
      "外部 OJ 提交凭证登记与教练审核",
    ],
    reserved: ["班级数 / 学员数 / 题单数默认额度（额度接口预留）"],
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
    reserved: ["席位数与班级 / 学员配额可配置（额度接口预留）"],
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
    reserved: ["专属部署与额度定制接口（预留，未上线）"],
  },
] as const;

export default function PricingPage() {
  return (
    <div className="page-container py-14 sm:py-20">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="text-xs font-medium tracking-wide text-primary">定价</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">按团队规模选择合适的套餐</h1>
        <p className="text-sm text-muted-foreground">
          平台以机构为单位组织训练数据。所有套餐共享同一套题库、题单版本、任务分发与审核流程；
          额度与计费能力尚未上线，已通过额度接口预留。
        </p>
      </div>

      <div className="mt-10 grid gap-5 lg:grid-cols-3">
        {PLANS.map((plan) => (
          <Card
            key={plan.name}
            className={cn(
              "flex h-full flex-col",
              plan.featured ? "border-primary/50 shadow-md ring-1 ring-primary/20" : undefined,
            )}
          >
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">{plan.name}</CardTitle>
                {plan.featured ? <Badge variant="success">推荐</Badge> : null}
              </div>
              <CardDescription>{plan.audience}</CardDescription>
              <div className="pt-2">
                <p className="text-2xl font-semibold tracking-tight">{plan.price}</p>
                <p className="text-xs text-muted-foreground">{plan.priceHint}</p>
              </div>
            </CardHeader>

            <CardContent className="flex-1 space-y-4">
              <ul className="space-y-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <span className="text-muted-foreground">{feature}</span>
                  </li>
                ))}
              </ul>
              {plan.reserved && plan.reserved.length > 0 ? (
                <div className="rounded-md border border-dashed border-border bg-muted/30 p-3">
                  <p className="text-xs font-medium text-foreground">额度与计费（接口预留）</p>
                  <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
                    {plan.reserved.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>

            <CardFooter>
              <Button
                className="w-full"
                variant={plan.featured ? "default" : "outline"}
                asChild
              >
                <Link href={plan.href}>{plan.cta}</Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      <div className="mx-auto mt-10 max-w-3xl space-y-4">
        <Alert variant="info" title="关于额度与报价">
          班级数、学员数、题单数、席位等额度与计费规则尚未上线，数据库中已预留额度接口；
          本页仅说明套餐定位，不构成报价或功能承诺。具体可用功能与额度以开通时与平台确认的结果为准。
        </Alert>
        <Alert variant="warning" title="平台不提供的能力">
          平台不做自研判题，不代为登录外部 OJ，也不承诺抓取第三方 OJ 的实时成绩；
          外部 OJ 的提交与成绩以学生登记的凭证与教练审核为准。
        </Alert>
      </div>

      <div className="mt-10 text-center">
        <p className="text-sm text-muted-foreground">
          还不确定？
          <Link href="/marketplace" className="mx-1 text-primary hover:underline">
            先浏览公开题单市场
          </Link>
          或
          <Link href="/login" className="mx-1 text-primary hover:underline">
            登录已有账号
          </Link>
          。
        </p>
      </div>
    </div>
  );
}
