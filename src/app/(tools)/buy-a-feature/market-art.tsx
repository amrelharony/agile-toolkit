import { useMemo } from "react";
import { draftLine, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";

/**
 * The market's own things, drawn from the game's numbers: the tag a feature's
 * price hangs on, and the till that holds what is left of the pool. Both repeat
 * figures the page gives in words, so both are decoration.
 */

/* ── A price tag ──────────────────────────────────────────────── */

const TAG_H = 34;
/** Room before the words for the hole, and after them. */
const [TAG_LEAD, TAG_END] = [27, 11];
const HOLE = disc(16.6, 18.6, 3.2);
const HOLE_LINE = nib(ring(16.6, 18.6, 3.2, 3.2, -2, 0.2), 1.6, 3);
const STRING = nib("M16.4 18.4Q9 15.4 7.6 9.6Q6.8 5 2.6 2.4", 1.7, 5);

/** How wide a tag is for its words, set in 14 px of the number font (a wide script's twice that). */
export function tagWidth(text: string): number {
  let w = 0;
  for (const c of text) w += (c.codePointAt(0) ?? 0) > 0x2e7f ? 14 : 8.45;
  return Math.ceil(TAG_LEAD + w + TAG_END);
}

const tagShape = (w: number) =>
  `M7.6 18.9Q11 12.4 17.4 5.2Q${(w * 0.6).toFixed(1)} 3.8 ${w - 4} 4.2Q${w - 1.8} 4.4 ${w - 2} 6.8` +
  `Q${w - 1.4} 18 ${w - 2.4} 28.8Q${w - 2.6} 31.4 ${w - 5.2} 31.2` +
  `Q${(w * 0.5).toFixed(1)} 32.4 17.2 31.6Q11.4 25.6 7.6 18.9Z`;

/** What a feature costs, on a paper tag; a blank one, dashed, where it has no price yet. */
export function PriceTag({ price }: { price: string | null }) {
  const w = price === null ? 60 : tagWidth(price);
  const d = tagShape(w);
  return (
    <span
      className="relative inline-flex max-w-full shrink-0 items-center overflow-hidden"
      style={{ width: w, height: TAG_H }}
      aria-hidden="true"
      data-price-tag={price ?? ""}
    >
      <svg
        viewBox={`0 0 ${w} ${TAG_H}`}
        width={w}
        height={TAG_H}
        className="pointer-events-none absolute inset-0"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={d} />
        {price === null ? (
          <path className="ink-rule ink-tone-sub" d={d} strokeWidth={1.6} strokeDasharray="4 4" />
        ) : (
          <>
            <path className="ink-tint ink-fill-warning" d={d} style={{ opacity: 0.34 }} />
            <path className="ink-fill-ink" d={nib(d, 1.9, 4)} />
          </>
        )}
        <path className="ink-paint ink-fill-paper" d={HOLE} />
        <path className="ink-fill-ink" d={HOLE_LINE} />
        <path className="ink-fill-ink" d={STRING} />
      </svg>
      {price !== null && (
        <span
          className="relative truncate pr-2 pt-0.5 font-data text-sm font-semibold text-text"
          style={{ paddingLeft: TAG_LEAD }}
        >
          {price}
        </span>
      )}
    </span>
  );
}

/* ── The till ─────────────────────────────────────────────────── */

const ROLLS = 10;
const COINS = 5;
const [TILL_W, TILL_H] = [324, 74];
const ROLL = { x: 13, y: 11, w: 26, h: 52, step: 30.2 } as const;

/**
 * How full each of the till's rolls is, 0 to 1: ten of them stand for the whole
 * pool, so one is a tenth of it, and the one at the edge is filled in part.
 */
export function tillRolls(left: number, pool: number): number[] {
  const share = pool > 0 ? Math.max(0, Math.min(1, left / pool)) : 0;
  return Array.from({ length: ROLLS }, (_, i) =>
    Math.max(0, Math.min(1, Number((share * ROLLS - i).toFixed(6))))
  );
}

const trayBox = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}Q${x + w / 2} ${y - 0.8} ${x + w - r} ${y + 0.4}Q${x + w} ${y} ${x + w} ${y + r}` +
  `Q${x + w + 0.7} ${y + h / 2} ${x + w} ${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}` +
  `Q${x + w / 2} ${y + h + 0.8} ${x + r} ${y + h}Q${x} ${y + h} ${x} ${y + h - r}` +
  `Q${x - 0.7} ${y + h / 2} ${x} ${y + r}Q${x} ${y} ${x + r} ${y}Z`;
const TRAY = trayBox(2, 2, TILL_W - 4, TILL_H - 6, 7);
const INSIDE = trayBox(8, 7.4, TILL_W - 16, TILL_H - 16.8, 4);
const TRAY_LINES = nib(TRAY, 2.2, 3) + nib(INSIDE, 1.5, 5);
const JOINTS = [
  draftLine(3.4, 3.4, 9, 8.4, { seed: 2, bow: 0 }),
  draftLine(TILL_W - 3.4, 3.4, TILL_W - 9, 8.4, { seed: 3, bow: 0 }),
  draftLine(3.4, TILL_H - 5.4, 9, TILL_H - 10.4, { seed: 4, bow: 0 }),
  draftLine(TILL_W - 3.4, TILL_H - 5.4, TILL_W - 9, TILL_H - 10.4, { seed: 5, bow: 0 }),
]
  .map((d, i) => nib(d, 1.4, i + 1))
  .join("");

/** One roll of coins lying in its groove, filled from the near end up. */
function Roll({ i, fill }: { i: number; fill: number }) {
  const x = ROLL.x + i * ROLL.step;
  const h = ROLL.h * fill;
  const y = ROLL.y + ROLL.h - h;
  const coin = ROLL.h / COINS;
  const edges = Array.from(
    { length: COINS - 1 },
    (_, k) => ROLL.y + ROLL.h - (k + 1) * coin
  ).filter((at) => at > y + 1.5);
  return (
    <g>
      {fill < 1 && (
        <rect
          x={x}
          y={ROLL.y}
          width={ROLL.w}
          height={ROLL.h}
          rx={4}
          className="ink-rule ink-tone-sub"
          strokeWidth={1.2}
          strokeDasharray="3 3.4"
        />
      )}
      {fill > 0 && (
        <>
          <rect
            className="ink-paint ink-fill-paper"
            x={x}
            y={y}
            width={ROLL.w}
            height={h}
            rx={Math.min(3, h / 2)}
          />
          <rect
            className="ink-paint ink-fill-warning"
            x={x}
            y={y}
            width={ROLL.w}
            height={h}
            rx={Math.min(3, h / 2)}
            data-coins={i}
          />
          <rect
            className="ink-rule ink-tone-ink"
            x={x}
            y={y}
            width={ROLL.w}
            height={h}
            rx={Math.min(3, h / 2)}
            strokeWidth={1.7}
          />
          <path
            className="ink-rule ink-tone-ink"
            d={edges
              .map((at) => `M${x} ${at}Q${x + ROLL.w / 2} ${at + 1.6} ${x + ROLL.w} ${at}`)
              .join("")}
            strokeWidth={1.3}
          />
        </>
      )}
    </g>
  );
}

/** What is left in the pool, as money in a till; the ten rolls are the whole pool. */
export function Till({ left, pool, caption }: { left: number; pool: number; caption: string }) {
  const rolls = useMemo(() => tillRolls(left, pool), [left, pool]);
  return (
    // No box of its own: on a phone what is left shares its line with whatever follows it.
    <div className="contents" aria-hidden="true" data-till="">
      <svg
        viewBox={`0 0 ${TILL_W} ${TILL_H}`}
        className="pointer-events-none h-auto w-[20.25rem] max-w-full"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={TRAY} />
        <path className="ink-paint ink-fill-wood" d={TRAY} />
        <path className="ink-paint ink-fill-paper" d={INSIDE} />
        <path className="ink-fill-ink" d={TRAY_LINES} />
        <path className="ink-fill-ink" d={JOINTS} />
        {rolls.map((fill, i) => (
          <Roll key={i} i={i} fill={fill} />
        ))}
      </svg>
      <span className="font-data text-sm font-semibold text-text">{caption}</span>
    </div>
  );
}
