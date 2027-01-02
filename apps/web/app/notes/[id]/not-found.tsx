import { FileQuestionMark } from "lucide-react";
import Link from "next/link";
import { PageShell } from "@/components/page";
import { Empty } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";

export default function NoteNotFound() {
  return (
    <PageShell width="wide">
      <Empty
        heading="h1"
        icon={<FileQuestionMark aria-hidden />}
        title="Note not found"
        action={
          <Link href="/notes" className={buttonVariants({ variant: "outline" })}>
            Back to your notes
          </Link>
        }
      >
        It may have been deleted, or it belongs to someone else.
      </Empty>
    </PageShell>
  );
}
