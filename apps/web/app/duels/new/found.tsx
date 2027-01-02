"use client";

import type { DuelListing, DuelSearchResponse } from "@repo/contracts";
import { ArrowLeft, BookOpen, Hourglass, Swords, Zap } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Loading } from "@/components/page";
import { Button } from "@/components/ui/button";
import { hue } from "@/lib/sections";
import { LocalTime } from "../local-time";
import { DUEL_BUTTON, DUEL_HUE, Problem, SetupChips } from "../parts";

/** What a search found, and the codes the student passed on. */
export type Search = DuelSearchResponse & { seen: string[] };

interface FoundProps {
  search: Search;
  topic: string;
  /** The student picked a note, so waiting can give 3 + 3 + 4 questions. */
  hasNote: boolean;
  busy: string | null;
  problem: string | null;
  onJoin: (listing: DuelListing) => void;
  onPass: (code: string) => void;
  /** Starts waiting: with the note, or with ten general questions to play right now. */
  onWait: (withNote: boolean) => void;
  onBack: () => void;
}

/** One match at a time with Play and Next; when none is left, what the student can do instead. */
export function Found(props: FoundProps) {
  const { search, topic, hasNote, busy, problem, onJoin, onPass, onWait, onBack } = props;
  const [match] = search.matches;
  const searching = busy === "search";
  const heading = useRef<HTMLHeadingElement>(null);

  // The form is gone, so a screen reader and the Tab key continue from here.
  useEffect(() => heading.current?.focus(), [match?.code, searching]);

  return (
    <div className="flex flex-col gap-6">
      <button
        type="button"
        onClick={onBack}
        // A search that is still running would bring this screen back.
        disabled={busy !== null}
        className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-sm font-medium transition-colors"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Change the duel
      </button>

      {match ? (
        <section className="study-panel flex flex-col gap-4">
          <p className="eyebrow text-duels">Waiting for an opponent</p>
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-display text-3xl leading-tight font-bold break-words outline-none"
          >
            {match.from} · {match.topic}
          </h2>
          <SetupChips
            duel={match}
            withNotes={match.with_notes && hasNote}
            similarNotes={match.similar_notes}
          />
          <p className="text-muted-foreground text-sm">
            Waiting since <LocalTime iso={match.listed_at} />. You play at their level.
          </p>
          {problem && <Problem>{problem}</Problem>}
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              className={DUEL_BUTTON}
              disabled={busy !== null}
              onClick={() => onJoin(match)}
            >
              <Swords aria-hidden />
              {busy === "join" ? "Joining…" : `Play against ${match.from}`}
            </Button>
            <Button
              size="lg"
              variant="outline"
              disabled={busy !== null}
              onClick={() => onPass(match.code)}
            >
              Next
            </Button>
          </div>
        </section>
      ) : searching ? (
        <Loading>Looking for others…</Loading>
      ) : (
        <section className="study-panel flex flex-col gap-4">
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-display text-3xl leading-tight font-bold break-words outline-none"
          >
            {search.seen.length > 0 ? "Nobody else" : "Nobody"} is waiting on “{topic}” right now.
          </h2>
          <p className="text-muted-foreground text-sm">
            Start now and the next student who looks for this topic can take you on. Your place
            stays open for 48 hours.
          </p>
          {problem && <Problem>{problem}</Problem>}
          <div className="grid gap-3 sm:grid-cols-2">
            {hasNote && (
              <Option
                icon={<Hourglass aria-hidden className="size-5" />}
                title="Wait for someone with a note"
                text="3 questions from your note, 3 from theirs, 4 general. They are written once someone joins."
                action={busy === "wait" ? "Starting…" : "Wait"}
                disabled={busy !== null}
                onClick={() => onWait(true)}
              />
            )}
            <Option
              icon={<Zap aria-hidden className="size-5" />}
              title="Play now"
              text="Ten general questions, ready in a minute or two. Whoever joins later plays the same ten."
              action={busy === "play" ? "Starting…" : "Play now"}
              disabled={busy !== null}
              onClick={() => onWait(false)}
            />
          </div>
        </section>
      )}

      {!match && search.open.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Open duels">
          <h2 className="font-display text-xl font-bold">Or join an open duel</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {search.open.map((duel) => (
              <li key={duel.code} className="study-panel flex flex-col gap-3">
                <div>
                  <p className="font-display text-lg leading-tight font-bold break-words">
                    {duel.topic}
                  </p>
                  <p className="text-muted-foreground text-sm">{duel.from}</p>
                </div>
                <SetupChips
                  duel={duel}
                  withNotes={duel.with_notes && hasNote}
                  similarNotes={duel.similar_notes}
                />
                <Button
                  variant="outline"
                  className="mt-auto self-start"
                  disabled={busy !== null}
                  onClick={() => onJoin(duel)}
                  aria-label={`Play ${duel.topic} against ${duel.from}`}
                >
                  <Swords aria-hidden />
                  Play
                </Button>
              </li>
            ))}
          </ul>
          {hasNote && search.open.some((duel) => duel.with_notes) && (
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <BookOpen aria-hidden className="size-4" />
              Joining a duel that uses notes brings your picked note along.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Option({
  icon,
  title,
  text,
  action,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <span className="study-icon" style={hue(DUEL_HUE)}>
        {icon}
      </span>
      <div className="flex-1">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-muted-foreground text-sm">{text}</p>
      </div>
      <Button className={`${DUEL_BUTTON} self-start`} disabled={disabled} onClick={onClick}>
        {action}
      </Button>
    </div>
  );
}
