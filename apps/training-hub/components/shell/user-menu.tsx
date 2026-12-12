"use client";

import Link from "next/link";
import { LogOut, User } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@yanpb/ui";
import { signOutAction } from "@/lib/auth/actions";

export function UserMenu({
  name,
  email,
  avatarUrl,
  profileHref = "/student/profile",
}: {
  name: string;
  email: string | null;
  avatarUrl: string | null;
  profileHref?: string;
}) {
  const fallback = name.trim().slice(0, 2).toUpperCase() || "?";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-auto w-full justify-start gap-2 px-2 py-2" aria-label="账户菜单">
          <Avatar>
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback>{fallback}</AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-col items-start">
            <span className="max-w-40 truncate text-sm font-medium">{name}</span>
            <span className="max-w-40 truncate text-[11px] text-muted-foreground">{email ?? "已登录"}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuLabel>账户</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href={profileHref} className="flex items-center gap-2">
            <User className="size-4" />
            个人资料
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <button
            type="submit"
            className="relative flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none hover:bg-muted"
          >
            <LogOut className="size-4" />
            退出登录
          </button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
