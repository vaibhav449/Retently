"use client";

import {
  CHAT_MESSAGE_MAX,
  type ChatMessage,
  chatMessageSchema,
  chatMessagesResponseSchema,
  type DuelRoom,
  type RoomClosed,
} from "@repo/contracts";
import { SendHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { PageHeader } from "@/components/page";
import { Panel, PanelBody, PanelHead } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, failureText } from "@/lib/duel-client";
import { subscribe } from "@/lib/events";
import { cn } from "@/lib/utils";
import { LocalTime } from "../../local-time";
import { useDuelUpdates } from "../../use-duel-updates";
import { ResultQuestion } from "../result";
import { Safety } from "../safety";
import { leavesGap, mergeMessages, type Outgoing, stillOutgoing } from "./messages";

/** How often the page asks for messages the socket may have lost. */
const CATCH_UP_EVERY_MS = 20_000;

/** The room after a duel: the chat, next to the ten questions it is about. */
export function Room({ initial }: { initial: DuelRoom }) {
  const [messages, setMessages] = useState(initial.chat.messages);
  const [hasOlder, setHasOlder] = useState(initial.chat.has_older);
  const [closed, setClosed] = useState(initial.chat.closed);
  const [blocked, setBlocked] = useState(initial.blocked_by_you);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [about, setAbout] = useState<ChatMessage | null>(null);
  const path = `/api/duels/${initial.duel_id}/messages`;

  function add(more: ChatMessage[]) {
    setMessages((have) => mergeMessages(have, more));
    setOutgoing((waiting) => stillOutgoing(waiting, more));
  }

  /** Everything after the last message here: after a lost connection, or an event out of order. */
  async function catchUp() {
    try {
      let after = messages.at(-1)?.seq ?? 0;
      for (;;) {
        const page = await call(`${path}?after=${after}`, chatMessagesResponseSchema);
        add(page.messages);
        setClosed(page.closed);
        const last = page.messages.at(-1);
        if (!last) return;
        after = last.seq;
      }
    } catch (error) {
      // The timer tries again.
      console.error(error);
    }
  }

  // "discussion" events cover a block; the timer and coming back to the tab cover lost messages.
  useDuelUpdates(initial.duel_id, () => void catchUp(), CATCH_UP_EVERY_MS);

  const receive = useEffectEvent((message: ChatMessage) => {
    if (leavesGap(messages, message)) void catchUp();
    else add([message]);
  });
  useEffect(
    () =>
      subscribe("chat.message", ({ payload }) => {
        if (payload.duel_id === initial.duel_id) receive(payload.message);
      }),
    [initial.duel_id],
  );

  async function loadOlder() {
    const first = messages[0];
    if (!first) return;
    const page = await call(`${path}?before=${first.seq}`, chatMessagesResponseSchema);
    setMessages((have) => mergeMessages(have, page.messages));
    setHasOlder(page.has_older);
  }

  async function send(message: Outgoing) {
    const trying = { ...message, failed: null };
    setOutgoing((waiting) => [
      ...waiting.filter((other) => other.client_msg_id !== message.client_msg_id),
      trying,
    ]);
    try {
      const stored = await call(path, chatMessageSchema, {
        method: "POST",
        body: {
          client_msg_id: message.client_msg_id,
          body: message.body,
          question_id: message.question?.id ?? null,
        },
      });
      receiveOwn(stored);
    } catch (error) {
      const failed = failureText(error);
      setOutgoing((waiting) =>
        waiting.map((other) =>
          other.client_msg_id === message.client_msg_id ? { ...other, failed } : other,
        ),
      );
    }
  }
  function receiveOwn(stored: ChatMessage) {
    if (leavesGap(messages, stored)) void catchUp();
    add([stored]);
  }

  return (
    <>
      <PageHeader
        title={initial.subject}
        description={`You and ${initial.opponent} · ${initial.topic}`}
      />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel aria-label={`Chat with ${initial.opponent}`}>
          <PanelBody>
            <Messages
              messages={messages}
              outgoing={outgoing}
              opponent={initial.opponent}
              hasOlder={hasOlder}
              onOlder={loadOlder}
              onRetry={(message) => void send(message)}
              onReport={setAbout}
              readPath={`${path}/read`}
            />
          </PanelBody>
          {closed ? (
            <p className="text-muted-foreground px-3 py-2.5 text-sm">
              {closedText(closed, blocked, initial.opponent)}
            </p>
          ) : (
            <Composer questions={initial.questions} onSend={(message) => void send(message)} />
          )}
        </Panel>

        <Panel aria-labelledby="room-questions">
          <PanelHead id="room-questions" title="The ten questions">
            <span className="text-muted-foreground text-[0.8125rem]">
              You, then {initial.opponent}
            </span>
          </PanelHead>
          <PanelBody>
            <ol className="divide-y">
              {initial.questions.map((question) => (
                <li key={question.id}>
                  <ResultQuestion
                    question={question}
                    opponent={initial.opponent}
                    open={question.id === initial.question_id}
                  />
                </li>
              ))}
            </ol>
          </PanelBody>
        </Panel>
      </div>
      {closed !== "gone" && (
        <Safety
          duelId={initial.duel_id}
          opponent={initial.opponent}
          blocked={blocked}
          about={about}
          onAboutDone={() => setAbout(null)}
          onChange={async (nowBlocked) => {
            setBlocked(nowBlocked);
            await catchUp();
          }}
        />
      )}
    </>
  );
}

function closedText(closed: RoomClosed, byYou: boolean, opponent: string): string {
  switch (closed) {
    case "quiet":
      return "Nobody wrote here for 7 days, so this room is now read-only.";
    case "blocked":
      return byYou
        ? `You blocked ${opponent}, so nobody can write here.`
        : "This room is closed. You can still read it.";
    case "gone":
      return `${opponent} has left Retently. You can still read this room.`;
  }
}

/** Close enough to the end that a new message should scroll into view. */
const NEAR_END_PX = 120;

function Messages({
  messages,
  outgoing,
  opponent,
  hasOlder,
  onOlder,
  onRetry,
  onReport,
  readPath,
}: {
  messages: ChatMessage[];
  outgoing: Outgoing[];
  opponent: string;
  hasOlder: boolean;
  onOlder: () => Promise<void>;
  onRetry: (message: Outgoing) => void;
  onReport: (message: ChatMessage) => void;
  readPath: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  /** Whether the reader is at the end: then new messages scroll into view. */
  const atEnd = useRef(true);
  const [problem, setProblem] = useState<string | null>(null);
  const last = messages.at(-1)?.seq ?? 0;

  useEffect(() => {
    if (atEnd.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last, outgoing.length]);

  // Seen once it is here and the tab is in front. Missing one only keeps "1 new message" longer.
  useEffect(() => {
    if (last === 0) return;
    const markRead = () => {
      if (document.visibilityState !== "visible") return;
      call(readPath, null, { method: "POST", body: { seq: last } }).catch(console.error);
    };
    markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [last, readPath]);

  async function older() {
    const box = list.current;
    const fromEnd = box ? box.scrollHeight - box.scrollTop : 0;
    try {
      setProblem(null);
      await onOlder();
      // Stay on the message the reader was looking at.
      requestAnimationFrame(() => box?.scrollTo({ top: box.scrollHeight - fromEnd }));
    } catch (error) {
      setProblem(failureText(error));
    }
  }

  return (
    <div
      ref={list}
      role="log"
      aria-label="Messages"
      tabIndex={0}
      onScroll={({ currentTarget: box }) => {
        atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END_PX;
      }}
      // The first messages sit at the bottom, next to the field, and not at the top of an empty box.
      // (`justify-end` would do that too, but then a long list can't be scrolled up.)
      className="flex h-[clamp(16rem,52dvh,34rem)] flex-col gap-3 overflow-y-auto rounded-lg p-4 *:first:mt-auto focus-visible:outline-offset-[-2px]"
    >
      {hasOlder && (
        <Button variant="ghost" size="sm" className="self-center" onClick={() => void older()}>
          Show older messages
        </Button>
      )}
      {problem && <p className="text-destructive text-center text-sm">{problem}</p>}
      {messages.length === 0 && outgoing.length === 0 && (
        <p className="text-muted-foreground m-auto max-w-xs text-center text-sm">
          Say hello. {opponent} sees your message right away, or when they come back.
        </p>
      )}
      {messages.map((message) => (
        <Bubble
          key={message.seq}
          mine={message.mine}
          author={opponent}
          body={message.body}
          question={message.question}
        >
          <LocalTime iso={message.created_at} short />
          {!message.mine && (
            <button
              type="button"
              onClick={() => onReport(message)}
              className="hover:text-foreground rounded-sm transition-colors"
            >
              Report
            </button>
          )}
        </Bubble>
      ))}
      {outgoing.map((message) => (
        <Bubble
          key={message.client_msg_id}
          mine
          author="You"
          body={message.body}
          question={message.question?.position ?? null}
        >
          {message.failed === null ? (
            <span>Sending…</span>
          ) : (
            <>
              <span role="alert" className="text-destructive">
                {message.failed}
              </span>
              <button
                type="button"
                onClick={() => onRetry(message)}
                className="text-foreground rounded-sm font-medium underline underline-offset-2"
              >
                Try again
              </button>
            </>
          )}
        </Bubble>
      ))}
    </div>
  );
}

function Bubble({
  mine,
  author,
  body,
  question,
  children,
}: {
  mine: boolean;
  author: string;
  body: string;
  question: number | null;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn("flex max-w-[85%] flex-col gap-1", mine ? "items-end self-end" : "self-start")}
    >
      <div
        className={cn(
          "rounded-xl px-3.5 py-2 text-sm leading-relaxed",
          mine ? "bg-foreground text-background rounded-ee-sm" : "bg-accent rounded-es-sm",
        )}
      >
        <span className="sr-only">{mine ? "You" : author}: </span>
        {question !== null && (
          <span className="block text-[0.8125rem] opacity-70">Question {question}</span>
        )}
        {/* Plain text on purpose: nothing in a message becomes a link or markup. */}
        <span className="break-words whitespace-pre-wrap">{body}</span>
      </div>
      {/* The time is filled in by the browser; its line is there before, or the end would move. */}
      <div className="text-muted-foreground flex min-h-4 flex-wrap items-center gap-2 px-1 text-xs">
        {children}
      </div>
    </div>
  );
}

function Composer({
  questions,
  onSend,
}: {
  questions: DuelRoom["questions"];
  onSend: (message: Outgoing) => void;
}) {
  const [body, setBody] = useState("");
  const [questionId, setQuestionId] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const bodyId = useId();
  const questionField = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    const question = questions.find((entry) => entry.id === questionId);
    onSend({
      client_msg_id: crypto.randomUUID(),
      body: text,
      question: question ? { id: question.id, position: question.position } : null,
      failed: null,
    });
    setBody("");
    setQuestionId("");
  }

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-2 p-1.5">
      <div className="flex items-end gap-2">
        <Label htmlFor={bodyId} className="sr-only">
          Your message
        </Label>
        <Textarea
          id={bodyId}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends and Shift+Enter starts a new line, except while typing with an IME.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            form.current?.requestSubmit();
          }}
          placeholder="Write a message"
          maxLength={CHAT_MESSAGE_MAX}
          rows={2}
          className="flex-1 resize-none"
        />
        <Button type="submit" size="icon-lg" aria-label="Send" disabled={!body.trim()}>
          <SendHorizontal aria-hidden />
        </Button>
      </div>
      <div className="flex items-center gap-2 ps-1 text-sm">
        <Label htmlFor={questionField} className="text-muted-foreground shrink-0 font-normal">
          About
        </Label>
        <div className="w-full max-w-xs">
          <Select
            id={questionField}
            value={questionId}
            onChange={(event) => setQuestionId(event.target.value)}
            className="h-8"
          >
            <option value="">the duel</option>
            {questions.map((question) => (
              <option key={question.id} value={question.id}>
                question {question.position}: {question.prompt}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </form>
  );
}
