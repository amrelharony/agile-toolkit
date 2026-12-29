import { useMemo } from "react";
import { draftBox, draftHead, draftLine, nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { closedAfter } from "@/lib/retro/actions";
import type { RecurringTheme } from "@/lib/retro/recurring-themes";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** Retros on a theme's line, up to the newest. */
export const LINE_RETROS = 12;

export interface ThemeLineData {
  /** Its cards in each retro, oldest retro first. */
  piles: number[];
  /** There were retros before the first one here. */
  older: boolean;
  /** Where its last action was done, counted in retros from the left: 1.5 lies between the second and the third. */
  done: number | null;
  /** Which of the retros it came back in. */
  back: number | null;
}

/** A theme across the past retros (`retros`, oldest first), as its line draws it. */
export function themeLine(
  { cardIds, cameBack }: Pick<RecurringTheme, "cardIds" | "cameBack">,
  retros: readonly RetroBoard[],
  boardOf: (cardId: string) => string | undefined
): ThemeLineData {
  const shown = retros.slice(-LINE_RETROS);
  const at = new Map(shown.map((b, i) => [b.id, i]));
  const placeOf = (cardId: string) => at.get(boardOf(cardId) ?? "") ?? -1;
  const piles = shown.map(() => 0);
  for (const id of cardIds) {
    const i = placeOf(id);
    if (i >= 0) piles[i] += 1;
  }
  const line = { piles, older: retros.length > shown.length };
  const back = cameBack ? at.get(cameBack.boardId) : undefined;
  if (!cameBack || back === undefined) return { ...line, done: null, back: null };
  // By its day, but never before the retro that agreed it: ticked while that one was
  // still open, it was done there all the same.
  const closed = shown.filter((b) => !closedAfter(b, cameBack.doneAt)).length - 1;
  const after = Math.min(back - 1, Math.max(closed, placeOf(cameBack.actionId)));
  return { ...line, done: after + 0.5, back };
}

/** Cards a pile shows; a higher one has its number on the front card. */
const PILE = 4;
const STEP = 6;
const LINE_Y = 42;
/** The width it has inside a card on a phone, shared out; few retros keep to PLACE each. */
const [WIDEST, PLACE] = [288, 64];

const widthOf = (retros: number) => Math.min(WIDEST, PLACE * retros);

/**
 * A theme as a line of retros, oldest left, with its cards standing on the ones it
 * came up in. Where its last action was done there is a tick under the line, and an
 * arrow from it to the retro the theme came back in. Decorative: the words beside it
 * name the retros, the cards and the action.
 */
export function ThemeLine({
  line,
  first,
  middle,
  last,
  className,
}: {
  line: ThemeLineData;
  /** What the retros at its two ends are called. */
  first: string;
  middle?: string;
  last: string;
  className?: string;
}) {
  const { piles, done, back } = line;
  const pen = useMemo(() => draw(line), [line]);
  const width = widthOf(piles.length);
  return (
    <div
      className={cn("pointer-events-none max-w-full shrink-0 text-xs text-sub", className)}
      style={{ width }}
      aria-hidden="true"
      data-theme-line={piles.join(" ")}
      data-done={done ?? undefined}
      data-back={back ?? undefined}
    >
      <svg
        viewBox={`0 ${pen.top} ${width} ${LINE_Y + (pen.fix ? 20 : 7) - pen.top}`}
        className="block w-full overflow-visible"
        focusable="false"
      >
        <path className="ink-fill-sub" d={pen.rule} />
        <path className="ink-paint ink-fill-paper" d={pen.bare} />
        <path className="ink-fill-sub" d={pen.bareLines} />
        <path className="ink-paint ink-fill-paper" d={pen.cards + pen.again} />
        <path className="ink-paint" d={pen.cards} style={TOOL_PAINT} />
        <path className="ink-paint ink-fill-warning" d={pen.again} />
        <path className="ink-fill-ink" d={pen.cardLines} />
        <path className="ink-fill-sub" d={pen.words} />
        {pen.numbers.map(({ n, x }) => (
          <text
            key={x}
            x={x}
            y={LINE_Y - pen.cardH / 2 + 4.4}
            textAnchor="middle"
            className="fill-text font-data text-xs font-bold"
          >
            {n}
          </text>
        ))}
        {pen.fix && (
          <>
            <path className="ink-paint ink-fill-success" d={pen.fix.disc} />
            <path className="ink-fill-ink" d={pen.fix.tick} />
            <path className="fill-warning" d={pen.fix.arrow} />
          </>
        )}
      </svg>
      <span className="flex justify-between gap-0.5">
        <span className="min-w-0 flex-1 truncate text-center" title={first}>
          {first}
        </span>
        {middle !== undefined && (
          <span className="min-w-0 flex-1 truncate text-center" title={middle}>
            {middle}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-center" title={last}>
          {last}
        </span>
      </span>
    </div>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

function draw({ piles, older, done, back }: ThemeLineData) {
  const width = widthOf(piles.length);
  const place = width / Math.max(1, piles.length);
  const w = Math.min(28, place - 5);
  const cardH = w > 24 ? 20 : 16;
  const x = (i: number) => (i + 0.5) * place;

  /** One retro's cards: the front one whole, and the edge of each behind it. */
  const pile = (i: number, n: number) => {
    const left = x(i) - w / 2;
    const front = draftBox(left, LINE_Y - cardH, w, cardH, { seed: i * 5 + 2, r: 1.6 });
    const behind = Array.from({ length: Math.min(n, PILE) - 1 }, (_, k) => {
      const [side, top] = [left + (k % 2 ? 0 : 1.6), LINE_Y - cardH - (k + 1) * STEP];
      return `M${side} ${top + STEP}L${side + 0.3} ${top}L${side + w} ${top + 0.3}L${side + w} ${top + STEP}`;
    });
    return { d: front + behind.map((b) => `${b}Z`).join(""), lines: front + behind.join("") };
  };
  const standing = piles.map((n, i) => (n > 0 ? pile(i, n) : null));
  const bare = piles.flatMap((n, i) => (n === 0 ? [x(i)] : []));

  const from = done === null ? 0 : x(done);
  const to = back === null ? 0 : x(back);
  const low = LINE_Y + 11;
  return {
    rule:
      nib(
        draftLine(older ? x(0) : 0, LINE_Y, width, LINE_Y, { seed: piles.length, bow: 0.8 }),
        1.9
      ) +
      // Dots lead in from the retros before these.
      (older ? nib([0.1, 0.35, 0.6].map((t) => dot(x(0) * t, LINE_Y)).join(""), 2, 4) : ""),
    bare: bare.map((cx) => disc(cx, LINE_Y, 3.4)).join(""),
    bareLines: nib(bare.map((cx) => ring(cx, LINE_Y, 3.6, 3.5, -2.2, 0.2)).join(""), 1.5, 5),
    cards: standing.map((p, i) => (p && i !== back ? p.d : "")).join(""),
    again: (back !== null && standing[back]?.d) || "",
    cardLines: nib(standing.map((p) => p?.lines ?? "").join(""), 1.6, 3),
    // A few words on each front card that has no number.
    words: nib(
      piles
        .map((n, i) =>
          n > 0 && n <= PILE
            ? `M${x(i) - w * 0.28} ${LINE_Y - cardH * 0.62}L${x(i) + w * 0.26} ${LINE_Y - cardH * 0.64}` +
              `M${x(i) - w * 0.28} ${LINE_Y - cardH * 0.32}L${x(i) + w * 0.06} ${LINE_Y - cardH * 0.33}`
            : ""
        )
        .join(""),
      1.4,
      4
    ),
    cardH,
    /** Over the highest pile. */
    top: LINE_Y - cardH - (Math.min(PILE, Math.max(1, ...piles)) - 1) * STEP - 2,
    numbers: piles.flatMap((n, i) => (n > PILE ? [{ n, x: x(i) }] : [])),
    fix:
      done === null || back === null
        ? null
        : {
            disc: disc(from, low, 6.4),
            tick: nib(
              `M${from - 3.2} ${low + 0.4}Q${from - 1.2} ${low + 1.2} ${from - 0.2} ${low + 3.4}Q${from + 2} ${low - 2.8} ${from + 6} ${low - 5.8}`,
              2.2,
              6
            ),
            arrow: nib(
              `M${from + 8.4} ${low + 3}Q${to} ${low + 6.4} ${to} ${LINE_Y + 6}` +
                draftHead(to, LINE_Y + 5, -Math.PI / 2, 5.6, 2),
              2,
              7
            ),
          },
  };
}
