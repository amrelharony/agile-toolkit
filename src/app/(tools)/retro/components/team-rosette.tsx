import { initialsOf } from "@/components/ink/person-badge";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** The teams' paints, in the board's order: a team keeps its own from theme to theme. */
const PAINTS: readonly InkTone[] = ["accent2", "accent3", "accent", "wood", "info", "plum", "moss"];

/** How far from the middle the rings lie and how big they are: two teams', three's, four's, five's. */
const PETALS: readonly { d: number; r: number }[] = [
  { d: 10.5, r: 17.5 },
  { d: 12, r: 16.4 },
  { d: 13, r: 15.4 },
  { d: 14, r: 14.4 },
];
/** More than five would hide each other: they stand round a larger middle. */
const WREATH = { d: 20.5, r: 8.6 };
/** More than eight and a letter would run into the next ring; the words beside it name them. */
const LETTERED = 8;

/** Where each team's ring lies, the first on top; a team that didn't raise it, further out. */
export function rosette(raised: number, others: number) {
  const petals = raised <= PETALS.length + 1;
  const { d, r } = petals ? PETALS[Math.max(0, raised - 2)] : WREATH;
  const at = (angle: number, far: number) => ({
    x: 40 + Math.cos(angle) * far,
    y: 40 + Math.sin(angle) * far,
  });
  const turn = (i: number, of: number) => -Math.PI / 2 + (2 * Math.PI * i) / of;
  return {
    r,
    spot: petals ? 4.4 : 13,
    rings: Array.from({ length: raised }, (_, i) => ({
      ...at(turn(i, raised), d),
      letter: at(turn(i, raised), petals ? d + r * 0.42 : d),
    })),
    out: Array.from({ length: others }, (_, i) =>
      at(turn(i, others) + Math.PI / Math.max(1, raised), 35.4)
    ),
  };
}

/** What stands in each ring: both initials of two teams, else one letter each. */
function lettersOf(teams: readonly string[]): string[] {
  const initials = teams.map((team) => Array.from(initialsOf(team)));
  if (teams.length <= 2) return initials.map((l) => l.join(""));
  // "Team A" and "Team B" only differ in their last word.
  const alike = initials.every((l) => l[0] === initials[0][0]);
  return initials.map((l) => l[alike ? l.length - 1 : 0]);
}

/**
 * Who raised a theme: a ring for each team that did, all of them on one spot in the
 * middle, and a small dotted one outside for each team that didn't.
 * Decorative: the teams are named beside it.
 */
export function TeamRosette({
  raised,
  teams,
  className,
}: {
  raised: readonly string[];
  /** Every team on the board. */
  teams: readonly string[];
  className?: string;
}) {
  const others = teams.filter((t) => !raised.includes(t));
  const { r, spot, rings, out } = rosette(raised.length, others.length);
  const letters = raised.length <= LETTERED ? lettersOf(raised) : [];
  const paint = (team: string) => PAINTS[Math.max(0, teams.indexOf(team)) % PAINTS.length];
  return (
    <svg
      viewBox="0 0 80 80"
      className={cn("pointer-events-none h-20 w-20 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-rosette={`${raised.length}/${raised.length + others.length}`}
    >
      {rings.map(({ x, y }, i) => (
        <path
          key={raised[i]}
          className={`ink-paint ink-fill-${paint(raised[i])}`}
          style={{ opacity: 0.4 }}
          d={disc(x, y, r)}
        />
      ))}
      {rings.map(({ x, y }, i) => (
        <path
          key={raised[i]}
          className="ink-fill-ink"
          d={nib(ring(x, y, r, r - 0.3, -2.2 + i * 0.8, 0.3), 1.9, i + 2)}
        />
      ))}
      <path className="ink-paint ink-fill-paper" style={{ opacity: 1 }} d={disc(40, 40, spot)} />
      <path
        className="ink-paint"
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.9 }}
        d={disc(40, 40, spot)}
      />
      <path
        className="ink-fill-ink"
        d={nib(ring(40, 40, spot + 0.2, spot + 0.1, -2, 0.3), 1.6, 9)}
      />
      {letters.map((text, i) => (
        <text
          key={raised[i]}
          x={rings[i].letter.x}
          y={rings[i].letter.y}
          dy="0.35em"
          textAnchor="middle"
          className="fill-text text-xs font-semibold"
        >
          {text}
        </text>
      ))}
      {out.map(({ x, y }, i) => (
        <circle
          key={others[i]}
          className="ink-rule ink-tone-sub"
          cx={x}
          cy={y}
          r={3.4}
          strokeWidth={1.3}
          strokeDasharray="1.8 2"
        />
      ))}
    </svg>
  );
}
