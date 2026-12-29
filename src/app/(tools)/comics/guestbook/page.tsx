import type { Metadata } from "next";
import { FormPrivacyNote } from "@/components/data/form-privacy-note";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrBeside } from "@/components/shared/amr-still";
import { Card } from "@/components/ui/card";
import { COMMUNITY_URL, GUESTBOOK_ROUTE, type GuestbookNote } from "@/lib/comics/guestbook";
import { listApprovedNotes } from "@/lib/comics/guestbook-store";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { GUESTBOOK_FORM_NOTE } from "@/lib/site/disclosures";
import { cn } from "@/lib/utils";
import { comicMetadata } from "../comic-metadata";
import { PenLine } from "../components/pen-line";
import { GuestbookForm } from "./guestbook-form";
import { FLOURISH } from "@/lib/ink/drawings/marks";
import { DOODLES } from "@/lib/ink/drawings/options/comics-guestbook";
import { guestbookArt } from "@/lib/ink/drawings/pages/guestbook";

/** Refreshed about every 10 minutes, and at once when a note is approved. */
export const revalidate = 600;

// Out of search: a guestbook is only worth spamming if it's indexed.
export const metadata: Metadata = comicMetadata({
  title: "Guestbook — Agile at Work",
  description: "Notes from readers of Agile at Work.",
  canonical: GUESTBOOK_ROUTE,
  index: false,
});

/** One note in so many has a doodle in its margin. */
const DOODLE_EVERY = 3;

/** A name as its writer signs it; one in letters the hand face lacks keeps the page's own. */
const SIGNED =
  "mt-2 w-fit break-words font-[family-name:var(--font-hand),var(--font-inter),sans-serif] text-lg leading-tight text-text";

/**
 * What readers have written, as the pages of one book: a ruled line after each
 * note, and its writer's name signed by hand. Down the left page first, then the
 * right, so the list reads in its own order.
 */
function ReadersNotes({ notes }: { notes: readonly GuestbookNote[] }) {
  return (
    <Card className="@container relative">
      {/* Wide enough, the book lies open: two pages and the fold between them. */}
      {notes.length > 1 ? (
        <span
          aria-hidden="true"
          className="ink-slot pointer-events-none absolute inset-y-0 left-1/2 hidden w-3 -translate-x-1/2 border-x border-[var(--rule)] bg-surface-deep @xl:block"
        />
      ) : null}
      <ul className={cn("list-none p-4 sm:p-6", notes.length > 1 && "@xl:columns-2 @xl:gap-14")}>
        {notes.map((note, i) => (
          <li key={note.id} className="break-inside-avoid pb-3 pt-1">
            {i % DOODLE_EVERY === 0 ? (
              <InkArt
                drawing={DOODLES[(i / DOODLE_EVERY) % DOODLES.length]}
                still
                className="ink-slot float-right ml-3 h-10 w-10"
              />
            ) : null}
            <p className="whitespace-pre-wrap break-words text-text">{note.message}</p>
            <p className={SIGNED}>{note.name}</p>
            <InkArt drawing={FLOURISH} still className="mt-1 h-3 w-[4.5rem]" />
            {i < notes.length - 1 ? <PenLine quiet className="mt-3" /> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * /comics/guestbook: notes readers have left, once Amr has approved them, and
 * the form to leave one. Nothing anyone writes shows until it's approved.
 */
export default async function GuestbookPage() {
  const notes = await listApprovedNotes();
  return (
    <ToolPageWrapper
      art={guestbookArt}
      title="Guestbook"
      description="Notes from readers of Agile at Work"
    >
      <div className="max-w-2xl space-y-6">
        <section aria-labelledby="sign-heading" className="space-y-3">
          <h2 id="sign-heading" className="font-display text-lg font-semibold text-text">
            Leave a note
          </h2>
          <p className="text-sub">
            A story that rang true, or a question for Amr. Notes appear here once he has read them.
          </p>
          <GuestbookForm />
          <FormPrivacyNote note={GUESTBOOK_FORM_NOTE} />
        </section>

        {COMMUNITY_URL ? (
          <p className="text-sub">
            Talk with other readers in the{" "}
            <a
              href={COMMUNITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline"
            >
              WhatsApp community
            </a>
            .
          </p>
        ) : null}

        <section aria-labelledby="notes-heading" className="space-y-3">
          <h2 id="notes-heading" className="font-display text-lg font-semibold text-text">
            From readers
          </h2>
          {notes.length === 0 ? (
            <AmrBeside picture={AMR_NOTHING_YET}>
              <p className="text-sub">No notes yet.</p>
            </AmrBeside>
          ) : (
            <ReadersNotes notes={notes} />
          )}
        </section>
      </div>
    </ToolPageWrapper>
  );
}
