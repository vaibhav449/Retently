import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/page";
import { requireUser } from "@/lib/session";
import { ReviewSession } from "./review-session";

export const metadata: Metadata = { title: "Review · Retently" };

export default function ReviewPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-1 px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="text-sm font-semibold">Daily review</h1>
      <Suspense fallback={<Loading>Loading your account…</Loading>}>
        <SignedInSession />
      </Suspense>
    </main>
  );
}

async function SignedInSession() {
  // proxy.ts only saw a cookie; this checks the session before the questions load.
  await requireUser();
  return <ReviewSession />;
}
