import type { ReactNode } from "react";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import { nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/**
 * Whoever said it, as the page names them there: while the names are hidden
 * that is "Participant 12", and the badge has the number, never an initial.
 */
export function SpeakerBadge({ name, className }: { name?: string; className?: string }) {
  const who = name?.trim() || "?";
  const number = /^Participant (\d+)$/.exec(who)?.[1];
  return <PersonBadge name={who} initials={number} className={className} />;
}

/** Beyond this many people the heads give way to a meter. */
const HEADS = 12;

/** How many of the people raised a theme, one head each. Decorative: the count is written beside it. */
export function RaisedBy({ count, people }: { count: number; people: number }) {
  return people > HEADS ? (
    <Meter value={count} max={people} small className="w-36" />
  ) : (
    <Tally shape="head" count={count} of={people} itemClassName="h-[1.125rem] w-[1.125rem]" />
  );
}

const BALLOON =
  "M3.4 2.4L16.4 2.2Q18 2.4 18 4L17.8 11.8Q17.8 13.4 16.2 13.4L9 13.6L4.8 17.8L5 13.6L3.6 13.6Q2 13.4 2 11.8L2 4Q2 2.6 3.4 2.4Z";
const BALLOON_LINE = nib(BALLOON, 1.8, 4);
const MORE = disc(3.4, 9, 1.6) + disc(10, 8.8, 1.6) + disc(16.6, 9, 1.6);
const MARKS = 8;

/** One small balloon a quote, up to eight and then three dots. The count is written beside it. */
export function QuoteMarks({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn("pointer-events-none flex gap-0.5", className)}
      aria-hidden="true"
      data-quote-marks={Math.min(count, MARKS)}
    >
      {Array.from({ length: Math.min(count, MARKS) }, (_, i) => (
        <svg key={i} viewBox="0 0 20 20" className="h-4 w-4 shrink-0" focusable="false">
          <path
            className="ink-paint"
            d={BALLOON}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.6 }}
          />
          <path className="ink-fill-ink" d={BALLOON_LINE} />
        </svg>
      ))}
      {count > MARKS && (
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" focusable="false">
          <path className="ink-fill-ink" d={MORE} />
        </svg>
      )}
    </span>
  );
}

const STRING = nib("M4 1Q10.6 4.6 5.6 8.4Q2.4 11.4 7 14.6", 1.5, 3);

/** A quote's tag as a luggage tag on its string. It grows with a long tag's lines. */
export function LuggageTag({ children }: { children: ReactNode }) {
  return (
    <li className="relative inline-flex min-w-0 items-start gap-1.5 rounded-l-xl rounded-r-[5px] border-[1.5px] border-text bg-[color-mix(in_srgb,var(--tool-pigment,var(--pigment-accent))_30%,var(--card))] py-0.5 pl-1.5 pr-2.5 text-xs text-text">
      <svg
        viewBox="0 0 12 16"
        className="absolute -top-[0.45rem] left-1 h-4 w-3"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-fill-ink" d={STRING} />
      </svg>
      <span
        className="mt-1 h-2 w-2 shrink-0 rounded-full border-[1.5px] border-text bg-card"
        aria-hidden="true"
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </li>
  );
}
