import type { NoteOption } from "@/lib/duel-notes";

/** The look of a text field, for the browser's own select and textarea. */
export const FIELD =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 w-full min-w-0 rounded-lg border px-3 py-2 text-base outline-none focus-visible:ring-3 md:text-sm";

/** Picks one of the student's notes or PDFs, or none. */
export function NoteSelect({
  id,
  notes,
  value,
  onChange,
  describedBy,
}: {
  id: string;
  notes: NoteOption[];
  value: string;
  onChange: (sourceId: string) => void;
  describedBy?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-describedby={describedBy}
      className={`${FIELD} h-11`}
    >
      <option value="">No note</option>
      {notes.map((note) => (
        <option key={note.id} value={note.id}>
          {note.title}
          {note.kind === "pdf" ? " (PDF)" : ""}
        </option>
      ))}
    </select>
  );
}
