import { Select } from "@/components/ui/input";
import type { NoteOption } from "@/lib/duel-notes";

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
    <Select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-describedby={describedBy}
    >
      <option value="">No note</option>
      {notes.map((note) => (
        <option key={note.id} value={note.id}>
          {note.title}
          {note.kind === "pdf" ? " (PDF)" : ""}
        </option>
      ))}
    </Select>
  );
}
