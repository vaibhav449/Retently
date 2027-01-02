import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export default function SectionLayout({ children }: { children: ReactNode }) {
  return <AppShell section="duels">{children}</AppShell>;
}
