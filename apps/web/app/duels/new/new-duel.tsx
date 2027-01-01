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
import { Link2, UserSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, failureText, RequestFailed } from "@/lib/duel-client";
import type { NoteOption } from "@/lib/duel-notes";
import { cn } from "@/lib/utils";
import { NoteSelect } from "../note-select";
import { DUEL_BUTTON, Problem } from "../parts";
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
    <form onSubmit={submit} className="study-panel flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.topic}>Topic</Label>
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
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Level</legend>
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
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">What is it for?</legend>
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
      </fieldset>

      {purpose === "exam" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.exam}>Exam</Label>
            <select
              id={ids.exam}
              value={examKey}
              onChange={(event) => setExamKey(event.target.value as ExamKey | "")}
              required
              className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 h-11 w-full min-w-0 rounded-lg border px-3 text-base outline-none focus-visible:ring-3 md:text-sm"
            >
              <option value="" disabled>
                Choose the exam
              </option>
              {EXAM_KEYS.map((key) => (
                <option key={key} value={key}>
                  {EXAM_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          {examKey === "other" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={ids.name}>Name of the exam</Label>
              <Input
                id={ids.name}
                value={examName}
                onChange={(event) => setExamName(event.target.value)}
                minLength={2}
                maxLength={60}
                autoComplete="off"
                required
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.note}>Your note (optional)</Label>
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
      </div>

      {problem && <Problem>{problem}</Problem>}
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <Button
          type="submit"
          value="friend"
          size="lg"
          className={DUEL_BUTTON}
          disabled={busy !== null}
        >
          <Link2 aria-hidden />
          {busy === "friend" ? "Creating…" : "Invite a friend"}
        </Button>
        <Button type="submit" value="search" size="lg" variant="outline" disabled={busy !== null}>
          <UserSearch aria-hidden />
          {busy === "search" ? "Looking…" : "Find someone"}
        </Button>
      </div>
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
    <label
      className={cn(
        "has-focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-0.5 rounded-xl border px-4 py-3 transition-colors has-focus-visible:ring-3",
        checked ? "border-duels bg-duels/8" : "hover:border-duels/40 hover:bg-duels/5",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChoose} className="sr-only" />
      <span className="text-sm font-semibold">{label}</span>
      <span className="text-muted-foreground text-xs">{hint}</span>
    </label>
  );
}
