import type { CSSProperties, ReactNode } from "react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import type { StepState } from "@/components/ink/ink-circle";
import { draftBox, draftHead, draftLine, nib } from "@/lib/ink/draft";
import * as ART from "@/lib/ink/drawings/options/premortem";
import { mulberry32 } from "@/lib/ink/rng";
import type { InkDrawing } from "@/lib/ink/types";
import { washPath } from "@/lib/ink/wash";
import { riskLevel, type RiskLevel } from "@/lib/risks/model";
import { cn } from "@/lib/utils";
import type { PremortemPhase } from "../model";

/** The premortem's pictures. All decorative: the words beside each say the same. */

const TOOL_PAINT: CSSProperties = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/* ── The four phases ─────────────────────────────────────────────────── */

const PHASE_ART: Readonly<Record<PremortemPhase, InkDrawing>> = {
  write: ART.WRITE,
  group: ART.GROUP,
  vote: ART.VOTE,
  act: ART.ACT,
};

/** Only the lines: for a phase that hasn't come yet. */
const UNPAINTED =
  "opacity-55 [&_.ink-fill:not(.ink-fill-paper)]:hidden [&_.ink-glaze]:hidden [&_.ink-shade]:hidden";

const HERE = washPath({ cx: 24, cy: 24, rx: 23, ry: 21, seed: 9 }, 0.1);

/**
 * What happens to the slips in a phase: painted once it has begun, ticked when it
 * is over, on a dab of the tool's paint while the room is in it.
 */
export function PhasePicture({ phase, state }: { phase: PremortemPhase; state: StepState }) {
  return (
    <span
      className="ink-slot relative flex h-14 w-14 shrink-0 items-center justify-center"
      aria-hidden="true"
      data-phase-picture={state}
    >
      {state === "now" && (
        <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full" focusable="false">
          <path className="ink-tint" d={HERE} style={{ ...TOOL_PAINT, opacity: 0.4 }} />
        </svg>
      )}
      <InkArt
        drawing={PHASE_ART[phase]}
        still
        rich
        className={cn("relative h-11 w-11", state === "next" && UNPAINTED)}
      />
      {state === "done" && <ChosenTick className="absolute right-0 top-0" />}
    </span>
  );
}

/* ── The imagined failure ────────────────────────────────────────────── */

/** The clipping's outline: cut with scissors on three sides, torn along the foot. */
const TORN = (() => {
  const rand = mulberry32(21);
  const teeth = 46;
  const foot = Array.from({ length: teeth + 1 }, (_, i) => {
    const x = 100 - (i / teeth) * 100;
    const up = 1 + (i % 2 ? 2.4 : 0) + rand() * 5;
    return `${x.toFixed(2)}% calc(100% - ${up.toFixed(1)}px)`;
  });
  return `polygon(0.2% 2px, 60% 0, 99.8% 1.5px, ${foot.join(", ")})`;
})();
const CUT: CSSProperties = { clipPath: TORN };
const NEWSPRINT = { ...CUT, "--note": "var(--pigment-wood)" } as CSSProperties;

/**
 * The failure as tomorrow's news: a clipping taped to the card, with its
 * photograph once there is a story to go with it.
 */
export function Clipping({ told, children }: { told: boolean; children: ReactNode }) {
  return (
    <div className="relative" data-clipping={told ? "told" : "blank"}>
      {/* Two sheets of one shape, the upper a line's width smaller: its outline follows the tear. */}
      <span className="absolute inset-0 bg-text" style={CUT} aria-hidden="true" />
      <span
        className="ink-note absolute inset-[1.5px] rounded-none border-0 shadow-none"
        style={NEWSPRINT}
        aria-hidden="true"
      />
      <div className="taped flow-root px-4 pb-5 pt-4 sm:px-5">
        <span
          className={cn(
            "ink-slot float-right mb-1 ml-4 flex h-20 w-20 items-center justify-center sm:float-left sm:ml-0 sm:mr-5 sm:h-24 sm:w-24",
            told ? "ink-box" : "border border-dashed border-sub"
          )}
          aria-hidden="true"
        >
          {told && (
            <InkArt
              drawing={ART.SINKING}
              still
              rich
              className="h-[4.25rem] w-[4.25rem] sm:h-20 sm:w-20"
            />
          )}
        </span>
        {children}
      </div>
    </div>
  );
}

/* ── The slips ───────────────────────────────────────────────────────── */

const SLIP = { "--note": "var(--tool-pigment, var(--pigment-plum))" } as CSSProperties;
/** Edges drawn under a pile; its "Also" names them all. */
export const PILE_EDGES = 4;
const EDGE = 4;
const edgesOf = (duplicates = 0) => Math.min(PILE_EDGES, Math.max(0, duplicates));

/** The room a pile's edges take to the right of the row and below it. */
export function pileRoom(duplicates?: number): CSSProperties | undefined {
  const room = edgesOf(duplicates) * EDGE;
  return room ? { marginRight: room, marginBottom: room } : undefined;
}

/**
 * The paper under a cause's words, and an edge behind it for each duplicate
 * grouped into it. Goes first in an `isolate relative` row with `pileRoom`.
 */
export function SlipPaper({ duplicates }: { duplicates?: number }) {
  const edges = edgesOf(duplicates);
  return (
    <span className="absolute inset-0 -z-10" aria-hidden="true" data-pile={edges + 1}>
      {Array.from({ length: edges + 1 }, (_, i) => {
        const off = (edges - i) * EDGE;
        return (
          <span
            key={i}
            className="ink-note absolute inset-0"
            style={off ? { ...SLIP, transform: `translate(${off}px, ${off}px)` } : SLIP}
          />
        );
      })}
    </span>
  );
}

/* ── Likelihood by impact ────────────────────────────────────────────── */

const CELL = 12;
const LEFT = 16;
const TOP = 2;
const SIDE = 5 * CELL;
const STEPS = [1, 2, 3, 4, 5] as const;

const within = (v: number) => Math.min(5, Math.max(1, v));
/** Where a rating's middle lies: impact across, likelihood up, as in the Risk Register. */
export const acrossOf = (impact: number) => LEFT + (within(impact) - 0.5) * CELL;
export const downOf = (likelihood: number) => TOP + (5.5 - within(likelihood)) * CELL;

const cellsAt = (level: RiskLevel) =>
  STEPS.flatMap((l) =>
    STEPS.filter((i) => riskLevel(l * i) === level).map(
      (i) => `M${LEFT + (i - 1) * CELL} ${TOP + (5 - l) * CELL}h${CELL}v${CELL}h-${CELL}Z`
    )
  ).join("");
const isHigh = (score: number) => ["high", "critical"].includes(riskLevel(score));

/** The steps between the cells a register calls high and the rest. */
const STAIR = (() => {
  const from = (l: number) => LEFT + ((STEPS.find((i) => isHigh(l * i)) ?? 6) - 1) * CELL;
  return [5, 4, 3, 2, 1]
    .map(
      (l, k) =>
        `${k ? "H" : "M"}${from(l)}${k ? "" : ` ${TOP}`}${l > 1 ? `V${TOP + (6 - l) * CELL}` : ""}`
    )
    .join("");
})();

const GRID = [1, 2, 3, 4]
  .map((n) => `M${LEFT + n * CELL} ${TOP}v${SIDE}M${LEFT} ${TOP + n * CELL}h${SIDE}`)
  .join("");
const FRAME = nib(draftBox(LEFT, TOP, SIDE, SIDE, { seed: 7, r: 1 }), 1.7, 3);
const AXES = nib(
  `${draftLine(8, TOP + SIDE, 8, 18, { seed: 2 })}${draftHead(8, 17, -Math.PI / 2, 5, 3)}${draftLine(LEFT, 71, 62, 71, { seed: 5 })}${draftHead(63, 71, 0, 5, 6)}`,
  1.4,
  5
);
const PAINT: readonly { level: RiskLevel; tone: string; opacity: number }[] = [
  { level: "critical", tone: "ink-fill-danger", opacity: 0.6 },
  { level: "high", tone: "ink-fill-warning", opacity: 0.6 },
];
const PAINTED = PAINT.map((p) => ({ ...p, d: cellsAt(p.level) }));

/**
 * One cause's place among likelihood and impact, its two numbers' cell marked. With
 * one of them rated it lies somewhere along that row or column; with none, nowhere.
 */
export function PlaceOnGrid({ likelihood, impact }: { likelihood?: number; impact?: number }) {
  const l = likelihood === undefined ? null : downOf(likelihood);
  const i = impact === undefined ? null : acrossOf(impact);
  return (
    <svg
      viewBox="0 0 78 78"
      className="pointer-events-none h-[4.875rem] w-[4.875rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-place={`${likelihood ?? "?"},${impact ?? "?"}`}
    >
      <path className="ink-paint ink-fill-paper" d={`M${LEFT} ${TOP}h${SIDE}v${SIDE}h-${SIDE}Z`} />
      {PAINTED.map((p) => (
        <path
          key={p.level}
          className={`ink-paint ${p.tone}`}
          d={p.d}
          style={{ opacity: p.opacity }}
        />
      ))}
      <path className="ink-rule ink-tone-sub" d={GRID} strokeWidth={0.8} opacity={0.55} />
      <path className="ink-rule ink-tone-ink" d={STAIR} strokeWidth={1.5} />
      <path className="ink-fill-ink" d={FRAME} />
      <path className="ink-fill-sub" d={AXES} />
      <text className="ink-word-sub" x={8} y={12} fontSize={12} textAnchor="middle">
        L
      </text>
      <text className="ink-word-sub" x={72} y={75.4} fontSize={12} textAnchor="middle">
        I
      </text>
      {l !== null && i !== null ? (
        <>
          <circle className="ink-paint ink-fill-paper" cx={i} cy={l} r={5.4} />
          <circle className="ink-fill-ink" cx={i} cy={l} r={3.9} />
        </>
      ) : (
        (l !== null || i !== null) && (
          <path
            className="ink-rule ink-tone-ink"
            d={l !== null ? `M${LEFT + 3} ${l}h${SIDE - 6}` : `M${i} ${TOP + 3}v${SIDE - 6}`}
            strokeWidth={2.6}
            strokeDasharray="3 4.2"
          />
        )
      )}
    </svg>
  );
}
