import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { AuthOrbit } from "@/components/react-bits/auth-4";
import { ThemeToggle } from "@/components/theme-toggle";
import { RedirectIfSignedIn } from "./redirect-if-signed-in";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
      <section className="relative flex flex-col items-center justify-center gap-7 px-4 py-16 sm:px-8 lg:py-20">
        <div className="absolute top-5 right-5 sm:top-7 sm:right-8">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-[26rem]">
          <Logo asLink={false} className="mb-10 lg:hidden" />
          {children}
        </div>
      </section>
      <AuthOrbit />
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
    </main>
  );
}
