/** Product Canvas's small drawn parts, all decorative: the words beside them say it. */

import type { CSSProperties } from "react";
import { Tally } from "@/components/ink/tally";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** An ink-note in a thin coat of the tool's own colour. */
export const PALE_NOTE = {
  "--note": "color-mix(in srgb, var(--tool-pigment, var(--pigment-accent)) 62%, var(--card))",
} as CSSProperties;

/** A toggle button with a picture over its word. */
export const pictureButton = (chosen: boolean) =>
  cn(
    "h-auto flex-col gap-1 whitespace-normal px-2.5 py-2 md-fine:h-auto",
    chosen && "border-accent bg-accent/10 hover:bg-accent/10"
  );

/**
 * Words the page holds elsewhere, set by the stylesheet: they are seen here, and
 * found and read out there.
 */
export function Echo({
  text,
  className,
  "aria-hidden": hidden,
}: {
  text: string;
  className?: string;
  "aria-hidden"?: boolean;
}) {
  return (
    <p
      data-text={text}
      aria-hidden={hidden}
      className={cn("before:content-[attr(data-text)]", className)}
    />
  );
}

/** A head for each. */
export function Heads({
  count,
  limit,
  className,
}: {
  count: number;
  limit: number;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn("inline-flex items-center gap-1", className)}>
      <Tally shape="head" count={count} limit={limit} itemClassName="h-[1.125rem] w-[1.125rem]" />
    </span>
  );
}

const CLOUD =
  "M5.8 18.6Q1.6 17.8 2.2 13.8Q3 10.4 6.6 10.6Q7.4 5 12.6 5Q17 5.4 17.8 9.6Q22.2 9.8 22.2 14.2Q21.8 18.4 17.8 18.6Z";
const NOTE = draftBox(4, 7, 15.6, 14, { seed: 5, r: 1.2 });
const PIN = disc(12, 6.4, 3);
const EVIDENCE = {
  assumption: { paint: CLOUD, line: nib(CLOUD, 1.9, 3) },
  fact: {
    paint: NOTE,
    line: nib(`${NOTE}M7.6 14.2L16 14M7.6 17.4L13 17.2`, 1.9, 4),
    pin: PIN,
    pinLine: nib(ring(12, 6.4, 3, 3, -2, 0.3), 1.8, 5),
  },
};

/** A guess is a cloud; a fact is pinned down. */
export function EvidenceMark({
  evidence,
  chosen,
}: {
  evidence: "fact" | "assumption";
  chosen: boolean;
}) {
  const art = EVIDENCE[evidence];
  return (
    <svg
      viewBox="0 0 24 24"
      className="pointer-events-none h-4 w-4 shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={art.paint} />
      {chosen && (
        <path
          className={cn("ink-paint", evidence === "fact" ? "ink-fill-warning" : "ink-fill-info")}
          d={art.paint}
        />
      )}
      <path className="ink-fill-ink" d={art.line} />
      {"pin" in art && (
        <>
          <path className="ink-paint ink-fill-paper" d={art.pin} />
          {chosen && <path className="ink-paint ink-fill-danger" d={art.pin} />}
          <path className="ink-fill-ink" d={art.pinLine} />
        </>
      )}
    </svg>
  );
}

const FLASK =
  "M9.4 3.4L14.8 3.2L14.8 9.4L20.6 19Q21.4 21.6 19 21.8L5.2 22Q2.8 21.8 3.6 19.2L9.4 9.6Z";
const FLASK_LINE = nib(`${FLASK}M7.8 3.4L16.4 3`, 1.9, 4);
const HALF = "M6.4 14.6L17.8 14.4L20.6 19Q21.4 21.6 19 21.8L5.2 22Q2.8 21.8 3.6 19.2Z";
/** What a test came to, written over the flask. */
const RESULT: Record<string, { tone: string; mark: string }> = {
  validated: { tone: "ink-fill-success", mark: nib("M7.4 16.2L10.8 19.8L18.4 9.4", 2.8, 3) },
  invalidated: { tone: "ink-fill-danger", mark: nib("M7.6 11L16.8 20M16.6 10.8L7.8 20.2", 2.6, 4) },
  inconclusive: {
    tone: "ink-fill-warning",
    mark: nib(
      `M9.4 12.6Q10 10.4 12.4 10.6Q15 11 14.4 13.4Q13.8 14.8 12.2 15.8${dot(12.2, 19)}`,
      2.2,
      5
    ),
  },
};

/** A guess's test: empty while it is drafted, bubbling while it runs, then with its answer. */
export function TestFlask({ state }: { state: string }) {
  const result = RESULT[state];
  return (
    <svg
      viewBox="0 0 24 24"
      className="pointer-events-none h-5 w-5 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-flask={state}
    >
      <path className="ink-paint ink-fill-paper" d={FLASK} />
      {state !== "drafted" && (
        <path className={cn("ink-paint", result?.tone ?? "ink-fill-info")} d={HALF} />
      )}
      <path className="ink-fill-ink" d={FLASK_LINE} />
      {result && <path className="ink-fill-ink" d={result.mark} />}
    </svg>
  );
}
