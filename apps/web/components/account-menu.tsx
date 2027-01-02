"use client";

import { Popover } from "@base-ui/react/popover";
import { ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { SignOutButton } from "@/app/sign-out-button";
import { POPUP } from "./ui/popup";

/** Who is signed in and the way out. The name and the details come from the server. */
export function AccountMenu({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className="text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground flex h-9 min-w-9 items-center gap-1.5 rounded-md px-1 text-sm font-medium transition-colors max-sm:justify-center sm:pe-2 lg:flex-1">
        <span className="sr-only">Account:</span>
        {name}
        <ChevronsUpDown aria-hidden className="ms-auto size-3.5 max-lg:hidden" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="start" collisionPadding={12} className="z-50">
          <Popover.Popup className={`${POPUP} flex w-60 flex-col gap-3 p-3`}>
            <div className="min-w-0">{children}</div>
            <SignOutButton size="sm" />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
