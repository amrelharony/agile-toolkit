import { cn } from "@/lib/utils";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";

/**
 * The 2020 Scrum Guide's credit box, built from GUIDE_ATTRIBUTION (the one
 * source of the credit): the title and its authors, the © line, the licence
 * (linked to its legal code), that it is shown unchanged (linked to the
 * source), that the toolkit's notes are ours, and that the authors don't
 * endorse this site. Its text is GUIDE_ATTRIBUTION.text, word for word.
 *
 * Server-safe (no hooks, no "use client"): the server-rendered Reader shows
 * it above the Guide and again at its end.
 */

const A = GUIDE_ATTRIBUTION;
/** "Shown here unchanged, from " before the linked source. */
const UNCHANGED_LEAD = A.unchanged.slice(0, A.unchanged.indexOf(A.source));

const LINK =
  "rounded-sm text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function ScrumGuideCredit({
  className,
  label = "Credit",
}: {
  className?: string;
  /** The box's accessible name. */
  label?: string;
}) {
  return (
    <aside
      aria-label={label}
      data-sg-credit=""
      className={cn(
        "min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-xs leading-relaxed text-sub",
        className
      )}
    >
      <p>
        {A.title} by {A.authors}. {A.copyright}. Offered under the{" "}
        <a href={A.licenceUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
          {A.licence}
        </a>
        . {UNCHANGED_LEAD}
        <a href={A.sourceUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
          {A.source}
        </a>
        .
      </p>
      <p className="mt-1">
        {A.notes} {A.endorsement}
      </p>
    </aside>
  );
}
