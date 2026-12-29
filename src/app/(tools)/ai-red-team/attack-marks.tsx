import { InkArt } from "@/components/ink/ink-art";
import { r1 } from "@/lib/ink/rng";
import { BROKEN, MENDED, PICKED, SHIELDED } from "@/lib/ink/drawings/options/ai-red-team";
import { unpainted } from "@/lib/ink/unpainted";
import type { AttackSeverity, AttackState } from "@/lib/red-team/findings";

/** What each tile counts: painted once there is one. */
export const TILE_ART = {
  open: [unpainted(PICKED), PICKED],
  critical: [unpainted(BROKEN), BROKEN],
  fixed: [unpainted(MENDED), MENDED],
  stopped: [unpainted(SHIELDED), SHIELDED],
} as const;

/** The lock an attack was tried on, as it was left. */
export function AttackLock({ state, severity }: { state: AttackState; severity: AttackSeverity }) {
  const lock =
    state === "fixed"
      ? MENDED
      : state === "stopped"
        ? SHIELDED
        : severity === "critical"
          ? BROKEN
          : PICKED;
  return <InkArt drawing={lock} still className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />;
}

/** Strokes in bundles of five, the fifth across the other four. Every hand stroke leans its own way. */
function tallyPath(n: number): string {
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = 3 + Math.floor(i / 5) * 24 + (i % 5) * 4.4;
    const lean = [0.6, -0.3, 0.4, 0.1][i % 5];
    d +=
      i % 5 === 4
        ? `M${r1(x - 19)} 11.4L${r1(x - 1.4)} 3.2`
        : `M${r1(x + lean)} 2L${r1(x - lean)} 13`;
  }
  return d;
}

const MOST = 10;
const TALLIES = Array.from({ length: MOST + 1 }, (_, n) => tallyPath(n));

/** How many a tally shows: none for a single try, which would read as a stray line, or past ten. */
export const tallyOf = (tries: number) => (tries >= 2 && tries <= MOST ? tries : 0);

/** The tries counted off by hand. They say nothing of which ones worked: that isn't stored. */
export function TryTally({ tries }: { tries: number }) {
  const n = tallyOf(tries);
  if (n === 0) return null;
  return (
    <svg
      viewBox={`0 0 ${n > 5 ? 48 : 24} 15`}
      className="h-[0.9375rem] w-auto shrink-0"
      aria-hidden="true"
      focusable="false"
      data-tries={n}
    >
      <path className="ink-rule ink-tone-sub" d={TALLIES[n]} strokeWidth={1.8} />
    </svg>
  );
}
