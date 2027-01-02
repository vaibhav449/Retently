"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import { type MouseEvent, type ReactNode, useState } from "react";
import { buttonVariants } from "./ui/button";

/** The navigation on a narrow screen: a drawer. The links come from the server as children. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  // Next keeps the page that was left alive, so the drawer must not stay open in it.
  function closeOnLink(event: MouseEvent) {
    if ((event.target as Element).closest("a")) setOpen(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className={buttonVariants({ variant: "ghost", size: "icon", className: "lg:hidden" })}
      >
        <Menu aria-hidden />
        <span className="sr-only">Open the menu</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="bg-background fixed inset-y-0 end-0 z-50 flex w-72 max-w-[85%] flex-col gap-3 overflow-y-auto border-s p-4 transition-[opacity,translate] duration-150 outline-none data-ending-style:translate-x-4 data-ending-style:opacity-0 data-starting-style:translate-x-4 data-starting-style:opacity-0 motion-reduce:transition-none">
          <div className="flex items-center justify-between ps-2">
            <Dialog.Title className="text-sm font-semibold">Menu</Dialog.Title>
            <Dialog.Close className={buttonVariants({ variant: "ghost", size: "icon" })}>
              <X aria-hidden />
              <span className="sr-only">Close the menu</span>
            </Dialog.Close>
          </div>
          <div onClick={closeOnLink}>{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
