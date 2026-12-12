"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  FormField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@yanpb/ui";
import { confirmImportAction, parseImportAction } from "../actions";
import { DIFFICULTY_OPTIONS } from "../lib/display";
import type { ImportEntry, ImportState } from "../lib/import-types";

const INITIAL: ImportState = { status: "idle" };

const selectClassName =
  "flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Two-phase URL import wizard:
 *   1. paste links → server action parses platform/external id and detects duplicates;
 *   2. edit titles/difficulty → confirm; batch upsert with `on conflict do nothing`.
 */
export function ImportWizard() {
  const [parseState, parseAction, parsePending] = useActionState(parseImportAction, INITIAL);
  const [confirmState, confirmAction, confirmPending] = useActionState(
    confirmImportAction,
    INITIAL,
  );
  const [entries, setEntries] = useState<ImportEntry[]>([]);

  useEffect(() => {
    if (parseState.status === "parsed") setEntries(parseState.entries);
  }, [parseState]);

  function updateEntry(index: number, patch: Partial<ImportEntry>) {
    setEntries((previous) =>
      previous.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)),
    );
  }

  function removeEntry(index: number) {
    setEntries((previous) => previous.filter((_, position) => position !== index));
  }

  const done = confirmState.status === "done";
  const parsed = parseState.status === "parsed" ? parseState : null;
  const duplicateCount = parsed
    ? parsed.entries.filter((entry) => entry.status === "duplicate").length
    : 0;

  if (done) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="导入完成">
          成功导入 {confirmState.inserted} 道新题；{confirmState.skipped}{" "}
          道已存在或重复，已自动跳过；
          {confirmState.failed.length} 道失败。
        </Alert>
        {confirmState.failed.length > 0 ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="mb-2 text-sm font-medium text-destructive">失败明细</p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {confirmState.failed.map((failure, index) => (
                <li key={`${failure.url}-${index}`}>
                  <span className="font-mono">{failure.url}</span>：{failure.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/coach/problems">返回题库</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/coach/problems/import">继续导入</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (parsed) {
    return (
      <div className="space-y-4">
        <Alert variant="info" title="解析结果">
          识别出 {parsed.entries.length} 道题：{parsed.entries.length - duplicateCount} 道新题、
          {duplicateCount} 道已存在（导入时自动跳过）；{parsed.invalid.length}{" "}
          条链接无法识别（仅支持洛谷 / Codeforces / AtCoder 题目页）。
        </Alert>

        {parsed.invalid.length > 0 ? (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
            <p className="mb-1 text-sm font-medium text-warning">无法识别的链接</p>
            <ul className="space-y-0.5 text-xs break-all text-muted-foreground">
              {parsed.invalid.map((url, index) => (
                <li key={`${url}-${index}`}>{url}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {confirmState.status === "error" ? (
          <Alert variant="error" title="导入失败">
            {confirmState.message}
          </Alert>
        ) : null}

        {entries.length === 0 ? (
          <EmptyState title="没有待导入的题目" description="所有行都被移除了，请重新解析链接。" />
        ) : (
          <form action={confirmAction} className="space-y-4">
            <input
              type="hidden"
              name="entries"
              value={JSON.stringify(
                entries.map((entry) => ({
                  platformKey: entry.platformKey,
                  externalId: entry.externalId,
                  title: entry.title,
                  difficultyInternal: entry.difficultyInternal,
                })),
              )}
            />

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">平台 / 编号</TableHead>
                  <TableHead>标题（可编辑）</TableHead>
                  <TableHead className="w-36">内部难度</TableHead>
                  <TableHead className="w-28">状态</TableHead>
                  <TableHead className="w-16">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry, index) => (
                  <TableRow key={`${entry.platformKey}-${entry.externalId}`}>
                    <TableCell>
                      <div className="space-y-1">
                        <Badge variant="outline">{entry.platformName}</Badge>
                        <p className="font-mono text-xs">{entry.externalId}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <input
                        value={entry.title}
                        onChange={(event) => updateEntry(index, { title: event.target.value })}
                        maxLength={200}
                        aria-label={`${entry.externalId} 的标题`}
                        className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </TableCell>
                    <TableCell>
                      <select
                        value={entry.difficultyInternal ?? ""}
                        onChange={(event) =>
                          updateEntry(index, {
                            difficultyInternal: event.target.value
                              ? Number.parseInt(event.target.value, 10)
                              : null,
                          })
                        }
                        aria-label={`${entry.externalId} 的内部难度`}
                        className={selectClassName}
                      >
                        <option value="">未设置</option>
                        {DIFFICULTY_OPTIONS.map((level) => (
                          <option key={level} value={level}>
                            难度 {level}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell>
                      {entry.status === "duplicate" ? (
                        <Badge variant="warning">已存在</Badge>
                      ) : (
                        <Badge variant="success">新题</Badge>
                      )}
                      {entry.existingTitle ? (
                        <p
                          className="mt-1 max-w-40 truncate text-xs text-muted-foreground"
                          title={entry.existingTitle}
                        >
                          库中：{entry.existingTitle}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeEntry(index)}
                      >
                        移除
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={confirmPending}>
                {confirmPending ? "导入中…" : `确认导入 ${entries.length} 道题`}
              </Button>
              <Button variant="outline" asChild>
                <Link href="/coach/problems/import">重新粘贴链接</Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              已存在的题目不会被覆盖；重复导入同一批链接是安全的。题面摘要等字段可在题库列表中后续补全。
            </p>
          </form>
        )}
      </div>
    );
  }

  return (
    <form action={parseAction} className="space-y-4">
      {parseState.status === "error" ? (
        <Alert variant="error" title="无法解析">
          {parseState.message}
        </Alert>
      ) : null}

      <FormField
        label="题目链接"
        htmlFor="urls"
        required
        error={parseState.status === "error" ? parseState.fieldErrors?.urls : undefined}
        hint="每行一个链接，也支持空格 / 逗号分隔；单次最多 300 条。仅支持洛谷、Codeforces、AtCoder 的题目页链接。"
      >
        <Textarea
          id="urls"
          name="urls"
          rows={10}
          required
          placeholder={
            "https://www.luogu.com.cn/problem/P1001\nhttps://codeforces.com/problemset/problem/1900/A\nhttps://atcoder.jp/contests/abc300/tasks/abc300_a"
          }
        />
      </FormField>

      <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">CSV / 表格批量导入</p>
        <p className="mt-1">
          当前版本支持直接粘贴 URL 列表（最快的 20 题导入方式）。若你有 CSV
          文件，可在表格软件中把「题目链接」一列复制为多行后粘贴到上方输入框。
        </p>
      </div>

      <Button type="submit" disabled={parsePending}>
        {parsePending ? "解析中…" : "解析链接"}
      </Button>
    </form>
  );
}
