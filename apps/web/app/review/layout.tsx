import type { ReactNode } from "react";
import { FocusBar } from "@/components/app-shell";

export default function ReviewLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <FocusBar />
      {children}
    </>
  );
}
