import Link from "next/link";
import { ArrowRight, Library, Terminal } from "lucide-react";
import { Button } from "@yanpb/ui";
import { ProductPreview } from "./product-preview";

export function Hero() {
  return (
    <section className="training-stage overflow-hidden">
      <div className="page-container grid items-center gap-3 pt-12 md:grid-cols-[1fr_1fr] md:py-12 lg:py-14">
        <div className="relative z-10">
          <p className="kicker flex items-center gap-2 font-mono text-sm font-semibold tracking-widest">
            <Terminal aria-hidden className="size-5" /> 信息学竞赛训练平台
          </p>
          <h1 className="mt-5 text-[clamp(2.15rem,5vw,4.25rem)] leading-[1.18] font-bold tracking-tight">
            一份题单，
            <br />
            <span>多班同步训练</span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-8">
            教练分层组题，一次发布到多个班级。学生在外部 OJ
            做题后登记提交，教练审核通过后即可跟踪完成进度。
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" asChild className="start h-12 px-4 font-semibold sm:px-6">
              <Link href="/register">
                免费注册 <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild className="browse h-12 px-4 sm:px-6">
              <Link href="/marketplace">
                <Library /> 题单市场
              </Link>
            </Button>
          </div>
        </div>
        <ProductPreview />
      </div>
    </section>
  );
}
