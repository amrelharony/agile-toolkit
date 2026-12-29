import { useMemo } from "react";
import { lanePaint } from "@/components/boards/board-art";
import type { ProductBox, SectionItem } from "@/lib/stores/workspace-types";
import { draftLine, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * A team's box as the carton it would stand on a shelf as: its name, tagline,
 * picture and big reasons on the front, and a line of small print down its side
 * for every detail on the back. Decorative: the cards beside it hold the words.
 */

/** Teams are often named after a colour, and then their box has it. */
const NAMED_PAINTS: readonly [RegExp, InkTone][] = [
  [/\b(blue|navy)\b/i, "accent2"],
  [/\bgreen\b/i, "success"],
  [/\b(orange|brown|copper)\b/i, "wood"],
  [/\b(yellow|gold|amber)\b/i, "warning"],
  [/\b(red|crimson)\b/i, "danger"],
  [/\b(purple|violet|lilac)\b/i, "accent3"],
  [/\b(pink|rose)\b/i, "plum"],
  [/\b(teal|turquoise)\b/i, "accent"],
  [/\b(olive|lime)\b/i, "moss"],
];
const PAINTS = Array.from({ length: 7 }, (_, i) => lanePaint(i));

/** Each box's paint, in the boxes' order: its team's own colour, else one no such team has. */
export function boxPaints(teams: readonly string[]): InkTone[] {
  const named = teams.map((team) => NAMED_PAINTS.find(([word]) => word.test(team))?.[1]);
  const free = PAINTS.filter((p) => !named.includes(p));
  let next = 0;
  return named.map((p) => p ?? free[next++ % free.length]);
}

const [W, H] = [252, 290];
/** The front's corners, and how far the box goes back. */
const F = { x: 5, y: 32, w: 206, h: 252 } as const;
const [DX, DY] = [35, -26];
const [R, B] = [F.x + F.w, F.y + F.h];

const FRONT = `M${F.x} ${F.y + 0.6}Q${F.x + 100} ${F.y - 1} ${R} ${F.y}Q${R + 1} ${F.y + 120} ${R - 0.4} ${B}Q${F.x + 110} ${B + 1.4} ${F.x + 0.8} ${B - 0.6}Q${F.x - 0.8} ${F.y + 130} ${F.x} ${F.y + 0.6}Z`;
const TOP = `M${F.x} ${F.y + 0.6}Q${F.x + 100} ${F.y - 1} ${R} ${F.y}L${R + DX} ${F.y + DY}Q${F.x + DX + 90} ${F.y + DY - 1} ${F.x + DX} ${F.y + DY + 0.4}Z`;
const SIDE = `M${R} ${F.y}Q${R + 1} ${F.y + 120} ${R - 0.4} ${B}L${R + DX} ${B + DY}Q${R + DX + 0.9} ${F.y + 90} ${R + DX} ${F.y + DY}Z`;
const LINES = nib(FRONT, 2.4, 3) + nib(TOP, 2.2, 5) + nib(SIDE, 2.2, 7);
/** The tape its lid is closed with. */
const SEAM = nib(
  draftLine(F.x + DX / 2, F.y + DY / 2, R + DX / 2, F.y + DY / 2, { seed: 5, bow: 0.6 }),
  1.6,
  4
);

/** The most lines of small print the side has room for. */
export const SMALL_PRINT_MAX = 12;
const PRINT = Array.from({ length: SMALL_PRINT_MAX }, (_, i) => {
  const y = F.y + 22 + i * 17;
  // Along the side's own slant, each a word or two shorter than the last.
  const to = 1 - 0.18 - (i % 3) * 0.12;
  const at = (t: number): [number, number] => [R + DX * t, y + DY * t];
  const [a, b] = [at(0.18), at(to)];
  return nib(draftLine(a[0], a[1], b[0], b[1], { seed: i + 3, bow: 1 }), 1.9, i + 2);
});

const textOf = (items: readonly SectionItem[] | undefined) =>
  (items ?? []).map((x) => x.text.trim()).filter(Boolean);

/** Where nothing is written yet. */
const Blank = ({ className }: { className?: string }) => (
  <span className={cn("block border-b-2 border-dashed border-sub", className)} />
);

export function BoxPicture({ box, tone }: { box: ProductBox; tone: InkTone }) {
  const { name, tagline, picture, front, back } = box.sections;
  const paint = `ink-fill-${tone}`;
  const print = useMemo(
    () => PRINT.slice(0, Math.min(SMALL_PRINT_MAX, textOf(back).length)).join(""),
    [back]
  );
  const [title] = textOf(name);
  const [line] = textOf(tagline);
  const [drawn] = textOf(picture);
  const points = textOf(front);
  return (
    <div className="relative h-[18.125rem] w-[15.75rem]" aria-hidden="true" data-box-picture="">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        focusable="false"
      >
        {[SIDE, TOP, FRONT].map((d) => (
          <path key={d} className="ink-paint ink-fill-paper" d={d} />
        ))}
        <path className={`ink-paint ${paint}`} d={SIDE} />
        <path className={`ink-tint ${paint}`} d={TOP} style={{ opacity: 0.4 }} />
        <path className={`ink-tint ${paint}`} d={FRONT} />
        <path className="ink-fill-ink" d={LINES} />
        <path className="ink-fill-sub" d={SEAM} />
        {print && <path className="ink-fill-ink" d={print} data-print={textOf(back).length} />}
      </svg>
      <div className="absolute bottom-[0.9375rem] left-[0.9375rem] top-[2.625rem] flex w-[11.625rem] flex-col gap-1.5 text-center text-text">
        {title ? (
          <p className="line-clamp-2 break-words text-lg font-semibold leading-snug">{title}</p>
        ) : (
          <Blank className="mx-6 mb-1 mt-5" />
        )}
        {line ? (
          <p className="line-clamp-2 break-words text-xs">{line}</p>
        ) : (
          <Blank className="mx-10 mt-2" />
        )}
        <div
          className={cn(
            "mt-1 flex min-h-0 flex-1 items-center justify-center border-text p-1.5",
            "rounded-[5px_8px_6px_9px]",
            drawn ? "border-[1.5px] bg-card" : "border-[1.5px] border-dashed border-sub"
          )}
        >
          {drawn && <p className="line-clamp-4 break-words text-xs text-sub">{drawn}</p>}
        </div>
        <div className="flex h-[3.75rem] flex-col justify-end gap-0.5">
          {points.length === 0 && (
            <>
              <Blank className="mx-4 mb-3" />
              <Blank className="mx-8 mb-2" />
            </>
          )}
          {/* A word longer than its line is cut: the front has room for three. */}
          {points.slice(0, points.length > 3 ? 2 : 3).map((p, i) => (
            <p key={i} className="truncate text-xs font-semibold leading-[1.125rem]">
              {p}
            </p>
          ))}
          {points.length > 3 && (
            <p className="text-xs font-semibold leading-[1.125rem]">+{points.length - 2}</p>
          )}
        </div>
      </div>
    </div>
  );
}

const MARK_FRONT = "M3 8.4L15.4 8L15.8 21.4L3.4 21.8Z";
const MARK_TOP = "M3 8.4L8 3.4L20.6 3L15.4 8Z";
const MARK_SIDE = "M15.4 8L20.6 3L21 16.6L15.8 21.4Z";
const MARK_LINES = [MARK_FRONT, MARK_TOP, MARK_SIDE].map((d, i) => nib(d, 1.6, i + 3)).join("");

/** A team's box, small, in the paint it has all over the page. */
export function BoxMark({ tone, className }: { tone: InkTone; className?: string }) {
  const paint = `ink-fill-${tone}`;
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-6 w-6 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-box-mark={tone}
    >
      <path className="ink-paint ink-fill-paper" d={MARK_FRONT + MARK_TOP + MARK_SIDE} />
      <path className={`ink-paint ${paint}`} d={MARK_FRONT + MARK_SIDE} />
      <path className="ink-fill-ink" d={MARK_LINES} />
    </svg>
  );
}

/* ── A postcard from the future ───────────────────────────────── */

const STAMP = { x: 66, y: 5, w: 44, h: 54 } as const;
/** The stamp's edge, bitten all round where it was torn from its sheet. */
const PERFORATED = (() => {
  const { x, y, w, h } = STAMP;
  const [nx, ny] = [5, 6];
  const [sx, sy] = [w / nx, h / ny];
  let d = `M${x} ${y}`;
  const bite = (dx: number, dy: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const [ux, uy] = [Math.sign(dx), Math.sign(dy)];
      const s = Math.abs(dx || dy);
      d += `l${r1(ux * s * 0.24)} ${r1(uy * s * 0.24)}`;
      d += `a${r1(s * 0.27)} ${r1(s * 0.27)} 0 0 0 ${r1(ux * s * 0.52)} ${r1(uy * s * 0.52)}`;
      d += `l${r1(ux * s * 0.24)} ${r1(uy * s * 0.24)}`;
    }
  };
  bite(sx, 0, nx);
  bite(0, sy, ny);
  bite(-sx, 0, nx);
  bite(0, -sy, ny);
  return `${d}Z`;
})();
const PLATE = `M${STAMP.x + 6} ${STAMP.y + 6.4}L${STAMP.x + STAMP.w - 6} ${STAMP.y + 6}L${STAMP.x + STAMP.w - 6.4} ${STAMP.y + STAMP.h - 6}L${STAMP.x + 6.4} ${STAMP.y + STAMP.h - 6.4}Z`;
const MARK_AT = [31, 35] as const;
const WAVES = [0, 1, 2]
  .map((i) => {
    const y = 38 + i * 6.4;
    return nib(
      `M${57 - i * 2} ${y}Q${64} ${y - 4} ${71} ${y}Q${78} ${y + 4} ${85} ${y}Q${92} ${y - 4} ${99} ${y}Q${104} ${y + 3} ${113} ${y - 1}`,
      1.6,
      i + 2
    );
  })
  .join("");

/** "1 Dec" and "2027" of a stored day, or null where it is none. */
export function postmarkOf(
  date: string | undefined
): { day: string; month: string; year: string } | null {
  if (!date) return null;
  const d = new Date(`${date.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return {
    day: String(d.getDate()),
    month: d.toLocaleDateString("en-GB", { month: "short" }).slice(0, 3),
    year: String(d.getFullYear()),
  };
}

/** The stamp and postmark of the day the look-back is written on; a dashed place without a day. */
export function FutureStamp({ date }: { date: string | undefined }) {
  const at = postmarkOf(date);
  const [cx, cy] = MARK_AT;
  return (
    <svg
      viewBox="0 0 116 66"
      className="pointer-events-none h-[4.125rem] w-[7.25rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-stamp={at?.year ?? ""}
    >
      {at ? (
        <>
          <path className="ink-paint ink-fill-paper" d={PERFORATED} />
          <path className="ink-rule ink-tone-ink" d={PERFORATED} strokeWidth={1.5} />
          <path className="ink-tint ink-fill-accent2" d={PLATE} style={{ opacity: 0.42 }} />
          <path className="ink-rule ink-tone-ink" d={PLATE} strokeWidth={1.2} />
          <text
            x={STAMP.x + STAMP.w / 2}
            y={STAMP.y + 23}
            textAnchor="middle"
            className="ink-word font-data"
          >
            {at.year}
          </text>
          <circle className="ink-rule ink-tone-ink" cx={cx} cy={cy} r={25} strokeWidth={1.9} />
          <circle className="ink-rule ink-tone-ink" cx={cx} cy={cy} r={21.4} strokeWidth={1.1} />
          <path className="ink-fill-ink" d={WAVES} />
          <text x={cx} y={cy - 1.4} textAnchor="middle" className="ink-word">
            {at.day}
          </text>
          <text x={cx} y={cy + 11.6} textAnchor="middle" className="ink-word">
            {at.month}
          </text>
        </>
      ) : (
        <path
          className="ink-rule ink-tone-sub"
          d={`M${STAMP.x} ${STAMP.y}H${STAMP.x + STAMP.w}V${STAMP.y + STAMP.h}H${STAMP.x}Z`}
          strokeWidth={1.6}
          strokeDasharray="4 4"
        />
      )}
    </svg>
  );
}
