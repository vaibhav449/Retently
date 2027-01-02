import { DuelError, getDuel } from "@repo/duels";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageShell } from "@/components/page";
import { duelDeps } from "@/lib/duels";
import { getServerEnv } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { DuelScreen } from "./duel-screen";

export const metadata: Metadata = { title: "Duel · Retently" };

export default function DuelPage({ params }: PageProps<"/duels/[id]">) {
  return (
    <PageShell>
      <BackLink href="/duels">All duels</BackLink>
      <Suspense fallback={<Loading>Opening the duel…</Loading>}>
        <TheDuel params={params} />
      </Suspense>
    </PageShell>
  );
}

async function TheDuel({ params }: Pick<PageProps<"/duels/[id]">, "params">) {
  const { id } = await params;
  const user = await requireUser(`/duels/${id}`);
  const duel = await getDuel(duelDeps(), user.id, id).catch((error: unknown) => {
    if (error instanceof DuelError && error.code === "not_found") notFound();
    throw error;
  });
  return <DuelScreen key={duel.id} initial={duel} origin={getServerEnv().BETTER_AUTH_URL} />;
}
