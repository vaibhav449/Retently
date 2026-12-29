import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import NotFound3 from "@/components/react-bits/404-3";

export const metadata: Metadata = { title: "Not found · Retently" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-8">
        <Logo />
      </header>
      <NotFound3 />
    </main>
  );
}
