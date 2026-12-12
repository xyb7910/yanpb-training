import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@yanpb/ui";
import { ThemeScript } from "@/components/theme/theme-script";

export const metadata: Metadata = {
  title: {
    default: "Yanpb Training Hub · 信息学竞赛训练管理平台",
    template: "%s · Yanpb Training Hub",
  },
  description:
    "多机构信息学竞赛训练管理 SaaS：统一题库、题单版本、多班级分发、外部 OJ 提交登记、教练审核、模拟赛与训练分析。",
  applicationName: "Yanpb Training Hub",
  keywords: ["信息学竞赛", "OI", "CSP", "NOIP", "GESP", "题单", "训练管理", "SaaS"],
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#070d17" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
