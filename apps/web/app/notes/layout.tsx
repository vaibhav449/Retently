import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export default function SectionLayout({ children }: { children: ReactNode }) {
  return <AppShell section="notes">{children}</AppShell>;
}
