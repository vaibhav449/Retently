import Link from "next/link";

export default function NoteNotFound() {
  return (
    <div className="study-panel flex flex-col items-start gap-3">
      <h1 className="font-display text-2xl font-bold tracking-tight">Note not found</h1>
      <p className="text-muted-foreground text-sm">
        It may have been deleted, or it belongs to someone else.
      </p>
      <Link href="/notes" className="text-notes text-sm font-semibold hover:underline">
        Back to your notes
      </Link>
    </div>
  );
}
