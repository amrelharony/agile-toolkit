import Link from "@/components/motion/transition-link";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ScrumGuideCredit } from "@/components/scrum-guide/scrum-guide-credit";
import { getToolById } from "@/lib/constants/tools";
import { TOOLKIT_SPANNER } from "@/lib/ink/drawings/options/scrum-guide-reader";
import { GUIDE_2020 } from "@/lib/scrum-guide/guide-2020";
import type { GuideBlock, GuideRun, GuideText } from "@/lib/scrum-guide/ids";
import { GUIDE_REVISIONS_URL, guideNote, type GuideNote } from "@/lib/scrum-guide/notes";
import { SCRUM_PATTERNS_INDEX } from "@/lib/scrum-patterns/ids";
import { cn } from "@/lib/utils";
import { CopyLink } from "./copy-link";
import { CopyPart } from "./copy-part";
import { MarkRead } from "./mark-read";
import { PartMark } from "./reading-marks";

/**
 * The 2020 Scrum Guide, rendered on the server (no "use client"), so its
 * text reaches the page as HTML and never in a JavaScript chunk. page.tsx
 * passes it to the client as `reader`; the client wraps it, and switches the
 * notes off with `data-notes="off"` on that wrapper (a CSS rule hides every
 * `[data-sg-note]`), so this is never re-rendered.
 *
 * - The credit box (GUIDE_ATTRIBUTION) sits above the text and at its end.
 * - Contents: every part, in a "Contents" disclosure on a phone, a sticky
 *   column from md.
 * - Each part has the anchor `sg-<id>`, its heading, and the small client
 *   islands Copy link, Copy this part and, on the 8 top-level parts, Mark
 *   this part read. Its text is the Guide's, unchanged; every paragraph and
 *   list item is a `[data-sg-line]`, which the page's search reads.
 * - The toolkit's note on a part (lib/scrum-guide/notes, our own words)
 *   follows its text, never inside it, in a box labelled "From the toolkit
 *   (not part of the Guide)": collapsed on a phone, open from md, in a side
 *   column from xl.
 */

/** The label of every toolkit note. */
export const NOTES_LABEL = "From the toolkit (not part of the Guide)";

const LINK =
  "rounded-sm text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
/** Hidden while the client wrapper (`group/sg`) says the notes are off. */
const NOTE_HIDDEN = "group-data-[notes=off]/sg:hidden";

function Run({ run }: { run: GuideRun }) {
  let node: ReactNode = run.text;
  if (run.href) {
    node = (
      <a href={run.href} target="_blank" rel="noopener noreferrer" className={LINK}>
        {node}
      </a>
    );
  }
  if (run.strong) node = <strong>{node}</strong>;
  if (run.em) node = <em>{node}</em>;
  return <>{node}</>;
}

const Runs = ({ runs }: { runs: readonly GuideRun[] }) => (
  <>
    {runs.map((run, i) => (
      <Run key={i} run={run} />
    ))}
  </>
);

function Block({ block }: { block: GuideBlock }) {
  if ("items" in block) {
    const List = block.kind;
    return (
      <List className={cn("space-y-1 pl-5", block.kind === "ul" ? "list-disc" : "list-decimal")}>
        {block.items.map((item, i) => (
          <li key={i} data-sg-line="">
            <Runs runs={item} />
          </li>
        ))}
      </List>
    );
  }
  if (block.kind === "quote") {
    return (
      <blockquote className="border-l-2 border-accent pl-3">
        <p data-sg-line="">
          <Runs runs={block.runs} />
        </p>
      </blockquote>
    );
  }
  return (
    <p data-sg-line="">
      <Runs runs={block.runs} />
    </p>
  );
}

const PATTERN_NAMES = new Map(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p.name]));

function NoteBody({ note }: { note: GuideNote }) {
  const tools = note.tools.flatMap((id) => {
    const tool = getToolById(id);
    return tool ? [tool] : [];
  });
  const patterns = note.patterns.filter((id) => PATTERN_NAMES.has(id));
  return (
    <div className="space-y-1.5">
      {note.new2020 && (
        <p>
          {note.new2020}{" "}
          <a href={GUIDE_REVISIONS_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
            What changed in 2020
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      )}
      {tools.length > 0 && (
        <p>
          <span className="font-medium text-text">Tools that help:</span>{" "}
          {tools.map((tool, i) => (
            <span key={tool.id}>
              {i > 0 && ", "}
              <Link href={tool.path} className={LINK}>
                {tool.name}
              </Link>
            </span>
          ))}
        </p>
      )}
      {patterns.length > 0 && (
        <p>
          <span className="font-medium text-text">Patterns to look at:</span>{" "}
          {patterns.map((id, i) => (
            <span key={id}>
              {i > 0 && ", "}
              <Link href={`/scrum-guide?pattern=${id}`} className={LINK}>
                {PATTERN_NAMES.get(id)}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** The spanner that marks a slip as the toolkit's own. */
const Spanner = () => <InkArt drawing={TOOLKIT_SPANNER} still className="h-5 w-5 shrink-0" />;

/** A part's note: a collapsed disclosure on a phone, an open slip where the Contents stand beside the text. */
function Note({ note, title }: { note: GuideNote; title: string }) {
  return (
    <div
      data-sg-note=""
      className={cn("mt-3 min-w-0 text-xs leading-relaxed text-sub @[56rem]:mt-9", NOTE_HIDDEN)}
    >
      <details className="ink-note group @[40rem]:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 font-medium text-text [&::-webkit-details-marker]:hidden">
          <Spanner />
          <span>
            {NOTES_LABEL}
            <span className="sr-only">: {title}</span>
          </span>
          <ChevronDown
            className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="px-3 pb-3">
          <NoteBody note={note} />
        </div>
      </details>
      <aside
        aria-label={`${NOTES_LABEL}: ${title}`}
        className="ink-note taped hidden w-fit max-w-full px-3 pb-2.5 pt-3 @[40rem]:block @[56rem]:w-auto"
      >
        <div className="mb-1.5 flex items-start gap-1.5">
          <Spanner />
          <p className="min-w-0 font-medium text-text">{NOTES_LABEL}</p>
        </div>
        <NoteBody note={note} />
      </aside>
    </div>
  );
}

const HEADING = {
  2: "h3",
  3: "h4",
  4: "h5",
} as const;

const HEADING_CLASS = {
  2: "text-lg font-display font-bold",
  3: "text-base font-semibold",
  4: "text-sm font-semibold",
} as const;

function Contents({ guide }: { guide: GuideText }) {
  return (
    <ol className="space-y-0.5 text-sm">
      {guide.sections.map((s) => (
        <li
          key={s.id}
          className={cn(
            // One thread down the list, through the marks of the eight parts.
            "relative before:absolute before:-bottom-0.5 before:left-[9px] before:top-0 before:border-l-2 before:border-border first:before:top-1/2 last:before:bottom-1/2",
            s.level === 3 && "pl-7",
            s.level === 4 && "pl-10"
          )}
        >
          <a
            href={`#sg-${s.id}`}
            className={cn(
              "relative rounded-sm py-1 text-sub hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:py-3",
              s.level === 2 ? "flex items-center gap-2 font-medium" : "block"
            )}
          >
            {s.level === 2 && <PartMark id={s.id} />}
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function GuideReader({ guide = GUIDE_2020 }: { guide?: GuideText }) {
  return (
    // By its own width: on a tablet with the site's menu open the text had 190 px left.
    <div className="min-w-0 @container">
      <div className="min-w-0 @[40rem]:grid @[40rem]:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] @[40rem]:gap-6">
        <nav aria-label="Contents" className="min-w-0">
          <details className="group mb-4 rounded-lg border border-border bg-card @[40rem]:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-text [&::-webkit-details-marker]:hidden">
              Contents
              <ChevronDown
                className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="px-3 pb-3">
              <Contents guide={guide} />
            </div>
          </details>
          <div className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto pr-1 @[40rem]:block">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sub">Contents</p>
            <Contents guide={guide} />
          </div>
        </nav>

        <article aria-labelledby="sg-title" className="min-w-0 space-y-6">
          <header className="space-y-3">
            <h2 id="sg-title" className="font-display text-xl font-bold text-text">
              {guide.title}
            </h2>
            <ScrumGuideCredit label="The Guide's credit" />
          </header>

          {guide.sections.map((s) => {
            const H = HEADING[s.level];
            const note = guideNote(s.id);
            return (
              <section
                key={s.id}
                id={`sg-${s.id}`}
                data-sg-section={s.id}
                data-sg-title={s.title}
                aria-labelledby={`sg-${s.id}-heading`}
                className={cn(
                  "min-w-0 scroll-mt-10 @[56rem]:grid @[56rem]:grid-cols-[minmax(0,1fr)_minmax(0,15rem)] @[56rem]:gap-x-6",
                  "group-data-[notes=off]/sg:block"
                )}
              >
                <div className="min-w-0 space-y-2">
                  <H
                    id={`sg-${s.id}-heading`}
                    tabIndex={-1}
                    className={cn(
                      "rounded-sm text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      HEADING_CLASS[s.level]
                    )}
                  >
                    {s.title}
                  </H>
                  <div className="-ml-2 flex flex-wrap items-center gap-1">
                    <CopyLink id={s.id} title={s.title} />
                    <CopyPart id={s.id} title={s.title} />
                    {s.level === 2 && <MarkRead id={s.id} title={s.title} />}
                  </div>
                  <div data-sg-text="" className="space-y-3 text-sm leading-relaxed text-text">
                    {s.blocks.map((block, i) => (
                      <Block key={i} block={block} />
                    ))}
                  </div>
                </div>
                {note && <Note note={note} title={s.title} />}
              </section>
            );
          })}

          <footer>
            <ScrumGuideCredit label="The Guide's credit, at its end" />
          </footer>
        </article>
      </div>
    </div>
  );
}
