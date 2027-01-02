"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Panel, PanelBody, PanelFoot, PanelHead } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocalTime } from "../local-time";

/** The invitation link, to copy or to share from a phone. */
export function InviteLink({
  url,
  code,
  listed,
  joinBy,
  topic,
}: {
  url: string;
  code: string;
  listed: boolean;
  joinBy: string;
  topic: string;
}) {
  const id = useId();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Not allowed here: the link is selected, so the student can copy it by hand.
      (document.getElementById(id) as HTMLInputElement | null)?.select();
    }
  }

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Retently duel", text: `Beat me at ${topic}!`, url });
      } else await copy();
    } catch {
      // The student closed the share sheet.
    }
  }

  return (
    <Panel>
      <PanelHead title={listed ? "You can also invite a friend" : "Send your friend this link"} />
      <PanelBody className="flex flex-wrap gap-2 p-3">
        <Label htmlFor={id} className="sr-only">
          Invitation link
        </Label>
        <Input
          id={id}
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
          className="w-auto flex-1 basis-56"
        />
        <Button size="lg" onClick={() => void copy()}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </Button>
        <Button size="lg" variant="outline" onClick={() => void share()}>
          <Share2 aria-hidden />
          Share
        </Button>
      </PanelBody>
      <PanelFoot>
        <p>
          Or tell them the code{" "}
          <strong className="text-foreground font-mono font-medium">{code}</strong>. The first
          person to open it can join, until <LocalTime iso={joinBy} />.
        </p>
      </PanelFoot>
    </Panel>
  );
}
