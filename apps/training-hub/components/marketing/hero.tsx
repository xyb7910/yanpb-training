import Link from "next/link";
import { Badge, Button } from "@yanpb/ui";
import { ProductPreview } from "@/components/marketing/product-preview";

/** 落地页 Hero：产品定位、核心 CTA 与界面示意。 */
export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 h-[28rem] w-[52rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl"
      />

      <div className="page-container relative grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div className="space-y-6">
          <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
            为信息学教练与竞赛学员设计
          </Badge>

          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[2.75rem] lg:leading-[1.15]">
            <span className="text-gradient">Yanpb Training Hub</span>
            <span className="mt-2 block text-2xl sm:text-3xl lg:text-4xl">信息学竞赛训练管理平台</span>
          </h1>

          <p className="max-w-xl text-base text-muted-foreground">
            把分散在表格、群聊与 OJ 记录里的训练流程收拢到同一个平台：统一题库与题单版本、一次分发到多个班级、
            外部 OJ 提交登记与教练审核、模拟赛组织与训练分析。
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" asChild>
              <Link href="/register">免费注册</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/marketplace">浏览题单市场</Link>
            </Button>
          </div>

          <dl className="grid max-w-xl gap-3 text-sm sm:grid-cols-3">
            {[
              { term: "统一题库", detail: "跨 OJ 平台归一管理" },
              { term: "版本化题单", detail: "历史版本不可篡改" },
              { term: "严格多租户", detail: "机构数据相互隔离" },
            ].map((item) => (
              <div key={item.term} className="rounded-lg border border-border/70 bg-card/60 px-3 py-2">
                <dt className="font-medium text-foreground">{item.term}</dt>
                <dd className="text-xs text-muted-foreground">{item.detail}</dd>
              </div>
            ))}
          </dl>

          <p className="text-xs text-muted-foreground">
            平台不提供自研判题，外部 OJ 成绩以提交凭证与教练审核为准；学生通过机构邀请码加入。
          </p>
        </div>

        <ProductPreview />
      </div>
    </section>
  );
}
