"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { VISIBILITIES, VISIBILITY_LABELS, type VisibilityName } from "@yanpb/shared-types";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import { buildTrainingSetsHref } from "../lib/list-params";
import type { TrainingSetListParams } from "../lib/types";

const ALL = "__all__";

/** Client filter bar for the training-set list (URL search params drive the server query). */
export function TrainingSetFiltersBar({ params }: { params: TrainingSetListParams }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.q);
  const [visibility, setVisibility] = useState(params.visibility ?? ALL);

  function navigate(next: { q?: string; visibility?: string }) {
    const visibilityValue = next.visibility ?? visibility;
    const nextParams: TrainingSetListParams = {
      q: (next.q ?? q).trim(),
      visibility:
        visibilityValue !== ALL && (VISIBILITIES as readonly string[]).includes(visibilityValue)
          ? (visibilityValue as VisibilityName)
          : undefined,
      page: 1,
      trash: params.trash,
    };
    startTransition(() => router.push(buildTrainingSetsHref(nextParams)));
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center">
      <form
        className="flex flex-1 gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          navigate({ q });
        }}
      >
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="搜索题单标题"
          aria-label="搜索题单"
          maxLength={120}
        />
        <Button type="submit" variant="outline" size="icon" aria-label="搜索" disabled={pending}>
          <Search className="size-4" />
        </Button>
      </form>

      <Select
        value={visibility}
        onValueChange={(value) => {
          setVisibility(value);
          navigate({ visibility: value });
        }}
      >
        <SelectTrigger className="h-9 sm:w-44" aria-label="按可见性筛选">
          <SelectValue placeholder="全部可见性" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部可见性</SelectItem>
          {VISIBILITIES.map((item) => (
            <SelectItem key={item} value={item}>
              {VISIBILITY_LABELS[item]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          setQ("");
          setVisibility(ALL);
          startTransition(() =>
            router.push(params.trash ? "/coach/training-sets?trash=1" : "/coach/training-sets"),
          );
        }}
      >
        重置
      </Button>
    </div>
  );
}
