import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/env";
import { createServerClient } from "@/lib/supabase/server";

/**
 * 健康检查（/api/health）。
 *
 * 只暴露“是否配置 / 数据库是否可达”的布尔与枚举值，绝不返回 URL、密钥或错误原文。
 * 数据库不可用时返回 `degraded` 但 HTTP 仍为 200，方便探针区分“进程存活”与“依赖降级”。
 */
export const dynamic = "force-dynamic";

type HealthPayload = {
  status: "ok" | "degraded";
  supabaseConfigured: boolean;
  database: "up" | "down" | "unconfigured";
  timestamp: string;
};

async function checkDatabase(): Promise<"up" | "down"> {
  try {
    const supabase = await createServerClient();
    // 轻量探针：只做 count(head)，不取行数据；RLS 下 count 失败也会被视为不可用。
    const { error } = await supabase
      .schema("training")
      .from("oj_platforms")
      .select("id", { count: "exact", head: true });
    return error ? "down" : "up";
  } catch {
    // 网络失败 / 环境变量异常等：记录为数据库不可用，不向外泄露异常细节。
    return "down";
  }
}

export async function GET(): Promise<NextResponse<HealthPayload>> {
  const supabaseConfigured = hasSupabaseEnv();

  if (!supabaseConfigured) {
    return NextResponse.json<HealthPayload>({
      status: "degraded",
      supabaseConfigured: false,
      database: "unconfigured",
      timestamp: new Date().toISOString(),
    });
  }

  const database = await checkDatabase();

  return NextResponse.json<HealthPayload>({
    status: database === "up" ? "ok" : "degraded",
    supabaseConfigured,
    database,
    timestamp: new Date().toISOString(),
  });
}
