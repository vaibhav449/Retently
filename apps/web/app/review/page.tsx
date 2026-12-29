import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { requireUser } from "@/lib/session";
import { ReviewSession } from "./review-session";

export const metadata: Metadata = { title: "Review · Retently" };

export default function ReviewPage() {
  return (
    <PageShell className="max-w-[48rem]">
      <PageHeader
        section="review"
        title="Daily review"
        description="Say how sure you are first. Then answer."
      />
      <Suspense fallback={<Loading>Loading your account…</Loading>}>
        <SignedInSession />
      </Suspense>
    </PageShell>
  );
}

async function SignedInSession() {
  // proxy.ts only saw a cookie; this checks the session before the questions load.
  await requireUser();
  return <ReviewSession />;
}
