"use client";

import { DOCUMENT_MARKDOWN_MAX, type NoteCheck, type NoteFinding } from "@repo/contracts";
import UniqueID from "@tiptap/extension-unique-id";
import { Markdown } from "@tiptap/markdown";
import {
  type Editor,
  EditorContent,
  type JSONContent,
  useEditor,
  useEditorState,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
  Upload,
} from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { Panel, PanelBody, PanelHead } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CheckNotes } from "./check-notes";
import { locateQuote, plainText } from "./find-quote";
import { GenerateQuestions } from "./generate-questions";
import { type SaveStatus, useAutosave } from "./use-autosave";

/**
 * Block nodes that get a stable id (`attrs.id`), kept across edits and saves. Chunks record the
 * ids they cover, so a citation can scroll back to the block a question came from.
 */
const BLOCK_TYPES = ["heading", "paragraph", "blockquote", "codeBlock", "listItem"];

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  failed: "Couldn't save. Retrying…",
  conflict: "This note was changed in another tab.",
  signed_out: "You were signed out. Sign in again to keep editing.",
};

interface NoteEditorProps {
  documentId: string;
  /** The note's `sources` row; null for a note created outside the documents API. */
  sourceId: string | null;
  /** TipTap JSON from `documents.content_json`; null for a note that was never saved. */
  initialContent: JSONContent | null;
  initialVersion: number;
  /** What the mistake finder already knows about this note; null without a source. */
  initialCheck: NoteCheck | null;
}

/** Replaces a finding's sentence in the editor. False when the sentence is no longer there. */
function applyCorrection(editor: Editor, finding: NoteFinding): boolean {
  let range: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (range) return false;
    if (!node.isTextblock) return true;
    // One character per inline leaf (a line break), so text offsets are document offsets.
    const text = node.textBetween(0, node.content.size, undefined, " ");
    const found = locateQuote(text, finding.quote);
    if (found) range = { from: pos + 1 + found.from, to: pos + 1 + found.to };
    return false;
  });
  if (!range) return false;
  const { from, to } = range as { from: number; to: number };
  // A normal edit: it autosaves, and Ctrl+Z undoes it.
  editor.view.dispatch(editor.state.tr.insertText(plainText(finding.correction), from, to));
  return true;
}

/** The note's TipTap editor. Every change is autosaved as TipTap JSON and Markdown. */
export function NoteEditor({
  documentId,
  sourceId,
  initialContent,
  initialVersion,
  initialCheck,
}: NoteEditorProps) {
  const autosave = useAutosave(documentId, initialVersion);
  const { schedule, flush } = autosave;
  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{ error: boolean; message: string } | null>(
    null,
  );

  const editor = useEditor({
    extensions: [StarterKit, Markdown, UniqueID.configure({ types: BLOCK_TYPES })],
    content: initialContent ?? "",
    // The server renders no editor; creating it in the browser only avoids a hydration mismatch.
    immediatelyRender: false,
    // The toolbar subscribes to what it needs with useEditorState instead.
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "tiptap min-h-[28rem] px-5 py-6 outline-none sm:px-10 sm:py-9",
        "aria-label": "Note",
      },
    },
    onUpdate: ({ editor }) => {
      // Read when the save is sent, not now, so the save carries the latest text.
      schedule(() => ({ content_json: editor.getJSON(), content_md: editor.getMarkdown() }));
    },
  });

  // Stop typing that could never be saved: another tab's newer version, or no session.
  const locked = autosave.status === "conflict" || autosave.status === "signed_out";
  useEffect(() => {
    if (editor && locked) editor.setEditable(false);
  }, [editor, locked]);

  async function importNote(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !editor || !editor.isEditable || importing) return;
    setImportStatus(null);
    setImporting(true);

    try {
      const markdown = /\.(md|markdown)$/i.test(file.name);
      if (!markdown && !/\.txt$/i.test(file.name))
        throw new Error("Choose a text or Markdown file.");
      if (file.size > DOCUMENT_MARKDOWN_MAX * 4)
        throw new Error("This file is too large for one note.");
      const content = (await file.text()).trim();
      if (!editor.isEditable || editor.isDestroyed) return;
      if (!content) throw new Error("This file is empty.");
      if (content.length > DOCUMENT_MARKDOWN_MAX)
        throw new Error("This file is too large for one note.");

      const blocks = markdown
        ? editor.markdown?.parse(content).content
        : content.split(/\r?\n/).map((line) => ({
            type: "paragraph",
            ...(line ? { content: [{ type: "text", text: line }] } : {}),
          }));
      if (!blocks?.length) throw new Error("This file has no readable content.");
      const doc = {
        type: "doc",
        content: editor.isEmpty ? blocks : [...(editor.getJSON().content ?? []), ...blocks],
      };
      if ((editor.markdown?.serialize(doc).length ?? content.length) > DOCUMENT_MARKDOWN_MAX) {
        throw new Error("The combined note is too long. Import this file into a new note.");
      }
      const inserted = editor.isEmpty
        ? editor.commands.setContent(doc)
        : editor.commands.insertContentAt(editor.state.doc.content.size, blocks);
      if (!inserted) throw new Error("Couldn’t add the file to your note.");
      setImportStatus({ error: false, message: `Added ${file.name}.` });
    } catch (error) {
      setImportStatus({
        error: true,
        message: error instanceof Error ? error.message : "Couldn’t open this file.",
      });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Panel aria-label="Your note">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-0.5 ps-1 pe-3">
          {editor ? <Toolbar editor={editor} disabled={locked} /> : <div className="h-8" />}
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <input
              ref={fileInput}
              type="file"
              accept=".txt,.md,.markdown"
              className="hidden"
              onChange={(event) => void importNote(event)}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={!editor || locked || importing}
              onClick={() => fileInput.current?.click()}
              title="Append a text or Markdown file"
            >
              <Upload aria-hidden /> {importing ? "Importing…" : "Import file"}
            </Button>
            <p
              aria-live="polite"
              className={cn(
                "shrink-0 text-[0.8125rem]",
                autosave.status === "saved" ||
                  autosave.status === "saving" ||
                  autosave.status === "unsaved"
                  ? "text-muted-foreground"
                  : "text-destructive",
              )}
            >
              {STATUS_TEXT[autosave.status]}
            </p>
          </div>
        </div>
        <PanelBody>
          {importStatus && (
            <p
              role={importStatus.error ? "alert" : "status"}
              className={cn(
                "border-b px-5 py-2.5 text-sm sm:px-10",
                importStatus.error ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {importStatus.message}
            </p>
          )}
          {locked && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3 text-sm sm:px-10"
            >
              <span>Your latest edits here were not saved. Reload to get the saved note.</span>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                Reload
              </Button>
            </div>
          )}
          {editor ? (
            <EditorContent editor={editor} />
          ) : (
            <p className="text-muted-foreground min-h-[28rem] px-5 py-6 text-sm sm:px-10 sm:py-9">
              Loading the editor…
            </p>
          )}
        </PanelBody>
      </Panel>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel aria-labelledby="practice">
          <PanelHead id="practice" title="Practice questions" />
          <PanelBody className="flex flex-col gap-3 p-3">
            <p className="text-muted-foreground text-sm">
              Generate questions from this note and add them to your daily review.
            </p>
            <GenerateQuestions
              endpoint={`/api/documents/${documentId}/questions`}
              sourceId={sourceId}
              flush={flush}
              disabled={!editor || locked}
            />
          </PanelBody>
        </Panel>
        {sourceId && initialCheck && (
          <CheckNotes
            sourceId={sourceId}
            initial={initialCheck}
            flush={flush}
            onFix={(finding) => editor !== null && applyCorrection(editor, finding)}
            disabled={!editor || locked}
          />
        )}
      </div>
    </div>
  );
}

function Toolbar({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      h2: editor.isActive("heading", { level: 2 }),
      h3: editor.isActive("heading", { level: 3 }),
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
    }),
  });

  const tools: { key: keyof typeof active; label: string; icon: LucideIcon; run: () => void }[] = [
    {
      key: "h2",
      label: "Heading",
      icon: Heading2,
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      key: "h3",
      label: "Subheading",
      icon: Heading3,
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      key: "bold",
      label: "Bold",
      icon: Bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: "italic",
      label: "Italic",
      icon: Italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: "bulletList",
      label: "Bulleted list",
      icon: List,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: "orderedList",
      label: "Numbered list",
      icon: ListOrdered,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
  ];

  return (
    <div role="toolbar" aria-label="Formatting" className="flex gap-0.5">
      {tools.map(({ key, label, icon: Icon, run }) => (
        <Button
          key={key}
          type="button"
          variant={active[key] ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={label}
          aria-pressed={active[key]}
          disabled={disabled}
          onClick={run}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );
}
