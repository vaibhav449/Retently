import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { noteOptions } from "@/lib/duel-notes";
import { requireUser } from "@/lib/session";
import { NewDuel } from "./new-duel";

export const metadata: Metadata = { title: "New duel · Retently" };

export default function NewDuelPage() {
  return (
    <PageShell>
      <BackLink href="/duels">All duels</BackLink>
      <PageHeader
        section="duels"
        title="New duel"
        description="You and your opponent get the same ten questions. Most right answers win; the faster one wins a tie."
      />
      <Suspense fallback={<Loading>Loading your notes…</Loading>}>
        <Setup />
      </Suspense>
    </PageShell>
  );
}

async function Setup() {
  const user = await requireUser("/duels/new");
  return <NewDuel notes={await noteOptions(user.id)} />;
}
