import { TickBox } from "@/components/ink/tick-box";
import { draftBox, nib } from "@/lib/ink/draft";
import type { SmAuditAnswer } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const BOX = draftBox(3, 4.6, 15.4, 15, { seed: 6, r: 1.4 });
const LINE = nib(BOX, 1.9, 4);
/** The lower half of the box, up to a slant. */
const HALF = "M3.4 16.8Q10.4 11.2 18 7.4L18.2 18.4Q17.8 19.4 16.8 19.4L4.6 19.6Q3.4 19.4 3.4 18.2Z";
const HALF_LINE = nib("M3.4 16.8Q10.4 11.2 18 7.4", 1.9, 6);
const ASK = nib("M8 10Q8 7.4 10.8 7.4Q13.8 7.6 13.4 10.2Q13 12 10.8 13L10.8 14.2", 2, 3);
const ASK_DOT = nib("M10.7 16.6L10.9 16.8", 2.4, 5);

/**
 * An answer to an audit line, as the box it leaves on the sheet: ticked, half
 * filled, empty, or with a question in it. Decorative: the answer is written
 * beside it.
 */
export function AnswerBox({
  answer,
  pale = false,
}: {
  answer: SmAuditAnswer;
  /** An answer that could be given: its outline alone, without paint. */
  pale?: boolean;
}) {
  const size = cn("h-4 w-4 sm:h-5 sm:w-5", pale && "opacity-50 [&_.ink-paint]:hidden");
  if (answer === "yes") return <TickBox state="done" className={size} />;
  if (answer === "no") return <TickBox state="open" className={size} />;
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none shrink-0 overflow-visible", size)}
      aria-hidden="true"
      focusable="false"
      data-answer={answer}
    >
      <path className="ink-paint ink-fill-paper" d={BOX} />
      {answer === "partly" ? (
        <>
          <path className="ink-paint ink-fill-warning" d={HALF} />
          <path className="ink-fill-ink" d={LINE} />
          <path className="ink-fill-ink" d={HALF_LINE} />
        </>
      ) : (
        <>
          <path
            className="ink-rule ink-tone-ink"
            d={BOX}
            strokeWidth={1.5}
            strokeDasharray="2.4 2"
          />
          <path className="ink-fill-ink" d={ASK} />
          <path className="ink-fill-ink" d={ASK_DOT} />
        </>
      )}
    </svg>
  );
}
