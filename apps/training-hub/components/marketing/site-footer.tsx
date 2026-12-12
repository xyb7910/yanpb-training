import Link from "next/link";
import { Brand } from "@/components/shell/brand";

const FOOTER_GROUPS: ReadonlyArray<{
  title: string;
  links: ReadonlyArray<{ href: string; label: string }>;
}> = [
  {
    title: "产品",
    links: [
      { href: "/marketplace", label: "题单市场" },
      { href: "/pricing", label: "套餐与定价" },
      { href: "/register", label: "免费注册" },
    ],
  },
  {
    title: "账号",
    links: [
      { href: "/login", label: "登录" },
      { href: "/register", label: "创建账号" },
      { href: "/forgot-password", label: "找回密码" },
    ],
  },
];

/** 公共站页脚。 */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-muted/20">
      <div className="page-container grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3">
          <Brand />
          <p className="max-w-xs text-sm text-muted-foreground">
            面向信息学竞赛教练与学员的训练管理平台：统一题库、题单版本、多班级分发、外部 OJ 提交登记与教练审核。
          </p>
          <p className="text-xs text-muted-foreground">不提供自研判题；外部 OJ 成绩以提交凭证与教练审核为准。</p>
        </div>

        {FOOTER_GROUPS.map((group) => (
          <div key={group.title} className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-foreground">{group.title}</p>
            <ul className="space-y-1.5">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-foreground">平台说明</p>
          <p className="text-sm text-muted-foreground">
            公开题单市场只展示审核通过的题单版本，展示作者展示名与许可声明，不暴露机构成员、学生等内部信息。
          </p>
          <p className="text-xs text-muted-foreground">学生账号由教练或机构管理员通过邀请码加入，不支持自助加入机构。</p>
        </div>
      </div>

      <div className="border-t border-border/70 py-4">
        <div className="page-container flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Yanpb Training Hub · 信息学竞赛训练管理平台</p>
          <p>所有训练数据由所属机构管理；平台按最小必要原则采集信息。</p>
        </div>
      </div>
    </footer>
  );
}
