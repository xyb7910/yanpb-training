"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { OjPlatform, Tag } from "@yanpb/database-types";
import { OJ_PLATFORM_LABELS } from "@yanpb/shared-types";
import { isOjPlatformKey } from "@yanpb/shared-validation";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import { DIFFICULTY_OPTIONS, ojPlatformLabel } from "../lib/display";
import { buildProblemsHref, type ProblemFilters } from "../lib/filters";

const ALL = "__all__";

const selectTriggerClass = "h-9";

/** Client filter bar: updates URL search params so the server component re-queries. */
export function ProblemFiltersBar({
  filters,
  platforms,
  tagOptions,
}: {
  filters: ProblemFilters;
  platforms: OjPlatform[];
  tagOptions: Tag[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");
  const [platform, setPlatform] = useState(filters.platform ?? ALL);
  const [difficulty, setDifficulty] = useState(
    filters.difficulty ? String(filters.difficulty) : ALL,
  );
  const [tag, setTag] = useState(filters.tag ?? ALL);

  function navigate(next: { q?: string; platform?: string; difficulty?: string; tag?: string }) {
    const platformValue = next.platform ?? platform;
    const difficultyValue = next.difficulty ?? difficulty;
    const tagValue = next.tag ?? tag;
    const query: ProblemFilters = {
      q: (next.q ?? q).trim() || undefined,
      platform: platformValue !== ALL && isOjPlatformKey(platformValue) ? platformValue : undefined,
      difficulty: difficultyValue === ALL ? undefined : Number.parseInt(difficultyValue, 10),
      tag: tagValue === ALL ? undefined : tagValue,
      page: 1,
    };
    startTransition(() => router.push(buildProblemsHref(query)));
  }

  function reset() {
    setQ("");
    setPlatform(ALL);
    setDifficulty(ALL);
    setTag(ALL);
    startTransition(() => router.push("/coach/problems"));
  }

  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_160px_200px_auto]">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          navigate({ q });
        }}
      >
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="搜索题号 / 标题"
          aria-label="搜索题目"
          maxLength={120}
        />
        <Button type="submit" variant="outline" size="icon" aria-label="搜索" disabled={pending}>
          <Search className="size-4" />
        </Button>
      </form>

      <Select
        value={platform}
        onValueChange={(value) => {
          setPlatform(value);
          navigate({ platform: value });
        }}
      >
        <SelectTrigger className={selectTriggerClass} aria-label="按 OJ 平台筛选">
          <SelectValue placeholder="全部平台" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部平台</SelectItem>
          {platforms.map((item) => (
            <SelectItem key={item.id} value={item.key}>
              {OJ_PLATFORM_LABELS[item.key] ?? item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={difficulty}
        onValueChange={(value) => {
          setDifficulty(value);
          navigate({ difficulty: value });
        }}
      >
        <SelectTrigger className={selectTriggerClass} aria-label="按内部难度筛选">
          <SelectValue placeholder="全部难度" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部难度</SelectItem>
          {DIFFICULTY_OPTIONS.map((level) => (
            <SelectItem key={level} value={String(level)}>
              难度 {level} / 10
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={tag}
        onValueChange={(value) => {
          setTag(value);
          navigate({ tag: value });
        }}
      >
        <SelectTrigger className={selectTriggerClass} aria-label="按知识点标签筛选">
          <SelectValue placeholder="全部标签" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部标签</SelectItem>
          {tagOptions.map((item) => (
            <SelectItem key={item.id} value={item.slug}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button type="button" variant="ghost" onClick={reset} disabled={pending}>
        重置
      </Button>

      <p className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-5">
        {filters.platform ? `平台：${ojPlatformLabel(filters.platform)}` : "平台：全部"} ·{" "}
        {filters.difficulty ? `内部难度 ${filters.difficulty}/10` : "难度：全部"} ·{" "}
        {filters.tag
          ? `标签：${tagOptions.find((item) => item.slug === filters.tag)?.name ?? filters.tag}`
          : "标签：全部"}
      </p>
    </div>
  );
}
