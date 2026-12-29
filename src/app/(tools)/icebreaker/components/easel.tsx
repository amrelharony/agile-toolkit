import { MiniDial } from "@/components/ink/mini-dial";
import { draftBox, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

const BACK_LEG = nib("M80 16L80.6 150", 5, 4);
const LEGS = nib("M54 122L33 172M106 122L128 171M80 8L80.4 20", 5.4, 6);
const SHEET = draftBox(24, 18, 112, 98, { seed: 6, r: 3 });
const SHEET_LINE = nib(SHEET, 2.8, 3);
const LEDGE = draftBox(18, 113, 124, 9, { seed: 8, r: 2 });
const LEDGE_LINE = nib(LEDGE, 2.4, 5);
const CLIP = draftBox(66, 11, 28, 11, { seed: 2, r: 3 });
const CLIP_LINE = nib(CLIP, 2.2, 7);
/**
 * One line of the pen from the first loop to the last, about nothing at all: the
 * word is only for the artist.
 */
const DOODLE =
  "M36 52C38 34 54 32 52 46C50 58 40 56 46 46C54 32 68 36 64 50C62 60 54 54 62 44C70 34 84 38 80 52C78 62 70 56 78 46C86 36 100 38 98 54C96 66 84 74 70 70C56 66 44 72 42 84C42 98 60 98 62 86C64 76 54 78 58 90C64 104 84 100 82 86C82 78 74 80 80 92C88 104 108 98 104 82C102 72 118 66 122 78C126 92 116 102 108 104";

/**
 * The artist's easel, with the turn's clock clipped to the corner of the pad. The
 * pen has gone as far along its doodle as the turn has run, so the pad is blank
 * before the start and full when the time is up. Decorative: the time is written
 * beside the start button.
 */
export function Easel({
  left,
  total,
  className,
}: {
  /** Seconds left of the turn, or null before it starts. */
  left: number | null;
  total: number;
  className?: string;
}) {
  const share = left === null || total <= 0 ? 1 : Math.max(0, Math.min(1, left / total));
  const drawn = Math.round((1 - share) * 1000) / 10;
  return (
    <span
      className={cn("pointer-events-none relative block h-32 w-[7.25rem] shrink-0", className)}
      aria-hidden="true"
      data-drawn={drawn}
    >
      <svg viewBox="0 0 160 176" className="h-full w-full overflow-visible" focusable="false">
        <path className="ink-fill-ink" d={BACK_LEG} />
        <path className="ink-fill-ink" d={LEGS} />
        <path className="ink-shade" d={SHEET} transform="translate(4 4)" />
        <path className="ink-paint ink-fill-paper" d={SHEET} />
        <path className="ink-fill-ink" d={SHEET_LINE} />
        {drawn > 0 && (
          <path
            className="ink-rule"
            d={DOODLE}
            pathLength={100}
            style={{ stroke: "var(--tool-pigment, var(--pigment-accent))" }}
            strokeWidth={5}
            strokeDasharray={`${drawn} 100`}
          />
        )}
        <path className="ink-paint ink-fill-paper" d={LEDGE} />
        <path className="ink-paint ink-fill-wood" d={LEDGE} />
        <path className="ink-fill-ink" d={LEDGE_LINE} />
        <path className="ink-paint ink-fill-paper" d={CLIP} />
        <path className="ink-paint ink-fill-accent2" d={CLIP} />
        <path className="ink-fill-ink" d={CLIP_LINE} />
      </svg>
      <MiniDial left={share} over={left === 0} className="absolute -right-1 top-0 h-[31%] w-1/3" />
    </span>
  );
}

const SLIP = "M3 5L157 3L155 41L5 43Z";
const SLIP_LINES = nib(`${SLIP}M4 5.6L80 26L156 3.8`, 2, 4);

/**
 * The word's slip while nobody may see it: folded shut, and the same size for a
 * short word and a long one.
 */
export function FoldedSlip() {
  return (
    <svg
      viewBox="0 0 160 46"
      className="pointer-events-none block h-[2.875rem] w-40"
      aria-hidden="true"
      focusable="false"
      data-slip="folded"
    >
      <path className="ink-paint ink-fill-paper" d={SLIP} />
      <path className="ink-tint ink-fill-warning" d={SLIP} style={{ opacity: 0.35 }} />
      <path className="ink-fill-ink" d={SLIP_LINES} />
    </svg>
  );
}
