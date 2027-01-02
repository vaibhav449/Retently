"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The code in what was typed: the code itself, or a pasted invitation link. */
export const codeIn = (text: string): string =>
  (text.trim().split(/[?#]/)[0] ?? "").replace(/\/+$/, "").split("/").at(-1)?.toUpperCase() ?? "";

/** "I have a code": opens the invitation. */
export function CodeForm() {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = codeIn(text);
    if (code) router.push(`/duels/join/${encodeURIComponent(code)}`);
  }

  return (
    <form onSubmit={open} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Label htmlFor={id}>Got a code from a friend?</Label>
      <div className="flex w-full gap-2 sm:w-72">
        <Input
          id={id}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="K7MWQ2XF"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={200}
          required
        />
        <Button type="submit" variant="outline" size="lg">
          Open
        </Button>
      </div>
    </form>
  );
}
