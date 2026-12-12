/**
 * CSV export for the platform audit log (GET route handler).
 *
 * Authorization: `requirePlatformStaff()` runs first — a caller without a
 * platform role receives a 404 before any data is read (RLS is the second line
 * of defence for the query itself). Results are capped at 5000 rows.
 *
 * Auditing the export: the permission matrix (§1.2 rule 5) classifies data
 * export as a P-level audited operation. `training.audit_logs` is append-only
 * and has no client INSERT policy, so the audit row is appended with the
 * service-role client — only after `requirePlatformStaff()` succeeded, only a
 * handful of non-sensitive fields (filter summary + row count), and failures
 * never block the download (they are logged).
 */
import { requirePlatformStaff } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { logServerError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatAuditSummary } from "@/features/admin/display";
import { readDateParam, readSearch, readUuidParam } from "@/features/admin/params";
import { AUDIT_EXPORT_LIMIT, exportAdminAuditLogs, type AdminAuditFilters } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

/** RFC 4180 cell + guards against spreadsheet formula injection. */
function csvCell(value: string): string {
  let text = value;
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvLine(cells: string[]): string {
  return cells.map(csvCell).join(",");
}

async function auditExport(actorId: string, filters: AdminAuditFilters, rowCount: number): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.schema("training").from("audit_logs").insert({
      org_id: null,
      actor_id: actorId,
      action: "platform.audit.exported",
      object_type: "audit_logs",
      object_id: null,
      before_summary: null,
      after_summary: {
        row_count: rowCount,
        filter_action: filters.action || null,
        filter_org_id: filters.orgId,
        filter_from: filters.from,
        filter_to: filters.to,
      },
    });
    if (error) logServerError("admin.audit.export_audit", error);
  } catch (error) {
    // Missing service-role key must never break the export itself.
    logServerError("admin.audit.export_audit", error);
  }
}

export async function GET(request: Request) {
  const session = await requirePlatformStaff();

  const url = new URL(request.url);
  const params: Record<string, string> = Object.fromEntries(url.searchParams.entries());

  const filters = {
    action: readSearch(params, "action", 80),
    orgId: readUuidParam(params, "org"),
    from: readDateParam(params, "from"),
    to: readDateParam(params, "to"),
  };

  const result = await exportAdminAuditLogs(filters);
  if (result.error) {
    return new Response(`导出失败：${result.error}`, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  await auditExport(session.user.id, filters, result.rows.length);

  const lines = [
    csvLine([
      "时间（Asia/Shanghai）",
      "操作者",
      "机构",
      "动作",
      "对象类型",
      "对象ID",
      "摘要",
    ]),
  ];
  for (const row of result.rows) {
    lines.push(
      csvLine([
        formatDateTime(row.log.created_at),
        row.actorName ?? "系统",
        row.orgName ?? "",
        row.log.action,
        row.log.object_type ?? "",
        row.log.object_id ?? "",
        formatAuditSummary(row.log),
      ]),
    );
  }

  // UTF-8 BOM so Excel opens the file with correct Chinese encoding.
  const body = `\uFEFF${lines.join("\r\n")}\r\n`;
  const dateStamp = new Date().toISOString().slice(0, 10);

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-logs-${dateStamp}.csv"`,
      "Cache-Control": "no-store",
      "X-Export-Rows": String(result.rows.length),
      "X-Export-Truncated": result.truncated ? "true" : "false",
      "X-Export-Limit": String(AUDIT_EXPORT_LIMIT),
    },
  });
}
