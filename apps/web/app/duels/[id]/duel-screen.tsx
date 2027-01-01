"use client";

import { type Duel, duelSchema } from "@repo/contracts";
import { CircleX, Hourglass, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Loading, PageHeader } from "@/components/page";
import { Notice } from "@/components/question";
import { buttonVariants } from "@/components/ui/button";
import { call } from "@/lib/duel-client";
import { LocalTime } from "../local-time";
import { DUEL_HUE, SetupChips } from "../parts";
import { FAILURE_TEXT } from "../text";
import { useDuelUpdates } from "../use-duel-updates";
import { type Act, ActionButton } from "./action";
import { Discussion } from "./discussion";
import { InviteLink } from "./invite-link";
import { Play } from "./play";
import { Questions, Result } from "./result";
import { Safety } from "./safety";

/** One page for the whole life of a duel. What it shows follows from the duel's status. */
export function DuelScreen({ initial, origin }: { initial: Duel; origin: string }) {
  const [duel, setDuel] = useState(initial);
  /** From "Start" until "See the result", so news of the end never hides the last explanation. */
  const [inPlay, setInPlay] = useState(false);

  const reload = async () => {
    try {
      setDuel(await call(`/api/duels/${initial.id}`, duelSchema));
    } catch (error) {
      // The page keeps what it has; the next event or the timer tries again.
      console.error(error);
    }
  };
  const act: Act = async (path, body) =>
    setDuel(await call(`/api/duels/${initial.id}/${path}`, duelSchema, { method: "POST", body }));

  const everyMs = duel.status === "writing" ? 5_000 : 30_000;
  useDuelUpdates(duel.id, () => void reload(), everyMs);

  const playing = inPlay || (duel.status === "ready" && !duel.you.finished);
  return (
    <>
      <PageHeader section="duels" title={duel.topic} />
      <SetupChips duel={duel} />
      {playing ? (
        <>
          <Play
            duel={duel}
            onStart={() => setInPlay(true)}
            onDone={async () => {
              await reload();
              setInPlay(false);
            }}
          />
          {duel.invite_code && <Inviting duel={duel} code={duel.invite_code} origin={origin} />}
        </>
      ) : (
        <Status duel={duel} origin={origin} act={act} reload={reload} />
      )}
    </>
  );
}

function Status({
  duel,
  origin,
  act,
  reload,
}: {
  duel: Duel;
  origin: string;
  act: Act;
  reload: () => Promise<void>;
}) {
  const inviting = duel.invite_code && (
    <Inviting duel={duel} code={duel.invite_code} origin={origin} />
  );
  const cancel = duel.can_cancel && (
    <ActionButton label="Cancel this duel" onClick={() => act("cancel")} />
  );

  switch (duel.status) {
    case "waiting":
      return (
        <>
          <Notice
            hue={DUEL_HUE}
            icon={<Hourglass aria-hidden className="size-6" />}
            title={duel.listed ? "Looking for an opponent" : "Waiting for your friend"}
          >
            The questions are written once someone joins, because they come from both your notes.
            Open until <LocalTime iso={duel.join_by} />. You can close this page.
          </Notice>
          {inviting}
          {cancel}
        </>
      );
    case "writing":
      return (
        <>
          <section className="study-panel flex flex-col gap-2" aria-live="polite">
            <Loading>Writing your questions. This takes a minute or two.</Loading>
            <p className="text-muted-foreground text-sm">
              Every question is checked before you see it. You can close this page; the duel waits
              for you under Duels.
            </p>
            {duel.can_retry && (
              <ActionButton
                label="It is taking long. Ask again"
                onClick={() => act("retry")}
                variant="outline"
              />
            )}
          </section>
          {inviting}
          {cancel}
        </>
      );
    case "failed":
      return (
        <>
          <Notice
            hue="var(--fading)"
            icon={<TriangleAlert aria-hidden className="size-6" />}
            title="No questions this time"
            action={
              duel.can_retry ? (
                <ActionButton label="Try again" onClick={() => act("retry")} variant="default" />
              ) : (
                <NewDuelLink />
              )
            }
          >
            {FAILURE_TEXT[duel.failure ?? "unavailable"]}
          </Notice>
          {cancel}
        </>
      );
    case "cancelled":
      return (
        <>
          <Notice
            hue="var(--unsure)"
            icon={<CircleX aria-hidden className="size-6" />}
            title="This duel is closed"
            action={<NewDuelLink />}
          >
            {duel.results
              ? `Nobody joined in time. You got ${duel.you.score} of 10 right.`
              : "It was cancelled, or nobody joined in time."}
          </Notice>
          <Questions duel={duel} act={act} />
        </>
      );
    case "ready":
    case "finished":
      return (
        <>
          <Result duel={duel} />
          {inviting}
          <Discussion duel={duel} act={act} />
          <Questions duel={duel} act={act} />
          {duel.opponent && (
            <Safety
              duelId={duel.id}
              opponent={duel.opponent.name}
              blocked={duel.blocked_by_you}
              onChange={reload}
            />
          )}
        </>
      );
  }
}

/** The link for a friend. A listed duel can be shared as well, while nobody has joined. */
function Inviting({ duel, code, origin }: { duel: Duel; code: string; origin: string }) {
  return (
    <InviteLink
      url={new URL(`/duels/join/${code}`, origin).href}
      code={code}
      listed={duel.listed}
      joinBy={duel.join_by}
      topic={duel.topic}
    />
  );
}

const NewDuelLink = () => (
  <Link href="/duels/new" className={buttonVariants({ variant: "outline" })}>
    Start a new duel
  </Link>
);
