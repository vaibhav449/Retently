import type { DuelSummary } from "@repo/contracts";
import { listDuels } from "@repo/duels";
import { MessageCircle, Plus, Swords } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { duelDeps } from "@/lib/duels";
import { hue } from "@/lib/sections";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { CodeForm } from "./code-form";
import { LocalTime } from "./local-time";
import { DUEL_BUTTON, DUEL_HUE } from "./parts";
import { RefreshOnDuelUpdates } from "./refresh-on-updates";
import { DIFFICULTY_LABEL, plural, summaryLine } from "./text";

export const metadata: Metadata = { title: "Duels · Retently" };

export default function DuelsPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        section="duels"
        title="Duels"
        description="Ten questions on one topic, you against one other student. Each of you plays when it suits you."
        action={
          <Link href="/duels/new" className={cn(buttonVariants({ size: "lg" }), DUEL_BUTTON)}>
            <Plus aria-hidden />
            New duel
          </Link>
        }
      />
      <CodeForm />
      <Suspense fallback={<Loading>Loading your duels…</Loading>}>
        <DuelLists />
      </Suspense>
    </PageShell>
  );
}

async function DuelLists() {
  const user = await requireUser("/duels");
  const lists = await listDuels(duelDeps(), user.id);
  const empty = Object.values(lists).every((duels) => duels.length === 0);

  return (
    <>
      <RefreshOnDuelUpdates />
      {empty ? (
        <div className="study-panel flex min-h-64 flex-col items-center justify-center gap-3 text-center">
          <span className="study-icon size-14 rounded-2xl" style={hue(DUEL_HUE)}>
            <Swords aria-hidden className="size-6" />
          </span>
          <h2 className="font-display text-3xl font-bold">No duels yet.</h2>
          <p className="text-muted-foreground max-w-xs text-sm">
            Pick a topic, then send a friend the link or find another student who is studying it.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          <DuelGroup title="Your turn" duels={lists.your_turn} highlight />
          <DuelGroup title="Waiting" duels={lists.waiting} />
          <DuelGroup title="Finished" duels={lists.finished} />
        </div>
      )}
    </>
  );
}

function DuelGroup({
  title,
  duels,
  highlight = false,
}: {
  title: string;
  duels: DuelSummary[];
  highlight?: boolean;
}) {
  if (duels.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="font-display flex items-center gap-2 text-xl font-bold">
        {title}
        <span className="text-muted-foreground text-sm font-medium">{duels.length}</span>
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {duels.map((duel) => (
          <DuelRow key={duel.id} duel={duel} highlight={highlight} />
        ))}
      </ul>
    </section>
  );
}

function DuelRow({ duel, highlight }: { duel: DuelSummary; highlight: boolean }) {
  return (
    <li>
      <Link
        href={`/duels/${duel.id}`}
        className="study-panel hover:border-duels/50 relative flex h-full flex-col gap-2 overflow-hidden transition-colors"
      >
        {highlight && <span aria-hidden className="bg-duels absolute inset-x-0 top-0 h-1" />}
        <span className="font-display text-lg leading-tight font-bold break-words">
          {duel.topic}
        </span>
        <span className="text-muted-foreground text-sm">
          {duel.opponent ? `vs ${duel.opponent} · ` : ""}
          {DIFFICULTY_LABEL[duel.difficulty]} · {duel.exam ?? "For fun"}
        </span>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
          <span className={cn("font-semibold", highlight && "text-duels")}>
            {summaryLine(duel)}
          </span>
          {duel.unread > 0 && (
            <span className="hue-chip" style={hue(DUEL_HUE)}>
              <MessageCircle aria-hidden className="size-3.5" />
              {plural(duel.unread, "new message")}
            </span>
          )}
          {duel.deadline && duel.status === "ready" && (
            <span className="text-muted-foreground text-xs">
              until <LocalTime iso={duel.deadline} />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
