import Link from "next/link";
import { ArrowDown, ArrowUp, ExternalLink, Library, ListChecks, Plus, Trash2 } from "lucide-react";
import type { ProblemWithMeta } from "@/features/problems/lib/queries";
import { ITEM_TYPE_LABELS, ITEM_TYPE_VARIANTS, VISIBILITY_DESCRIPTIONS } from "@yanpb/shared-types";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Separator,
} from "@yanpb/ui";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  addProblemToVersionAction,
  addSectionAction,
  createDraftVersionAction,
  moveItemAction,
  moveSectionAction,
  removeItemAction,
  renameSectionAction,
  setItemTypeAction,
} from "../../actions";
import {
  publicationStatusLabel,
  publicationStatusVariant,
  shortChecksum,
  versionStatusLabel,
  versionStatusVariant,
  visibilityLabel,
} from "../../lib/display";
import { buildEditorHref } from "../../lib/list-params";
import type { EditorGroup, TrainingSetEditorData } from "../../lib/types";
import { ItemTypeSelect } from "./item-type-select";
import { TrainingSetMetaForm } from "./meta-form";
import { PublicationForm } from "./publication-form";
import { PublishVersionForm } from "./publish-form";

const smallInputClassName = "h-8 text-xs";

const ACTIVE_PUBLICATION_STATUSES = ["pending_review", "approved"] as const;

export function TrainingSetEditorShell({
  data,
  leftResults,
  pq,
  requestedVersionId,
  flash,
}: {
  data: TrainingSetEditorData;
  leftResults: ProblemWithMeta[];
  pq: string;
  requestedVersionId: string | null;
  flash: { error?: string; ok?: string };
}) {
  const { set, activeVersion, canEdit } = data;
  const versionId = activeVersion?.id ?? "";
  const problemIdsInVersion = new Set(
    data.groups.flatMap((group) => group.items.map((item) => item.item.problem_id)),
  );
  const activePublication = data.publications.find((publication) =>
    ACTIVE_PUBLICATION_STATUSES.includes(
      publication.status as (typeof ACTIVE_PUBLICATION_STATUSES)[number],
    ),
  );
  const hasDraft = data.versions.some((version) => version.status === "draft");

  return (
    <div className="space-y-4">
      {flash.error ? (
        <Alert variant="error" title="操作失败">
          {flash.error}
        </Alert>
      ) : null}
      {flash.ok ? <Alert variant="success">{flash.ok}</Alert> : null}

      {!canEdit && activeVersion ? (
        <Alert variant="warning" title="当前版本只读">
          这是{activeVersion.status === "published" ? "已发布" : "历史"}版本（v
          {activeVersion.version_no}），内容不可修改。
          {hasDraft ? (
            <>
              {" "}
              <Link href={buildEditorHref(set.id)} className="underline underline-offset-4">
                返回草稿编辑
              </Link>
            </>
          ) : (
            " 如需修改，请基于已发布版本创建新草稿。"
          )}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px] xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        {/* ------------------------------ left: problem bank ------------------------------ */}
        <Card className="lg:self-start">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Library className="size-4 text-muted-foreground" />
              题库
            </CardTitle>
            <CardDescription>搜索题号或标题，添加到当前草稿。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form method="get" action={`/coach/training-sets/${set.id}`} className="flex gap-2">
              {requestedVersionId ? (
                <input type="hidden" name="version" value={requestedVersionId} />
              ) : null}
              <Input
                name="pq"
                defaultValue={pq}
                placeholder="P1001 / 最短路"
                className={smallInputClassName}
              />
              <Button type="submit" variant="outline" size="sm">
                搜索
              </Button>
            </form>

            {leftResults.length === 0 ? (
              <EmptyState
                title="没有找到题目"
                description={
                  pq
                    ? "换个关键词试试，或先到题库录入题目。"
                    : "题库中还没有题目，先录入或批量导入。"
                }
                action={
                  <Button size="sm" variant="outline" asChild>
                    <Link
                      href={pq ? `/coach/problems?q=${encodeURIComponent(pq)}` : "/coach/problems"}
                    >
                      打开题库
                    </Link>
                  </Button>
                }
              />
            ) : (
              <ul className="space-y-2">
                {leftResults.map(({ problem, platform }) => {
                  const alreadyAdded = problemIdsInVersion.has(problem.id);
                  return (
                    <li key={problem.id} className="rounded-md border border-border p-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <a
                            href={problem.url}
                            target="_blank"
                            rel="noreferrer"
                            className="line-clamp-2 text-sm font-medium hover:text-primary hover:underline"
                          >
                            {problem.title}
                          </a>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {platform?.name ?? "未知平台"} ·{" "}
                            <span className="font-mono">{problem.external_id}</span>
                          </p>
                        </div>
                        {alreadyAdded ? <Badge variant="secondary">已加入</Badge> : null}
                      </div>
                      {canEdit && !alreadyAdded ? (
                        <form
                          action={addProblemToVersionAction}
                          className="mt-2 flex items-center gap-1.5"
                        >
                          <input type="hidden" name="setId" value={set.id} />
                          <input type="hidden" name="versionId" value={versionId} />
                          <input type="hidden" name="problemId" value={problem.id} />
                          <select
                            name="sectionId"
                            aria-label="加入分组"
                            className="h-7 min-w-0 flex-1 rounded-md border border-input bg-background px-1 text-xs"
                            defaultValue=""
                          >
                            <option value="">未分组</option>
                            {data.sections.map((section) => (
                              <option key={section.id} value={section.id}>
                                {section.title}
                              </option>
                            ))}
                          </select>
                          <Button type="submit" size="sm">
                            <Plus className="size-3.5" />
                            添加
                          </Button>
                        </form>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {!canEdit ? (
              <p className="text-xs text-muted-foreground">当前版本只读，无法添加题目。</p>
            ) : null}
            <Button variant="ghost" size="sm" asChild className="w-full">
              <Link href="/coach/problems">在题库中查看更多题目</Link>
            </Button>
          </CardContent>
        </Card>

        {/* ------------------------------ middle: structure ------------------------------ */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <ListChecks className="size-4 text-muted-foreground" />
                分组与题目
              </CardTitle>
              <CardDescription>
                共 {data.groups.reduce((total, group) => total + group.items.length, 0)} 道题 ·{" "}
                {data.sections.length} 个分组
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!canEdit && !hasDraft ? (
                <form
                  action={createDraftVersionAction}
                  className="rounded-md border border-dashed border-border p-3"
                >
                  <input type="hidden" name="setId" value={set.id} />
                  <p className="mb-2 text-sm text-muted-foreground">
                    {data.publishedVersions.length > 0
                      ? "已发布版本不可修改。基于最新已发布版本创建新草稿后即可继续编辑。"
                      : "题单还没有版本，创建草稿版本开始编辑。"}
                  </p>
                  <Button type="submit" size="sm">
                    {data.publishedVersions.length > 0
                      ? "基于已发布版本创建新草稿"
                      : "创建草稿版本"}
                  </Button>
                </form>
              ) : null}

              {canEdit ? (
                <div className="space-y-3 rounded-md border border-border p-3">
                  <p className="text-xs font-medium text-muted-foreground">分组管理</p>
                  {data.sections.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      还没有分组。题目默认进入「未分组」，可按训练阶段划分。
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {data.sections.map((section, index) => (
                        <li key={section.id} className="flex flex-wrap items-center gap-1.5">
                          <form action={renameSectionAction} className="flex min-w-0 flex-1 gap-1">
                            <input type="hidden" name="setId" value={set.id} />
                            <input type="hidden" name="versionId" value={versionId} />
                            <input type="hidden" name="sectionId" value={section.id} />
                            <Input
                              name="title"
                              defaultValue={section.title}
                              maxLength={60}
                              className={smallInputClassName}
                            />
                            <Button type="submit" size="sm" variant="outline">
                              保存
                            </Button>
                          </form>
                          <form action={moveSectionAction}>
                            <input type="hidden" name="setId" value={set.id} />
                            <input type="hidden" name="versionId" value={versionId} />
                            <input type="hidden" name="targetId" value={section.id} />
                            <input type="hidden" name="direction" value="up" />
                            <Button
                              type="submit"
                              size="sm"
                              variant="ghost"
                              disabled={index === 0}
                              aria-label="分组上移"
                            >
                              <ArrowUp className="size-3.5" />
                            </Button>
                          </form>
                          <form action={moveSectionAction}>
                            <input type="hidden" name="setId" value={set.id} />
                            <input type="hidden" name="versionId" value={versionId} />
                            <input type="hidden" name="targetId" value={section.id} />
                            <input type="hidden" name="direction" value="down" />
                            <Button
                              type="submit"
                              size="sm"
                              variant="ghost"
                              disabled={index === data.sections.length - 1}
                              aria-label="分组下移"
                            >
                              <ArrowDown className="size-3.5" />
                            </Button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form action={addSectionAction} className="flex gap-1.5">
                    <input type="hidden" name="setId" value={set.id} />
                    <input type="hidden" name="versionId" value={versionId} />
                    <Input
                      name="title"
                      placeholder="新分组名称，如「核心必做」"
                      maxLength={60}
                      className={smallInputClassName}
                    />
                    <Button type="submit" size="sm" variant="outline">
                      新建分组
                    </Button>
                  </form>
                </div>
              ) : null}

              {data.groups.length === 0 ? (
                <EmptyState
                  title="题单中还没有题目"
                  description="从左侧题库搜索并添加题目，按「基础 → 核心 → 提高 → 综合 → 挑战」组织分组。"
                />
              ) : (
                <div className="space-y-4">
                  {data.groups.map((group) => (
                    <SectionBlock
                      key={group.section?.id ?? "ungrouped"}
                      group={group}
                      data={data}
                      canEdit={canEdit}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ------------------------------ right: properties ------------------------------ */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>题单属性</CardTitle>
              <CardDescription>
                可见性：{visibilityLabel(set.visibility)} —{" "}
                {VISIBILITY_DESCRIPTIONS[set.visibility]}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TrainingSetMetaForm set={set} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>版本信息</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {activeVersion ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">版本号</span>
                    <span className="font-medium">v{activeVersion.version_no}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">状态</span>
                    <Badge variant={versionStatusVariant(activeVersion.status)}>
                      {versionStatusLabel(activeVersion.status)}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">创建时间</span>
                    <span>{formatDateTime(activeVersion.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">发布时间</span>
                    <span>{formatDateTime(activeVersion.published_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">checksum</span>
                    <span className="font-mono text-xs" title={activeVersion.checksum ?? ""}>
                      {shortChecksum(activeVersion.checksum)}
                    </span>
                  </div>
                  {activeVersion.note ? (
                    <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                      {activeVersion.note}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">暂无版本。创建草稿版本开始编辑。</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>操作</CardTitle>
              <CardDescription>发布、创建草稿与上架市场。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <PublishVersionForm
                setId={set.id}
                hasDraft={hasDraft}
                draftVersionNo={
                  data.versions.find((version) => version.status === "draft")?.version_no ?? null
                }
              />

              <Separator />

              {!hasDraft ? (
                <form action={createDraftVersionAction} className="space-y-2">
                  <input type="hidden" name="setId" value={set.id} />
                  {data.publishedVersions[0] ? (
                    <input
                      type="hidden"
                      name="sourceVersionId"
                      value={data.publishedVersions[0].id}
                    />
                  ) : null}
                  <Button type="submit" variant="outline" className="w-full">
                    {data.publishedVersions.length > 0
                      ? "基于已发布版本创建新草稿"
                      : "创建空白草稿"}
                  </Button>
                </form>
              ) : (
                <p className="text-xs text-muted-foreground">
                  当前草稿 v
                  {data.versions.find((version) => version.status === "draft")?.version_no}{" "}
                  可编辑；发布后如需继续修改，可再基于已发布版本创建新草稿。
                </p>
              )}

              <Separator />

              <div className="space-y-2">
                <p className="text-sm font-medium">上架市场</p>
                <PublicationForm
                  setId={set.id}
                  setTitle={set.title}
                  visibility={set.visibility}
                  publishedVersions={data.publishedVersions.map((version) => ({
                    id: version.id,
                    versionNo: version.version_no,
                  }))}
                  activePublicationStatusLabel={
                    activePublication ? publicationStatusLabel(activePublication.status) : null
                  }
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>版本历史</CardTitle>
              <CardDescription>
                共 {data.versions.length} 个版本，已发布版本不可修改。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.versions.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无版本记录。</p>
              ) : (
                <ul className="space-y-2">
                  {data.versions.map((version) => (
                    <li
                      key={version.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium">v{version.version_no}</span>
                        <Badge variant={versionStatusVariant(version.status)}>
                          {versionStatusLabel(version.status)}
                        </Badge>
                        {version.id === activeVersion?.id ? (
                          <Badge variant="outline">当前</Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>
                          {version.published_at
                            ? formatRelative(version.published_at)
                            : formatRelative(version.created_at)}
                        </span>
                        <Link
                          href={buildEditorHref(set.id, { version: version.id, pq })}
                          className="underline underline-offset-4"
                        >
                          查看
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {data.publications.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>上架记录</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.publications.map((publication) => (
                  <div key={publication.id} className="rounded-md border border-border p-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={publicationStatusVariant(publication.status)}>
                        {publicationStatusLabel(publication.status)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(publication.submitted_at)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      slug: {publication.slug}
                    </p>
                    {publication.review_note ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        审核意见：{publication.review_note}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SectionBlock({
  group,
  data,
  canEdit,
}: {
  group: EditorGroup;
  data: TrainingSetEditorData;
  canEdit: boolean;
}) {
  const versionId = data.activeVersion?.id ?? "";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">{group.section?.title ?? "未分组"}</h3>
          <Badge variant="outline">{group.items.length} 题</Badge>
        </div>
        {group.section ? (
          <span className="text-xs text-muted-foreground">可在上方重命名 / 调整顺序</span>
        ) : null}
      </div>

      {group.items.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
          该分组暂无题目
        </p>
      ) : (
        <ul className="space-y-2">
          {group.items.map(({ item, problem }, index) => (
            <li key={item.id} className="rounded-md border border-border p-2">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 w-6 shrink-0 text-center text-xs text-muted-foreground">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={ITEM_TYPE_VARIANTS[item.item_type]}>
                      {ITEM_TYPE_LABELS[item.item_type]}
                    </Badge>
                    {problem ? (
                      <a
                        href={problem.problem.url}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 truncate text-sm font-medium hover:text-primary hover:underline"
                      >
                        {problem.problem.title}
                        <ExternalLink className="ml-1 inline size-3 align-middle" />
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        题目已删除（{item.problem_id}）
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {problem?.platform?.name ?? "未知平台"} ·{" "}
                    <span className="font-mono">
                      {problem?.problem.external_id ?? item.problem_id.slice(0, 8)}
                    </span>
                  </p>
                </div>

                {canEdit ? (
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    <form action={setItemTypeAction}>
                      <input type="hidden" name="setId" value={data.set.id} />
                      <input type="hidden" name="versionId" value={versionId} />
                      <input type="hidden" name="itemId" value={item.id} />
                      <ItemTypeSelect defaultValue={item.item_type} />
                    </form>
                    <form action={moveItemAction}>
                      <input type="hidden" name="setId" value={data.set.id} />
                      <input type="hidden" name="versionId" value={versionId} />
                      <input type="hidden" name="targetId" value={item.id} />
                      <input type="hidden" name="direction" value="up" />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        disabled={index === 0}
                        aria-label="上移"
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                    </form>
                    <form action={moveItemAction}>
                      <input type="hidden" name="setId" value={data.set.id} />
                      <input type="hidden" name="versionId" value={versionId} />
                      <input type="hidden" name="targetId" value={item.id} />
                      <input type="hidden" name="direction" value="down" />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        disabled={index === group.items.length - 1}
                        aria-label="下移"
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                    </form>
                    <form action={removeItemAction}>
                      <input type="hidden" name="setId" value={data.set.id} />
                      <input type="hidden" name="versionId" value={versionId} />
                      <input type="hidden" name="itemId" value={item.id} />
                      <Button type="submit" variant="ghost" size="sm" aria-label="移出题单">
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    </form>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
