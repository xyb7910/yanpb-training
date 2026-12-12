"use client";

import { Menu } from "lucide-react";
import { useState } from "react";
import { Button, DialogTrigger, Dialog, DialogContent, DialogTitle } from "@yanpb/ui";
import { Brand } from "./brand";
import { SidebarNav } from "./sidebar-nav";
import type { NavSection } from "./nav-types";

export function MobileNav({
  sections,
  children,
}: {
  sections: NavSection[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="打开导航">
          <Menu className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="flex flex-col top-0 left-0 h-dvh max-h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none rounded-r-xl p-4"
      >
        <DialogTitle className="sr-only">主导航</DialogTitle>
        <div className="pr-6">
          <Brand />
        </div>
        <div
          className="space-y-4"
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
          }}
        >
          {children}
          <SidebarNav sections={sections} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
