import { DuelError, getRoom } from "@repo/duels";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageShell } from "@/components/page";
import { duelDeps } from "@/lib/duels";
import { requireUser } from "@/lib/session";
import { Room } from "./room";

export const metadata: Metadata = { title: "Discussion · Retently" };

export default function RoomPage({ params }: PageProps<"/duels/[id]/room">) {
  return (
    <PageShell width="wide">
      <Suspense fallback={<Loading>Opening the room…</Loading>}>
        <TheRoom params={params} />
      </Suspense>
    </PageShell>
  );
}

async function TheRoom({ params }: Pick<PageProps<"/duels/[id]/room">, "params">) {
  const { id } = await params;
  const user = await requireUser(`/duels/${id}/room`);
  const room = await getRoom(duelDeps(), user.id, id).catch((error: unknown) => {
    if (error instanceof DuelError && error.code === "not_found") notFound();
    throw error;
  });
  return (
    <>
      <BackLink href={`/duels/${room.duel_id}`}>Back to the duel</BackLink>
      <Room key={room.duel_id} initial={room} />
    </>
  );
}
