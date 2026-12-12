"use client";

import { Menu } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, DialogContent, DialogTitle } from "@yanpb/ui";
import { Brand } from "./brand";
import { SidebarNav } from "./sidebar-nav";
import type { NavSection } from "./nav-types";

export function MobileNav({ sections }: { sections: NavSection[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="打开导航">
        <Menu className="size-5" />
      </Button>
      <DialogContent className="top-0 left-0 h-dvh max-h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none rounded-r-xl p-4">
        <DialogTitle className="sr-only">主导航</DialogTitle>
        <div className="mb-4">
          <Brand />
        </div>
        <div onClick={() => setOpen(false)}>
          <SidebarNav sections={sections} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
