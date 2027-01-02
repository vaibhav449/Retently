import { DuelError, invitation } from "@repo/duels";
import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { Notice } from "@/components/question";
import { buttonVariants } from "@/components/ui/button";
import { noteOptions } from "@/lib/duel-notes";
import { duelDeps } from "@/lib/duels";
import { requireUser } from "@/lib/session";
import { LocalTime } from "../../local-time";
import { DUEL_HUE, SetupChips } from "../../parts";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Join a duel · Retently" };

export default function JoinPage({ params }: PageProps<"/duels/join/[code]">) {
  return (
    <PageShell>
      <BackLink href="/duels">All duels</BackLink>
      <Suspense fallback={<Loading>Opening the invitation…</Loading>}>
        <Invitation params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Invitation({ params }: Pick<PageProps<"/duels/join/[code]">, "params">) {
  const { code } = await params;
  // Someone without an account signs up first and comes back to this page.
  const user = await requireUser(`/duels/join/${code}`);
  const found = await invitation(duelDeps(), user.id, code).catch((error: unknown) => {
    if (error instanceof DuelError) return error.message;
    throw error;
  });

  if (typeof found === "string") {
    return (
      <Notice
        hue={DUEL_HUE}
        icon={<SearchX aria-hidden className="size-6" />}
        title="You can't join this duel"
        action={
          <Link href="/duels/new" className={buttonVariants({ variant: "outline" })}>
            Start a new duel
          </Link>
        }
      >
        {found}
      </Notice>
    );
  }
  if (found.state === "player") redirect(`/duels/${found.duel_id}`);

  return (
    <>
      <PageHeader
        section="duels"
        title={`${found.from} challenges you`}
        description={
          <>
            Ten questions on <strong className="text-foreground">{found.topic}</strong>. You can
            join until <LocalTime iso={found.join_by} />, and then have 48 hours to play.
          </>
        }
      />
      <section className="study-panel flex flex-col gap-5">
        <SetupChips duel={found} />
        <JoinForm
          code={code}
          notes={found.with_notes ? await noteOptions(user.id) : null}
          from={found.from}
        />
      </section>
    </>
  );
}
