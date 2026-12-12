import Link from "next/link";
import { Building2, GraduationCap, Mail, ShieldCheck } from "lucide-react";
import {
  Alert,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Separator,
} from "@yanpb/ui";
import { CLASS_ROLE_LABELS, ORG_ROLE_LABELS } from "@yanpb/shared-types";
import { requireUser } from "@/lib/auth/session";
import { formatDate, initials } from "@/lib/format";
import { getProfilePageData } from "@/features/student/queries";
import { ProfileForm } from "@/features/student/components/profile-form";

export const dynamic = "force-dynamic";

export const metadata = { title: "个人资料" };

export default async function StudentProfilePage() {
  const { user, profile } = await requireUser();
  const data = await getProfilePageData(user.id);
  const current = data.profile ?? profile;
  const displayName = current?.display_name ?? user.email ?? "同学";

  return (
    <div className="space-y-6">
      <PageHeader
        title="个人资料"
        description="维护你在机构和班级中展示的资料。昵称、简介与头像对所有同学和教练可见。"
        breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "个人资料" }]}
      />

      {data.error ? (
        <Alert variant="error" title="资料加载失败">
          {data.error}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader className="flex-row items-center gap-3">
            <Avatar className="size-14">
              {current?.avatar_url ? <AvatarImage src={current.avatar_url} alt={displayName} /> : null}
              <AvatarFallback className="text-base">{initials(displayName)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1">
              <CardTitle className="truncate">{displayName}</CardTitle>
              <CardDescription className="flex items-center gap-1">
                <Mail className="size-3.5" />
                {user.email ?? "未绑定邮箱"}
              </CardDescription>
            </div>
          </CardHeader>
          <Separator />
          <CardContent className="pt-5">
            <ProfileForm
              defaults={{
                displayName: current?.display_name ?? "",
                realName: current?.real_name ?? "",
                bio: current?.bio ?? "",
                timezone: current?.timezone ?? "Asia/Shanghai",
                avatarUrl: current?.avatar_url ?? "",
              }}
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="size-4 text-primary" />
                所属机构
              </CardTitle>
              <CardDescription>你在平台中已加入的机构与角色</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.memberships.length === 0 ? (
                <Alert variant="warning" title="还没有加入机构">
                  请联系教练获取邀请码，在注册时填写邀请码，或让教练把你的账号加入班级后刷新本页。
                </Alert>
              ) : (
                data.memberships.map(({ org, role }) => (
                  <div
                    key={org.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{org.name}</p>
                      <p className="text-xs text-muted-foreground">加入于机构创建时间 {formatDate(org.created_at)}</p>
                    </div>
                    <Badge variant="secondary">{ORG_ROLE_LABELS[role]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="size-4 text-primary" />
                我的班级
              </CardTitle>
              <CardDescription>你作为学生/助教加入的班级</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.classes.length === 0 ? (
                <EmptyState
                  title="还没有班级"
                  description="教练把你的账号加入班级后，这里会显示班级信息。"
                  className="py-8"
                />
              ) : (
                data.classes.map(({ classRow, classRole, orgName }) => (
                  <div
                    key={classRow.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{classRow.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {orgName ?? "未知机构"} · 班级短码 {classRow.code}
                        {classRow.term ? ` · ${classRow.term}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline">{CLASS_ROLE_LABELS[classRole]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" />
                账号与安全
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>账号 ID：{user.id}</p>
              <p>注册时间：{formatDate(current?.created_at)}</p>
              <p>邮箱、密码与登录方式由平台账号系统管理。</p>
              <Button variant="outline" size="sm" asChild>
                <Link href="/student/home">返回训练中心</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
