"use client";

import { useEffect } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { Alert, Button, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { toggleFavoriteAction } from "@/features/marketplace/actions";

/** 收藏 / 取消收藏按钮。成功后刷新服务端组件以同步真实收藏状态。 */
export function FavoriteButton({ trainingSetId, isFavorite }: { trainingSetId: string; isFavorite: boolean }) {
  const [state, formAction, isPending] = useActionState(toggleFavoriteAction, IDLE_ACTION_STATE);
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="trainingSetId" value={trainingSetId} />
      <input type="hidden" name="intent" value={isFavorite ? "remove" : "add"} />
      <Button type="submit" variant={isFavorite ? "secondary" : "outline"} disabled={isPending}>
        {isPending ? (
          <Spinner label={isFavorite ? "正在取消…" : "正在收藏…"} />
        ) : isFavorite ? (
          <>
            <BookmarkCheck className="size-4" aria-hidden />
            已收藏
          </>
        ) : (
          <>
            <Bookmark className="size-4" aria-hidden />
            收藏
          </>
        )}
      </Button>
      {state.status === "error" ? (
        <Alert variant="error" title="操作失败">
          {state.message}
        </Alert>
      ) : null}
    </form>
  );
}
