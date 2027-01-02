import type { DuelSummary } from "@repo/contracts";
import { listDuels } from "@repo/duels";
import { Plus, Swords } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { Empty, Panel, PanelBody, PanelHead, RowLink } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { duelDeps } from "@/lib/duels";
import { requireUser } from "@/lib/session";
import { CodeForm } from "./code-form";
import { LocalTime } from "./local-time";
import { RefreshOnDuelUpdates } from "./refresh-on-updates";
import { DIFFICULTY_LABEL, plural, summaryLine } from "./text";

export const metadata: Metadata = { title: "Duels · Retently" };

export default function DuelsPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Duels"
        description="Ten questions on one topic, you against one other student. Each of you plays when it suits you."
        action={
          <Link href="/duels/new" className={buttonVariants()}>
            <Plus aria-hidden />
            New duel
          </Link>
        }
      />
      <Suspense fallback={<Loading>Loading your duels…</Loading>}>
        <DuelLists />
      </Suspense>
      <CodeForm />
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
        <Empty icon={<Swords aria-hidden />} title="No duels yet.">
          Pick a topic, then send a friend the link or find another student who is studying it.
        </Empty>
      ) : (
        <>
          <DuelGroup id="your-turn" title="Your turn" duels={lists.your_turn} />
          <DuelGroup id="waiting" title="Waiting" duels={lists.waiting} />
          <DuelGroup id="finished" title="Finished" duels={lists.finished} />
        </>
      )}
    </>
  );
}

function DuelGroup({ id, title, duels }: { id: string; title: string; duels: DuelSummary[] }) {
  if (duels.length === 0) return null;
  return (
    <Panel aria-labelledby={id}>
      <PanelHead id={id} title={title}>
        <span className="text-muted-foreground text-[0.8125rem]">{duels.length}</span>
      </PanelHead>
      <PanelBody>
        <ul className="divide-y">
          {duels.map((duel) => (
            <DuelRow key={duel.id} duel={duel} />
          ))}
        </ul>
      </PanelBody>
    </Panel>
  );
}

function DuelRow({ duel }: { duel: DuelSummary }) {
  return (
    <li>
      <RowLink href={`/duels/${duel.id}`}>
        <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
          <span className="min-w-0">
            <span className="block font-medium break-words">{duel.topic}</span>
            <span className="text-muted-foreground block">
              {duel.opponent ? `vs ${duel.opponent} · ` : ""}
              {DIFFICULTY_LABEL[duel.difficulty]} · {duel.exam ?? "For fun"}
            </span>
          </span>
          <span className="min-w-0 sm:text-end">
            <span className="block">{summaryLine(duel)}</span>
            <span className="text-muted-foreground block">
              {duel.deadline && duel.status === "ready" && (
                <>
                  until <LocalTime iso={duel.deadline} />
                </>
              )}
              {duel.unread > 0 && (
                <span className="text-foreground font-medium">
                  {plural(duel.unread, "new message")}
                </span>
              )}
            </span>
          </span>
        </span>
      </RowLink>
    </li>
  );
}
