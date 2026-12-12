import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@yanpb/ui";
import { ActionDialog } from "@/features/orgs/components/action-dialog";
import { setClassStatusAction } from "@/features/classes/actions";

/** Archive / restore a class. Managers only; RLS enforces the same rule. */
export function ArchiveClassDialog({
  orgSlug,
  classId,
  status,
  className,
}: {
  orgSlug: string;
  classId: string;
  status: "active" | "archived";
  className: string;
}) {
  const archived = status === "archived";

  return (
    <ActionDialog
      trigger={
        archived ? (
          <Button variant="outline">
            <ArchiveRestore className="size-4" />
            恢复班级
          </Button>
        ) : (
          <Button variant="outline">
            <Archive className="size-4" />
            归档班级
          </Button>
        )
      }
      title={archived ? `恢复班级「${className}」` : `归档班级「${className}」`}
      description={
        archived
          ? "恢复后班级成员与任务重新变为可编辑状态。"
          : "归档后班级变为只读：不能分发新任务，成员与历史数据保留，可随时恢复。"
      }
      confirmLabel={archived ? "恢复班级" : "归档班级"}
      confirmVariant={archived ? "default" : "destructive"}
      successMessage={archived ? "班级已恢复" : "班级已归档"}
      action={setClassStatusAction}
      hiddenFields={{ orgSlug, classId, status: archived ? "active" : "archived" }}
    />
  );
}
