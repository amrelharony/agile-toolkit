import { InkArt } from "@/components/ink/ink-art";
import { ALARM, OPEN_DOOR, REACH } from "@/lib/ink/drawings/options/jtbd-mapper";
import type { JobStory } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import styles from "./job-strip.module.css";

/** A job sentence's three clauses, as `jobSentence` reads: a lead-in, its words, what ends it. */
const CLAUSES = [
  { key: "situation", art: ALARM, lead: "When ", blank: "(situation)", end: ", " },
  { key: "motivation", art: REACH, lead: "I want to ", blank: "(motivation)", end: ", " },
  { key: "outcome", art: OPEN_DOOR, lead: "so I can ", blank: "(outcome)", end: "." },
] as const;

const ACROSS =
  "M.9 5C.9 10 3.4 10.4 5.2 8.6C8.2 5.6 16.4 6.6 16.4 15C16.4 23.4 8.2 24.4 5.2 21.4C3.4 19.6 .9 20 .9 25";
const DOWN =
  "M5 .9C10 .9 10.4 3.4 8.6 5.2C5.6 8.2 6.6 16.4 15 16.4C23.4 16.4 24.4 8.2 21.4 5.2C19.6 3.4 20 .9 25 .9";

/** The part of a piece that goes into the next: its paper covers the line between them. */
function Knob({ d, close, box, className }: Record<"d" | "close" | "box" | "className", string>) {
  return (
    <svg viewBox={box} className={cn(styles.knob, className)} aria-hidden="true" focusable="false">
      <path d={d + close} />
      <path className="ink-rule ink-tone-ink" d={d} strokeWidth={1.75} />
    </svg>
  );
}

/** A job story as three pieces that fit: when, what they want, what that lets them do. */
export function JobStrip({
  job,
  draft = false,
}: {
  job: Pick<JobStory, "situation" | "motivation" | "outcome">;
  /** Still being typed: a clause without words is one quiet line. */
  draft?: boolean;
}) {
  return (
    <p className={cn("ink-box text-sm text-text", styles.strip)}>
      {CLAUSES.map(({ key, art, lead, blank, end }, i) => (
        <span key={key} className={styles.piece} data-blank={job[key] ? undefined : ""}>
          <InkArt drawing={art} still className="h-10 w-10 shrink-0" />
          {draft && !job[key] ? (
            <span className="text-sub">{lead + blank + end}</span>
          ) : (
            <span className="min-w-0 break-words">
              <span className="block text-xs text-sub">{lead}</span>
              <span className="font-medium">{job[key] || blank}</span>
              <span className="text-sub">{end}</span>
            </span>
          )}
          {i < CLAUSES.length - 1 && (
            <>
              <Knob d={DOWN} close="V-1H5Z" box="0 0 30 18" className={styles.down} />
              <Knob d={ACROSS} close="H-1V5Z" box="0 0 18 30" className={styles.across} />
            </>
          )}
        </span>
      ))}
    </p>
  );
}
