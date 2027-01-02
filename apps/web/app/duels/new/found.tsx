"use client";

import type { DuelListing, DuelSearchResponse } from "@repo/contracts";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef } from "react";
import { Loading } from "@/components/page";
import { Panel, PanelBody, PanelFoot, PanelHead } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { LocalTime } from "../local-time";
import { Problem, SetupLine } from "../parts";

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
        className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 self-start rounded-sm text-sm transition-colors disabled:opacity-50"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        Change the duel
      </button>

      {match ? (
        <Panel>
          <p className="px-3 py-2 text-sm font-medium">Waiting for an opponent</p>
          <PanelBody className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex flex-col gap-1.5">
              <h2
                ref={heading}
                tabIndex={-1}
                className="text-2xl font-semibold text-balance break-words outline-none"
              >
                {match.from} · {match.topic}
              </h2>
              <SetupLine
                duel={match}
                withNotes={match.with_notes && hasNote}
                similarNotes={match.similar_notes}
              />
              <p className="text-muted-foreground text-sm">
                Waiting since <LocalTime iso={match.listed_at} />. You play at their level.
              </p>
            </div>
            {problem && <Problem>{problem}</Problem>}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy !== null} onClick={() => onJoin(match)}>
                {busy === "join" ? "Joining…" : `Play against ${match.from}`}
              </Button>
              <Button variant="outline" disabled={busy !== null} onClick={() => onPass(match.code)}>
                Next
              </Button>
            </div>
          </PanelBody>
        </Panel>
      ) : searching ? (
        <Loading>Looking for others…</Loading>
      ) : (
        <Panel>
          <PanelBody>
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <h2
                ref={heading}
                tabIndex={-1}
                className="text-2xl font-semibold text-balance break-words outline-none"
              >
                {search.seen.length > 0 ? "Nobody else" : "Nobody"} is waiting on “{topic}” right
                now.
              </h2>
              <p className="text-muted-foreground text-sm">
                Start now and the next student who looks for this topic can take you on. Your place
                stays open for 48 hours.
              </p>
              {problem && <Problem>{problem}</Problem>}
            </div>
            <ul className="divide-y border-t">
              {hasNote && (
                <Option
                  title="Wait for someone with a note"
                  text="3 questions from your note, 3 from theirs, 4 general. They are written once someone joins."
                  action={busy === "wait" ? "Starting…" : "Wait"}
                  disabled={busy !== null}
                  onClick={() => onWait(true)}
                />
              )}
              <Option
                main
                title="Play right away"
                text="Ten general questions, ready in a minute or two. Whoever joins later plays the same ten."
                action={busy === "play" ? "Starting…" : "Play now"}
                disabled={busy !== null}
                onClick={() => onWait(false)}
              />
            </ul>
          </PanelBody>
        </Panel>
      )}

      {!match && search.open.length > 0 && (
        <Panel aria-label="Open duels">
          <PanelHead title="Or join an open duel" />
          <PanelBody>
            <ul className="divide-y">
              {search.open.map((duel) => (
                <li
                  key={duel.code}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium break-words">{duel.topic}</p>
                    <p className="text-muted-foreground">{duel.from}</p>
                    <SetupLine
                      duel={duel}
                      withNotes={duel.with_notes && hasNote}
                      similarNotes={duel.similar_notes}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => onJoin(duel)}
                    aria-label={`Play ${duel.topic} against ${duel.from}`}
                  >
                    Play
                  </Button>
                </li>
              ))}
            </ul>
          </PanelBody>
          {hasNote && search.open.some((duel) => duel.with_notes) && (
            <PanelFoot>Joining a duel that uses notes brings your picked note along.</PanelFoot>
          )}
        </Panel>
      )}
    </div>
  );
}

function Option({
  title,
  text,
  action,
  main = false,
  disabled,
  onClick,
}: {
  title: string;
  text: string;
  action: string;
  main?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm sm:px-6">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="font-medium">{title}</h3>
        <p className="text-muted-foreground">{text}</p>
      </div>
      <Button variant={main ? "default" : "outline"} disabled={disabled} onClick={onClick}>
        {action}
      </Button>
    </li>
  );
}
