import Link from "next/link";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@yanpb/ui";

/** 认证页统一卡片容器：标题 + 说明 + 表单 + 底部说明。 */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Card className="rounded-xl shadow-lg shadow-primary/5 sm:p-3">
      <CardHeader className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
      {footer ? (
        <CardFooter className="justify-center border-t border-border pt-4 text-center text-xs text-muted-foreground">
          {footer}
        </CardFooter>
      ) : null}
    </Card>
  );
}

/** 认证页底部的返回首页 / 市场入口，避免用户进入死胡同。 */
export function AuthBackLinks() {
  return (
    <span>
      返回
      <Link href="/" className="mx-1 text-primary hover:underline">
        首页
      </Link>
      或浏览
      <Link href="/marketplace" className="mx-1 text-primary hover:underline">
        公开题单市场
      </Link>
    </span>
  );
}
