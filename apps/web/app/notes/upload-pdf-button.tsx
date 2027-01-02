"use client";

import { uploadPdfErrorSchema, uploadPdfResponseSchema } from "@repo/contracts";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type State =
  { kind: "idle" } | { kind: "uploading"; name: string } | { kind: "failed"; message: string };

/** Picks a PDF, POSTs it to /api/sources/pdf, then opens it. Refusals show the server's reason. */
export function UploadPdfButton() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function upload(file: File) {
    setState({ kind: "uploading", name: file.name });
    const form = new FormData();
    form.append("file", file);
    try {
      const response = await fetch("/api/sources/pdf", { method: "POST", body: form });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const body: unknown = await response.json();
      if (response.status === 201) {
        const { source_id } = uploadPdfResponseSchema.parse(body);
        router.push(`/notes/pdf/${source_id}`);
        return;
      }
      const refused = uploadPdfErrorSchema.safeParse(body);
      setState({
        kind: "failed",
        message: refused.success ? refused.data.message : "Couldn’t upload this PDF. Try again.",
      });
    } catch (error) {
      console.error(error);
      setState({ kind: "failed", message: "Couldn’t upload this PDF. Try again." });
    }
  }

  return (
    <div className="relative flex items-center">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <Button
        variant="outline"
        onClick={() => input.current?.click()}
        disabled={state.kind === "uploading"}
      >
        <FileUp aria-hidden />
        {state.kind === "uploading" ? "Reading the PDF…" : "Upload PDF"}
      </Button>
      {state.kind === "failed" && (
        <p
          role="alert"
          className="text-destructive bg-background absolute start-0 top-full z-10 mt-2 w-72 text-sm"
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
