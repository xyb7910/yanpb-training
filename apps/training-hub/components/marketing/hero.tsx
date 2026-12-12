import { getSession } from "@/lib/auth/session";
import Link from "next/link";
import { ArrowRight, LibraryBig } from "lucide-react";
import { Button } from "@yanpb/ui";

export async function Hero() {
  const session = await getSession();
  return (
    <section className="summit relative isolate overflow-hidden">
      <div className="page-container">
        <h1 className="font-bold tracking-tight">
          信息学竞赛
          <br />
          <span className="text-primary">训练管理</span>平台
        </h1>
        <p className="mt-5 max-w-[26em] text-base leading-[1.85] text-muted-foreground lg:text-[17px]">
          一份题单，分发到多个班级。
          <br />
          从外部 OJ 提交到教练审核，随时查看训练进度。
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-12 gap-3 px-5 font-semibold sm:px-7">
            <Link href={session ? "/workspace" : "/register"}>
              {session ? "进入工作区" : "免费开始"} <ArrowRight />
            </Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-12 border-input bg-card/85 px-4 sm:px-6"
          >
            <Link href="/marketplace">
              <LibraryBig />
              浏览题单
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
