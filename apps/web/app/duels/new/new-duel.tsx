"use client";

import {
  CONTACT_MESSAGE,
  type CreateDuelRequest,
  createDuelResponseSchema,
  DUEL_SECONDS,
  DUEL_TOPIC_MAX,
  type DuelListing,
  duelSearchResponseSchema,
  EXAM_KEYS,
  EXAM_LABELS,
  type ExamKey,
  joinDuelResponseSchema,
  noContactInfo,
} from "@repo/contracts";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { FormRow } from "@/components/form-row";
import { Panel, PanelBody } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { call, failureText, RequestFailed } from "@/lib/duel-client";
import type { NoteOption } from "@/lib/duel-notes";
import { NoteSelect } from "../note-select";
import { Problem } from "../parts";
import { DIFFICULTY_LABEL } from "../text";
import { Found, type Search } from "./found";

type Difficulty = CreateDuelRequest["difficulty"];
type Purpose = CreateDuelRequest["purpose"];

const DIFFICULTY_HINT: Record<Difficulty, string> = {
  easy: "Know the facts",
  medium: "Understand and compare",
  hard: "Apply it to something new",
};

/** The form, and after "Find someone" the people who are waiting. Nothing is saved on the way. */
export function NewDuel({ notes }: { notes: NoteOption[] }) {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [purpose, setPurpose] = useState<Purpose>("fun");
  const [examKey, setExamKey] = useState<ExamKey | "">("");
  const [examName, setExamName] = useState("");
  const [busy, setBusy] = useState<"friend" | "search" | "wait" | "play" | "join" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const ids = { topic: useId(), note: useId(), noteHint: useId(), exam: useId(), name: useId() };

  const setup = {
    topic: topic.trim(),
    difficulty,
    purpose,
    exam_key: purpose === "exam" ? examKey || null : null,
    exam_name: purpose === "exam" && examKey === "other" ? examName.trim() : null,
    source_id: sourceId || null,
  };

  async function run(what: NonNullable<typeof busy>, work: () => Promise<void>) {
    setBusy(what);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(failureText(error));
      setBusy(null);
    }
  }

  const open = (duelId: string) => router.push(`/duels/${duelId}`);

  const inviteFriend = () =>
    run("friend", async () => {
      const body = { ...setup, listed: false };
      const made = await call("/api/duels", createDuelResponseSchema, { method: "POST", body });
      if (made.state === "created") open(made.duel_id);
    });

  /** Looks at the waiting list again, without the duels that were passed on. */
  async function look(seen: string[]) {
    const body = { ...setup, seen };
    const found = await call("/api/duels/search", duelSearchResponseSchema, {
      method: "POST",
      body,
    });
    setSearch({ ...found, seen });
    setBusy(null);
  }

  /** Goes on the waiting list, unless someone suitable started waiting a moment ago. */
  const startWaiting = (what: "wait" | "play", withNote: boolean) =>
    run(what, async () => {
      const seen = search?.seen ?? [];
      const body = { ...setup, source_id: withNote ? setup.source_id : null, listed: true, seen };
      const made = await call("/api/duels", createDuelResponseSchema, { method: "POST", body });
      if (made.state === "created") return open(made.duel_id);
      setSearch({ matches: [made.match], open: search?.open ?? [], seen });
      setBusy(null);
    });

  const pass = (code: string) => {
    if (!search) return;
    const rest = search.matches.filter((match) => match.code !== code);
    const seen = [...search.seen, code];
    setSearch({ ...search, matches: rest, seen });
    if (rest.length === 0) void run("search", () => look(seen));
  };

  const join = (listing: DuelListing) =>
    run("join", async () => {
      try {
        const body = { source_id: listing.with_notes ? setup.source_id : null };
        const path = `/api/duels/join/${encodeURIComponent(listing.code)}`;
        open((await call(path, joinDuelResponseSchema, { method: "POST", body })).duel_id);
      } catch (error) {
        const gone =
          error instanceof RequestFailed && ["full", "expired", "not_found"].includes(error.code);
        if (!gone) throw error;
        await look([...(search?.seen ?? []), listing.code]);
        setProblem("Someone else was faster, or it was cancelled.");
      }
    });

  if (search) {
    return (
      <Found
        search={search}
        topic={setup.topic}
        hasNote={setup.source_id !== null}
        busy={busy}
        problem={problem}
        onJoin={(listing) => void join(listing)}
        onPass={pass}
        onWait={(withNote) => void startWaiting(withNote ? "wait" : "play", withNote)}
        onBack={() => {
          setSearch(null);
          setProblem(null);
        }}
      />
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Both buttons submit, so the browser checks the fields for either one.
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (![setup.topic, setup.exam_name ?? ""].every(noContactInfo)) {
      setProblem(CONTACT_MESSAGE);
      return;
    }
    if (button?.value === "search") void run("search", () => look([]));
    else void inviteFriend();
  }

  return (
    <form onSubmit={submit}>
      <Panel>
        <PanelBody className="divide-y">
          <FormRow label="Topic" htmlFor={ids.topic}>
            <Input
              id={ids.topic}
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="CPU scheduling"
              minLength={3}
              maxLength={DUEL_TOPIC_MAX}
              autoComplete="off"
              required
            />
          </FormRow>

          <FormRow label="Level">
            <div className="grid gap-2 sm:grid-cols-3">
              {(["easy", "medium", "hard"] as const).map((level) => (
                <Choice
                  key={level}
                  name="difficulty"
                  checked={difficulty === level}
                  onChoose={() => setDifficulty(level)}
                  label={DIFFICULTY_LABEL[level]}
                  hint={DIFFICULTY_HINT[level]}
                />
              ))}
            </div>
          </FormRow>

          <FormRow label="What is it for?">
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice
                name="purpose"
                checked={purpose === "fun"}
                onChoose={() => setPurpose("fun")}
                label="For fun"
                hint={`${DUEL_SECONDS.fun} seconds a question`}
              />
              <Choice
                name="purpose"
                checked={purpose === "exam"}
                onChoose={() => setPurpose("exam")}
                label="For an exam"
                hint={`${DUEL_SECONDS.exam} seconds a question, in the exam's style`}
              />
            </div>
          </FormRow>

          {purpose === "exam" && (
            <FormRow label="Exam" htmlFor={ids.exam}>
              <Select
                id={ids.exam}
                value={examKey}
                onChange={(event) => setExamKey(event.target.value as ExamKey | "")}
                required
              >
                <option value="" disabled>
                  Choose the exam
                </option>
                {EXAM_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {EXAM_LABELS[key]}
                  </option>
                ))}
              </Select>
            </FormRow>
          )}
          {purpose === "exam" && examKey === "other" && (
            <FormRow label="Name of the exam" htmlFor={ids.name}>
              <Input
                id={ids.name}
                value={examName}
                onChange={(event) => setExamName(event.target.value)}
                minLength={2}
                maxLength={60}
                autoComplete="off"
                required
              />
            </FormRow>
          )}

          <FormRow label="Your note (optional)" htmlFor={ids.note}>
            <NoteSelect
              id={ids.note}
              notes={notes}
              value={sourceId}
              onChange={setSourceId}
              describedBy={ids.noteHint}
            />
            <p id={ids.noteHint} className="text-muted-foreground text-sm">
              {sourceId
                ? "If your opponent picks a note too: 3 questions from yours, 3 from theirs, 4 general. Your opponent sees the questions, never the note."
                : "Without a note, all ten questions are general ones on the topic."}
            </p>
          </FormRow>
        </PanelBody>
        <div className="flex flex-wrap items-center gap-2 p-2">
          {problem && (
            <div className="w-full px-1 pb-1">
              <Problem>{problem}</Problem>
            </div>
          )}
          <Button type="submit" value="friend" disabled={busy !== null}>
            {busy === "friend" ? "Creating…" : "Invite a friend"}
          </Button>
          <Button type="submit" value="search" variant="outline" disabled={busy !== null}>
            {busy === "search" ? "Looking…" : "Find someone"}
          </Button>
        </div>
      </Panel>
    </form>
  );
}

function Choice({
  name,
  checked,
  onChoose,
  label,
  hint,
}: {
  name: string;
  checked: boolean;
  onChoose: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="border-input bg-card not-has-checked:hover:border-foreground/40 not-has-checked:hover:bg-accent has-checked:border-foreground has-checked:bg-accent has-focus-visible:outline-ring relative flex cursor-pointer flex-col gap-0.5 rounded-lg border px-3 py-2.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChoose}
        className="peer sr-only"
      />
      <span className="pe-6 font-medium">{label}</span>
      <span className="text-muted-foreground text-[0.8125rem]">{hint}</span>
      <Check aria-hidden className="absolute end-3 top-3 hidden size-4 peer-checked:block" />
    </label>
  );
}
