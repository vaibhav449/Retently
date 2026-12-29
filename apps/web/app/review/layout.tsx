import { AppHeader } from "@/components/app-header";
import type { ReactNode } from "react";

export default function SectionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader focus />
      {children}
    </>
  );
}
