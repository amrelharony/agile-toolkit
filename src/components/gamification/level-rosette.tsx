import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import { lobes } from "./lobes";

const [CX, CY] = [32, 30];
const PLEATS = lobes(CX, CY, 23.5, 16, 1.7);
const FACE = disc(CX, CY, 15);
const TAILS = [
  "M22 44L12.4 64.4L20.4 62.2L24.4 69.4L33.4 48.6Z",
  "M42 44L51.8 64.2L43.8 62.2L40 69.4L30.8 48.6Z",
];
const FOLDS = Array.from({ length: 16 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 8;
  const at = (r: number) => `${r1(CX + Math.cos(a) * r)} ${r1(CY + Math.sin(a) * r)}`;
  return `M${at(17.6)}L${at(20.8)}`;
}).join("");
const RIM = nib(PLEATS, 2.4, 3);
const INSIDE = nib(ring(CX, CY, 15, 15, -2, 0.2), 2, 5);
const TAIL_LINES = TAILS.map((d, i) => nib(d, 2.2, i + 6));

/** Behind "L8", and behind "L14": the seal is as wide as the words on it. */
const SEALS = [26, 33].map((w, i) => {
  const d = lobes(w / 2, 12, w / 2 - 1.6, 12 + i * 2, 1, { ry: 10.4 });
  return { w, d, rim: nib(d, 1.7, i + 8) };
});

/** The level as a small seal, for a bar: the words stay the caller's own text. */
export function LevelSeal({ level, className }: { level: number; className?: string }) {
  const { w, d, rim } = SEALS[level < 10 ? 0 : 1];
  return (
    <span
      className={cn(
        "relative isolate inline-flex h-6 shrink-0 items-center justify-center text-text font-data",
        className
      )}
      style={{ width: w }}
    >
      <svg
        viewBox={`0 0 ${w} 24`}
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={d} />
        <path className="ink-tint ink-fill-accent" d={d} style={{ opacity: 0.45 }} />
        <path className="ink-fill-ink" d={rim} />
      </svg>
      L{level}
    </span>
  );
}

/** A crown on a 24 × 18 field: its outline, and the band round the head. */
const CROWN = "M4.2 16L2 4.4L8 9L12 2L16 8.9L22 4.2L19.8 15.9Z";
const CROWN_LINE = nib(CROWN, 2.2, 4);

/** Somebody who went back to level 1 once and climbed again. Decorative. */
export function PrestigeCrown({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 18"
      className={cn("pointer-events-none h-3 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-crown=""
    >
      <path className="ink-paint ink-fill-paper" d={CROWN} />
      <path className="ink-paint ink-fill-warning" d={CROWN} style={{ opacity: 0.85 }} />
      <path className="ink-fill-ink" d={CROWN_LINE} />
    </svg>
  );
}

/**
 * A level as an award rosette with its number on it, and a crown over it after a
 * prestige. Decorative: "Level 8" is written beside it.
 */
export function LevelRosette({
  level,
  crowned = false,
  className,
}: {
  level: number;
  crowned?: boolean;
  /** Its size. Default 52 × 68 px. */
  className?: string;
}) {
  return (
    <span
      className={cn("ink-still relative inline-block h-[68px] w-[52px] shrink-0", className)}
      aria-hidden="true"
      data-rosette={level}
    >
      <svg viewBox="6 3 52 68" className="pointer-events-none h-full w-full" focusable="false">
        {TAILS.map((d, i) => (
          <g key={d}>
            <path className="ink-paint ink-fill-paper" d={d} />
            <path className="ink-paint ink-fill-accent" d={d} />
            <path className="ink-fill-ink" d={TAIL_LINES[i]} />
          </g>
        ))}
        <path className="ink-shade" d={PLEATS} transform="translate(2 2.2)" />
        <path className="ink-paint ink-fill-paper" d={PLEATS} />
        <path className="ink-paint ink-fill-accent" d={PLEATS} />
        <path className="ink-rule ink-tone-ink" d={FOLDS} strokeWidth={1.3} />
        <path className="ink-paint ink-fill-paper" d={FACE} />
        <path className="ink-fill-ink" d={RIM} />
        <path className="ink-fill-ink" d={INSIDE} />
        <text
          className="ink-word"
          x={CX}
          y={CY + (level < 10 ? 6.4 : 5.8)}
          textAnchor="middle"
          style={{ fontSize: level < 10 ? 18 : 16.5, fontWeight: 700 }}
        >
          {level}
        </text>
      </svg>
      {crowned && (
        <PrestigeCrown className="absolute left-1/2 top-[-14%] h-[25%] w-[44%] -translate-x-1/2" />
      )}
    </span>
  );
}
