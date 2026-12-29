"use client";

import { TickBox } from "@/components/ink/tick-box";
import { nib } from "@/lib/ink/draft";
import type { GoalCheck } from "@/lib/product-goal/model";

/** Under the box of a question that isn't met yet. */
const DAB =
  "M1.4 13.8Q-0.4 5.6 7.8 3.4Q17.6 0.8 21.8 7.2Q25.4 15.4 18.6 20.8Q9.8 25.4 4 20.4Q2 17.6 1.4 13.8Z";
/** The team's to say. */
const ASKED = nib(
  "M7.8 9.4Q8.2 6.8 11 6.9Q14 7.2 13.6 10Q13 11.8 11 12.9L10.9 14.2M10.8 17L10.9 17.1",
  2.2,
  5
);

/** One question's box: ticked, still empty, or with a question mark in it. The row says which. */
function CheckMark({ met }: { met: boolean | null }) {
  return (
    <span className="relative h-5 w-5 shrink-0" aria-hidden="true">
      {met === false && (
        <svg viewBox="0 0 24 24" className="absolute -inset-0.5 h-6 w-6" focusable="false">
          <path className="ink-paint ink-fill-warning" d={DAB} />
        </svg>
      )}
      <TickBox state={met ? "done" : "open"} className="relative block h-5 w-5" />
      {met === null && (
        <svg viewBox="0 0 24 24" className="absolute inset-0 h-5 w-5" focusable="false">
          <path className="ink-fill-ink" d={ASKED} />
        </svg>
      )}
    </span>
  );
}

/** The four questions with how the text reads on each, and what to try when one isn't met. */
export function CheckList({ checks, title }: { checks: readonly GoalCheck[]; title: string }) {
  return (
    <section aria-label={title} className="space-y-1.5">
      <h3 className="text-xs font-medium text-sub">{title}</h3>
      <ul className="space-y-1.5">
        {checks.map((c) => (
          <li key={c.id} data-check={c.id} className="flex items-start gap-2 text-sm">
            <CheckMark met={c.met} />
            <span className="min-w-0">
              <span className="text-text">{c.label}</span>{" "}
              <span className="sr-only">
                {c.met === true ? "Looks met." : c.met === false ? "Not yet." : "Your call."}
              </span>
              {c.met !== true && <span className="block text-xs text-sub">{c.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
