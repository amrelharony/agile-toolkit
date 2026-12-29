import { bingoLines, type BingoSize } from "@/lib/icebreaker/bingo";
import { draftBox, draftLine } from "@/lib/ink/draft";

/**
 * What is printed and daubed on a bingo card, under its words: the ruled squares,
 * a dab and a ring on each marked one, and every full line in gold on a ribbon.
 * The card's squares are laid out in HTML over it, all one size.
 */

/** A square of the picture; the card stretches it to its own. */
const SQ_W = 100;
const SQ_H = 80;

const DAB = "M50 4C84 2 96 10 96 40C97 70 85 77 50 76C15 77 4 70 4 40C3 10 17 3 50 4Z";
const LOOP = "M24 5.5C60 1 97 5 97 38C98 72 82 77 50 77C14 78 3 68 3 41C2 14 15 4 47 3.5";
/** Pale enough to read the small word on top; a square of a full line turns gold. */
const DAUBER = { fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.45 };
const GOLD = { fill: "var(--pigment-warning)", opacity: 0.45 };
/** The hand turns a little from one dab to the next. */
const TURNS = [
  "",
  "translate(100 0) scale(-1 1)",
  "translate(0 80) scale(1 -1)",
  "translate(100 80) scale(-1 -1)",
];

/** What is ruled on a card of each size: the lines between its squares, and the frame. */
const ruled = (size: BingoSize) => {
  const [w, h] = [size * SQ_W, size * SQ_H];
  let lines = "";
  for (let k = 1; k < size; k++) {
    lines += draftLine(k * SQ_W, 0, k * SQ_W, h, { seed: k + 1 });
    lines += draftLine(0, k * SQ_H, w, k * SQ_H, { seed: k + 11 });
  }
  return { w, h, lines, frame: draftBox(0, 0, w, h, { seed: 4, r: 5 }) };
};
const RULED = { 3: ruled(3), 4: ruled(4), 5: ruled(5) };

/** The squares of every line of the card that is full. */
export function fullLines(size: BingoSize, marked: readonly boolean[], free: number): number[][] {
  return bingoLines(size)
    .map((l) => l.squares)
    .filter((squares) => squares.every((i) => i === free || marked[i]));
}

const centre = (i: number, size: number): [number, number] => [
  (i % size) * SQ_W + SQ_W / 2,
  Math.floor(i / size) * SQ_H + SQ_H / 2,
];

/** The ribbon that joins a full line's marks. It runs under them, so it never crosses a word. */
function ribbon(line: number[], size: number): string {
  const [from, to] = [line[0], line[size - 1]];
  return draftLine(...centre(from, size), ...centre(to, size), { seed: from + to + 2, bow: 2 });
}

export function BingoArt({
  size,
  marked,
  free,
}: {
  size: BingoSize;
  marked: readonly boolean[];
  /** The free centre's square, or -1: it is always daubed. */
  free: number;
}) {
  const card = RULED[size];
  const full = fullLines(size, marked, free);
  const ribbons = full.map((line) => ribbon(line, size)).join("");
  const won = new Set(full.flat());
  return (
    <svg
      viewBox={`0 0 ${card.w} ${card.h}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-lines={full.length}
    >
      <path
        className="ink-rule ink-tone-sub"
        d={card.lines}
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
      {ribbons && (
        <>
          <path
            className="ink-rule ink-tone-ink"
            d={ribbons}
            strokeWidth={17}
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ink-rule ink-tone-paper"
            d={ribbons}
            strokeWidth={13.5}
            vectorEffect="non-scaling-stroke"
          />
          <path
            // Paint is a fill by its class; here it is a line.
            className="ink-paint ink-rule"
            d={ribbons}
            style={{ stroke: GOLD.fill }}
            strokeWidth={13.5}
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
      {marked.map((on, i) =>
        on || i === free ? (
          <g
            key={i}
            data-dab={won.has(i) ? "line" : "mark"}
            transform={`translate(${(i % size) * SQ_W} ${Math.floor(i / size) * SQ_H}) ${TURNS[(i * 7) % 4]}`}
          >
            <path className="ink-paint ink-fill-paper" d={DAB} />
            <path className="ink-paint" d={DAB} style={won.has(i) ? GOLD : DAUBER} />
            <path
              className="ink-rule ink-tone-ink"
              d={LOOP}
              strokeWidth={won.has(i) ? 3 : 1.75}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ) : null
      )}
      <path
        className="ink-rule ink-tone-ink"
        d={card.frame}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
