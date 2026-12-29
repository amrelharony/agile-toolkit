import { nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

/**
 * Votes shown by hand (DNA-SPEC §9, "Inside a tool"): a fist of five, 0 to 5
 * fingers, and a Roman thumb. Drawn palm out, painted in the tool's colour on
 * paper. Decorative: the number or the word beside it is the vote.
 */

export type Fingers = 0 | 1 | 2 | 3 | 4 | 5;
export type Thumb = "up" | "side" | "down";

/** Index to little finger: where it grows from, where its tip is, half its width. */
const FINGERS = [
  { root: 17.4, tip: [14.6, 7.6], half: 2.5 },
  { root: 22.6, tip: [21.8, 4.6], half: 2.55 },
  { root: 27.7, tip: [28.8, 6.8], half: 2.5 },
  { root: 32.4, tip: [35.4, 12.4], half: 2.25 },
] as const;
/** The line the fingers grow from. */
const KNUCKLES = 24.4;

/** The whole hand as one outline, up the thumb side, over each finger and back down. */
function outline(up: Fingers): string {
  let d = "M18.4 46.4Q18 41.8 15.8 38.8";
  d +=
    up === 5
      ? "Q12.4 34.6 6.8 27.4Q4.6 23.4 7.4 21.8Q9.8 20.6 12 23.6L15 27.4"
      : "Q13.8 35.4 14 29.8";
  FINGERS.forEach(({ root, tip, half }, i) => {
    const [left, right] = [root - half, root + half];
    if (i < up) {
      const [x, y] = tip;
      d += `L${r1(left - 0.3)} ${r1(KNUCKLES - 0.6)}L${r1(x - half * 0.9)} ${r1(y + 2.4)}`;
      d += `Q${r1(x - half * 0.6)} ${r1(y - 0.8)} ${r1(x + 0.2)} ${r1(y - 0.7)}`;
      d += `Q${r1(x + half * 1.05)} ${r1(y - 0.4)} ${r1(x + half * 0.95)} ${r1(y + 2.6)}`;
      d += `L${r1(right)} ${r1(KNUCKLES - 0.4)}`;
    } else {
      d += `L${r1(left)} ${r1(KNUCKLES - 0.6)}Q${r1(left + 0.4)} ${r1(KNUCKLES - 4.4)} ${r1(root)} ${r1(KNUCKLES - 4.2)}`;
      d += `Q${r1(right - 0.2)} ${r1(KNUCKLES - 4.2)} ${r1(right)} ${r1(KNUCKLES - 0.4)}`;
    }
  });
  return `${d}Q35.8 31.4 34.4 36.2Q32.8 40.8 32.4 46.2`;
}

/** The fingers that are down, folded over the palm, and the thumb across them. */
function folded(up: Fingers): string[] {
  const lines = FINGERS.slice(up).map(({ root, half }) => {
    const [l, r] = [r1(root - half + 0.3), r1(root + half - 0.3)];
    return `M${l} 24.8L${l} 30.6Q${r1(root)} 34.4 ${r} 30.4L${r} 24.6`;
  });
  return lines;
}
const THUMB_ACROSS =
  "M15.4 35.2Q19 31.2 24.6 31.2Q28.6 31.6 28 34.4Q26.8 36.8 21.4 36.8Q18.8 38 17.4 39.8";

const HANDS = ([0, 1, 2, 3, 4, 5] as const).map((n) => {
  const d = outline(n);
  return {
    shape: `${d}Z`,
    line: nib(d, 2, n + 2),
    folds: folded(n).map((f, i) => nib(f, 1.6, i + n + 4)),
  };
});
const ACROSS = { shape: `${THUMB_ACROSS}Z`, line: nib(THUMB_ACROSS, 2, 9) };

const FIST =
  "M13 23.6Q19 20.4 19.4 12.8Q19.2 5.8 23.4 5.8Q28.4 6.8 26.8 15L25.8 19.6L37.2 19.4Q41 20 40.8 23.2Q40.4 25.8 38.6 26.2Q41.6 27.4 40.8 30.2Q39.8 32.4 37.8 32.6Q40.2 34 39 36.6Q37.8 38.4 35.8 38.4Q36.6 41.6 33.2 42.2L20.6 42Q16.4 41.4 13 39.6Z";
const CUFF = "M4.8 21.8L12.6 21.2L13.4 41.8L5.4 42.4Z";
const CREASES = "M38.6 26.2L31.4 26M37.8 32.6L31 32.4M35.8 38.4L30.4 38.2";
const FIST_LINES = [nib(FIST, 2.4, 3), nib(CUFF, 2.2, 5), nib(CREASES, 1.8, 6)];

/** The same fist, tipped: a thumb down is it upside down, a thumb sideways on its side. */
const TIPPED: Record<Thumb, string | undefined> = {
  up: undefined,
  side: "rotate(-90 24 24)",
  down: "matrix(1 0 0 -1 0 48)",
};

const PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.42 };

function Frame({
  className,
  children,
  ...data
}: {
  className?: string;
  children: React.ReactNode;
  "data-hand": string | number;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("pointer-events-none h-10 w-10 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      {...data}
    >
      {children}
    </svg>
  );
}

/** A hand holding up 0 (a fist) to 5 fingers. */
export function FistOfFive({ fingers, className }: { fingers: Fingers; className?: string }) {
  const hand = HANDS[fingers];
  return (
    <Frame className={className} data-hand={fingers}>
      <path className="ink-paint ink-fill-paper" d={hand.shape} />
      <path className="ink-tint" d={hand.shape} style={PAINT} />
      <path className="ink-fill-ink" d={hand.line} />
      {hand.folds.map((d) => (
        <path key={d} className="ink-fill-ink" d={d} />
      ))}
      {fingers < 5 && (
        <>
          <path className="ink-paint ink-fill-paper" d={ACROSS.shape} />
          <path className="ink-tint" d={ACROSS.shape} style={PAINT} />
          <path className="ink-fill-ink" d={ACROSS.line} />
        </>
      )}
    </Frame>
  );
}

/** A thumb up, sideways or down. */
export function ThumbSign({ thumb, className }: { thumb: Thumb; className?: string }) {
  return (
    <Frame className={className} data-hand={thumb}>
      <g transform={TIPPED[thumb]}>
        <path className="ink-paint ink-fill-paper" d={FIST} />
        <path className="ink-tint" d={FIST} style={PAINT} />
        <path className="ink-paint ink-fill-accent2" d={CUFF} />
        {FIST_LINES.map((d) => (
          <path key={d} className="ink-fill-ink" d={d} />
        ))}
      </g>
    </Frame>
  );
}
