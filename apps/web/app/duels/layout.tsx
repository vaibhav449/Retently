import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";

export default function SectionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader />
      {children}
    </>
  );
}
