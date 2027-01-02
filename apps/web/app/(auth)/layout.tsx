import { ForgettingCurve } from "@/components/forgetting-curve";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col px-4 sm:px-8">
        <div className="flex h-16 items-center justify-between">
          <Logo asLink={false} />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col pt-10 pb-16 lg:justify-center lg:pt-0 lg:pb-24">
          {children}
        </div>
      </div>
      <aside className="bg-muted hidden min-w-0 flex-col justify-center gap-8 border-s p-12 lg:flex xl:p-16">
        <h2 className="max-w-lg text-2xl font-semibold text-balance">
          Retently remembers what you&apos;re about to forget, and catches what you&apos;re sure of
          but have wrong.
        </h2>
        <ForgettingCurve className="w-full max-w-xl" />
      </aside>
    </main>
  );
}
