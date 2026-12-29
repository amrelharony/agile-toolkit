import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { draftHatch, draftLine, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { SECTION_ART } from "@/lib/ink/drawings/options/ai-safety-checklist";
import { unpainted } from "@/lib/ink/unpainted";
import type { ChecklistState } from "@/lib/ai-safety/checklist";
import { cn } from "@/lib/utils";

/**
 * The review as a shield of six fields, one a section: each is painted from the
 * bottom to the share of its items that are ticked, with a notch at the edge for
 * every item, and hatched when the section doesn't apply.
 */

const W = 260;
const H = 270;
const OUTLINE = "M130 8Q186 24 246 20L246 120Q244 214 130 262Q16 214 14 120L14 20Q74 24 130 8Z";
const RIM = nib(OUTLINE, 3.4, 3);
const BARS = [
  nib(draftLine(130, 11, 130, 260, { seed: 4 }), 2.6, 4),
  nib(draftLine(14, 88, 246, 88, { seed: 5 }), 2.6, 5),
  nib(draftLine(23, 166, 237, 166, { seed: 6 }), 2.6, 6),
];
const ROWS = [
  { top: 14, bottom: 88, y: 51, x: 58 },
  { top: 88, bottom: 166, y: 127, x: 58 },
  { top: 166, bottom: 262, y: 199, x: 40 },
];

const TICK_SEAL = disc(0, 0, 9);
const TICK_RIM = nib(ring(0, 0, 9, 9, -2.2, 0.3), 2, 4);
const TICK = nib("M-4.4 0.4Q-2.6 1.6 -1.2 3.8Q1 -1.4 4.8 -4", 2.6, 5);

/** How far the shield reaches from its middle line at a height. */
function reach(y: number): number {
  if (y <= 120) return 116;
  // The lower curve, Q(244, 214) from (246, 120) to (130, 262), solved for its height.
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if ((1 - t) ** 2 * 120 + 2 * t * (1 - t) * 214 + t * t * 262 < y) lo = t;
    else hi = t;
  }
  return (1 - lo) ** 2 * 246 + 2 * lo * (1 - lo) * 244 + lo * lo * 130 - 130;
}

export interface ShieldField {
  id: string;
  title: string;
  applies: boolean;
  /** Every item ticked. */
  done: boolean;
  /** Share of its items ticked, 0 to 1. */
  share: number;
  /** The paint's upper edge, in the drawing's units. */
  level: number;
  /** One height for every place between two items. */
  notches: number[];
  row: number;
  side: -1 | 1;
}

/** The sections in reading order: left, right, then the next row. */
export function shieldFields(sections: ChecklistState["sections"]): ShieldField[] {
  return sections.slice(0, 6).map((s, i) => {
    const row = Math.floor(i / 2);
    const { top, bottom } = ROWS[row];
    const n = s.items.length;
    const share = s.applies && n > 0 ? s.items.filter((it) => it.checked).length / n : 0;
    const at = (part: number) => Math.round((bottom - (bottom - top) * part) * 10) / 10;
    return {
      id: s.id,
      title: s.title,
      applies: s.applies,
      done: share === 1,
      share,
      level: at(share),
      notches: Array.from({ length: Math.max(0, n - 1) }, (_, k) => at((k + 1) / n)),
      row,
      side: i % 2 === 0 ? -1 : 1,
    };
  });
}

/** Level lines from the bottom of a field up to its paint's edge. */
function ruled(left: number, top: number, bottom: number): string {
  let d = "";
  for (let y = bottom - 7; y > top + 2; y -= 7) d += `M${left} ${r1(y)}h130`;
  return d;
}

const PLAIN_ART = Object.fromEntries(
  Object.entries(SECTION_ART).map(([id, art]) => [id, unpainted(art)])
);

export function SectionShield({ sections }: { sections: ChecklistState["sections"] }) {
  const fields = useMemo(() => shieldFields(sections), [sections]);
  return (
    <div className="@container" aria-hidden="true">
      <div className="relative mx-auto mb-4 mt-1 w-60" data-shield="">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full overflow-visible"
          focusable="false"
        >
          <defs>
            <clipPath id="safety-shield">
              <path d={OUTLINE} />
            </clipPath>
          </defs>
          <path className="ink-shade" d={OUTLINE} transform="translate(4 4)" />
          <path className="ink-paint ink-fill-paper" d={OUTLINE} />
          <g clipPath="url(#safety-shield)">
            {fields.map((f) => {
              const left = f.side < 0 ? 0 : 130;
              const { top, bottom } = ROWS[f.row];
              // The top row's fields run on to the shield's curved edge.
              const roof = f.row === 0 ? 0 : top;
              const paintTop = f.done ? roof : f.level;
              return (
                <g key={f.id} data-field={f.id} data-share={f.share.toFixed(2)}>
                  {f.share > 0 && (
                    <>
                      <rect
                        className="ink-paint ink-fill-success"
                        x={left}
                        y={paintTop}
                        width={130}
                        height={bottom - paintTop}
                      />
                      {/* High contrast has no paint, so there the painted part is ruled. */}
                      <path
                        className="ink-rule ink-tone-ink hidden [.hc_&]:inline"
                        d={ruled(left, paintTop, bottom)}
                        strokeWidth={1.2}
                      />
                      {!f.done && (
                        <path
                          className="ink-rule ink-tone-ink"
                          d={draftLine(left, f.level, left + 130, f.level, { seed: f.row + 7 })}
                          strokeWidth={1.8}
                        />
                      )}
                    </>
                  )}
                  {!f.applies && (
                    <path
                      className="ink-rule ink-tone-sub"
                      d={draftHatch(left, roof, 130, bottom - roof, { gap: 10, seed: 2 })}
                      strokeWidth={1.2}
                    />
                  )}
                  {f.applies &&
                    f.notches.map((y) => {
                      const edge = 130 + f.side * reach(y);
                      return (
                        <path
                          key={y}
                          className="ink-rule ink-tone-ink"
                          d={`M${r1(edge)} ${y}h${-f.side * 9}`}
                          strokeWidth={1.6}
                        />
                      );
                    })}
                </g>
              );
            })}
          </g>
          {BARS.map((d) => (
            <path key={d} className="ink-fill-ink" d={d} />
          ))}
          <path className="ink-fill-ink" d={RIM} />
          <g className="hidden @[38rem]:inline">
            {fields.map((f) => {
              const { y } = ROWS[f.row];
              const from = 130 + f.side * (reach(y) + 5);
              const to = f.side < 0 ? -30 : W + 30;
              return (
                <path
                  key={f.id}
                  className="ink-rule ink-tone-sub"
                  d={draftLine(from, y, to, y, { seed: f.row + 11 })}
                  strokeWidth={1.6}
                />
              );
            })}
          </g>
        </svg>
        {fields.map((f) => {
          const { x, y } = ROWS[f.row];
          return (
            <span key={f.id}>
              <span
                className="absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${((130 + f.side * x) / W) * 100}%`, top: `${(y / H) * 100}%` }}
              >
                <InkArt
                  drawing={(f.applies ? SECTION_ART : PLAIN_ART)[f.id]}
                  still
                  rich
                  className="h-full w-full"
                />
                {f.done && (
                  <svg
                    viewBox="-11 -11 22 22"
                    className={cn(
                      "absolute -top-2 h-5 w-5",
                      f.side < 0 ? "-left-2.5" : "-right-2.5"
                    )}
                    data-done={f.id}
                  >
                    <path className="ink-paint ink-fill-paper" d={TICK_SEAL} />
                    <path className="ink-fill-ink" d={TICK_RIM} />
                    <path className="ink-fill-ink" d={TICK} />
                  </svg>
                )}
              </span>
              <span
                className={cn(
                  "absolute hidden w-36 -translate-y-1/2 text-balance text-sm leading-snug @[38rem]:block @3xl:w-52",
                  f.side < 0
                    ? "right-[calc(100%+2.25rem)] text-right"
                    : "left-[calc(100%+2.25rem)]",
                  f.applies ? "text-text" : "text-sub"
                )}
                style={{ top: `${(y / H) * 100}%` }}
              >
                {f.title}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
