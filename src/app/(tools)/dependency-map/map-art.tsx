/**
 * What the map's links are drawn with (DNA-SPEC §9, "Inside a tool"): one mark
 * for each state a dependency can be in, the same on the graph, in its key, on
 * the longest chain and on the status chip; and the chain's own metal links.
 * Decorative: the state is always written beside it.
 */

import type { CSSProperties } from "react";
import { nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { PIGMENT_VAR } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** The state a link is drawn in: late counts before at risk. */
export type LinkState = "open" | "at-risk" | "overdue" | "resolved";

const PENNANT = "M-4.6 -8.2Q0 -10 7.6 -6.4Q3.6 -4 3.4 -3.6Q0.4 -2 -4.4 -1.2Z";
const HAZARD = "M-0.6 -7.8Q0.4 -8.6 1.2 -7.2L8.4 5.4Q8.6 7 7 7L-7.4 7.2Q-8.8 7 -8 5.4Z";

/** Each mark about its own middle, 18 units across; a flag stands on it. */
const MARK: Record<
  LinkState,
  { shape: string; paint: string; strength: number; lines: readonly [string, number][] }
> = {
  open: {
    shape: disc(0, 0, 6.6),
    paint: "ink-fill-accent",
    strength: 0.4,
    lines: [[ring(0, 0, 6.6, 6.6, -2.2, 0.3), 1.8]],
  },
  "at-risk": {
    shape: HAZARD,
    paint: "ink-fill-warning",
    strength: 0.75,
    lines: [
      [HAZARD, 1.7],
      [`M0.2 -3.6L0.2 1.6${dot(0.2, 4.4)}`, 2],
    ],
  },
  overdue: {
    shape: PENNANT,
    paint: "ink-fill-danger",
    strength: 0.9,
    lines: [
      [PENNANT, 1.6],
      ["M-4.8 8.4L-4.6 -9.4", 2.1],
    ],
  },
  resolved: {
    shape: disc(0, 0, 7.4),
    paint: "ink-fill-success",
    strength: 0.5,
    lines: [
      [ring(0, 0, 7.4, 7.4, -2.2, 0.3), 1.6],
      ["M-3.6 0.6Q-2 1.6 -0.8 3.4Q0.8 -1 4 -3.4", 2.1],
    ],
  },
};

const PEN = Object.fromEntries(
  Object.entries(MARK).map(([k, m]) => [k, m.lines.map(([d, w], i) => nib(d, w, i + 3)).join("")])
) as Record<LinkState, string>;

/** The mark's paths, for a drawing of its own size: about (0, 0). */
export function StateMark({ state }: { state: LinkState }) {
  const { shape, paint, strength } = MARK[state];
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={shape} />
      <path className={cn("ink-paint", paint)} d={shape} style={{ opacity: strength }} />
      <path className="ink-fill-ink" d={PEN[state]} />
    </>
  );
}

/** The mark on its own, beside the word that names the state. */
export function LinkMark({ state, className }: { state: LinkState; className?: string }) {
  return (
    <svg
      viewBox="-10 -10 20 20"
      className={cn("pointer-events-none h-4 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-link-mark={state}
    >
      <StateMark state={state} />
    </svg>
  );
}

/* ── The longest chain ────────────────────────────────────────────────── */

/** The metal: warm where the link is in trouble. */
const METAL: Record<LinkState, string> = {
  open: PIGMENT_VAR.info,
  "at-risk": PIGMENT_VAR.warning,
  overdue: PIGMENT_VAR.danger,
  resolved: PIGMENT_VAR.success,
};

// A break right through both sides of a link, and a crack that goes through but holds.
const BREAK_LEFT = "M8 0L11.6 3.2L6.8 5.6L10.4 9.6M10 23.4L6.4 26.6L11 29.4L7.6 33";
const BREAK_RIGHT = "M29.4 0L25.6 3.6L30.6 6L27 9.6M26.6 23.4L30.4 26.4L25.8 29L29.2 33";
const GAP =
  "M8 -1L11.6 3.2L6.8 5.6L10.4 9.6L10 23.4L6.4 26.6L11 29.4L7.6 34L29.2 34L25.8 29L30.4 26.4L26.6 23.4L27 9.6L30.6 6L25.6 3.6L29.4 -1Z";
const CRACK = "M15.4 1.4L20 4.2L17 6.2L21.6 9.6M20.6 23.6L16.6 26.4L20.4 28.4L17 31.6";
const SNAP = nib(`${BREAK_LEFT}${BREAK_RIGHT}`, 1.9, 4);
const HAIRLINE = nib(CRACK, 1.8, 6);

/**
 * One link of the longest chain, drawn as a link of a real one: across the top
 * of its tile, down its side where the list is one column (a container under 34
 * rem). A late one is snapped with a flag in the break, one at risk is cracked. `first` and `last` leave out the short
 * links that join it to its neighbours.
 */
export function ChainLink({
  state,
  first,
  last,
}: {
  state: LinkState;
  first: boolean;
  last: boolean;
}) {
  const joint =
    "ink-note absolute left-[9px] z-[1] h-[26px] w-[10px] rounded-full shadow-none @[45rem]/chain:top-[9px] @[45rem]/chain:h-[10px] @[45rem]/chain:w-[26px]";
  const plain = { "--note": METAL.open } as CSSProperties;
  return (
    <span
      className="pointer-events-none absolute inset-y-0 left-0 w-7 @[45rem]/chain:inset-x-0 @[45rem]/chain:bottom-auto @[45rem]/chain:h-7 @[45rem]/chain:w-auto"
      aria-hidden="true"
      data-chain-link={state}
    >
      <span
        className="ink-note absolute inset-x-0 inset-y-[3px] rounded-full @[45rem]/chain:inset-x-[3px] @[45rem]/chain:inset-y-0"
        style={{ "--note": METAL[state] } as CSSProperties}
      >
        <span className="absolute inset-[6px] rounded-full border-[1.5px] border-text bg-card" />
      </span>
      {!first && (
        <span className={cn(joint, "-top-[13px] @[45rem]/chain:-left-[13px]")} style={plain} />
      )}
      {!last && (
        <span
          className={cn(
            joint,
            "-bottom-[13px] @[45rem]/chain:-right-[13px] @[45rem]/chain:bottom-auto @[45rem]/chain:left-auto"
          )}
          style={plain}
        />
      )}
      {(state === "overdue" || state === "at-risk") && (
        <svg
          viewBox="0 -2 37 37"
          className="absolute left-1/2 top-1/2 h-[37px] w-[37px] -translate-x-1/2 -translate-y-1/2 rotate-90 overflow-visible @[45rem]/chain:rotate-0"
          focusable="false"
        >
          {state === "overdue" && <path fill="var(--card)" d={GAP} />}
          <path className="ink-fill-ink" d={state === "overdue" ? SNAP : HAIRLINE} />
        </svg>
      )}
      {state !== "open" && (
        <LinkMark
          state={state}
          className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2"
        />
      )}
    </span>
  );
}
