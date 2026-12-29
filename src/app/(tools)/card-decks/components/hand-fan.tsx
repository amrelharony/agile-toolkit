import { draftBox } from "@/lib/ink/draft";

const CARD = draftBox(-6.5, -30, 13, 19, { seed: 3, r: 2, bow: 0.4 });

/** Degrees each card of a hand is turned by: spread wide, but never past a fan. */
export function fanAngles(cards: number): number[] {
  const step = cards > 1 ? Math.min(15, 72 / (cards - 1)) : 0;
  return Array.from({ length: cards }, (_, i) => (i - (cards - 1) / 2) * step);
}

/** That many cards held in a hand. Decorative: the number is written under it. */
export function HandFan({ cards }: { cards: number }) {
  return (
    <svg
      viewBox="-23 -32 46 26"
      className="pointer-events-none h-[1.6rem] w-11 max-w-full"
      aria-hidden="true"
      focusable="false"
      data-fan={cards}
    >
      {fanAngles(cards).map((turn, i) => (
        <g key={i} transform={`rotate(${turn})`}>
          <path className="ink-fill-paper" d={CARD} />
          <path
            className="ink-tint"
            d={CARD}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent2))" }}
          />
          <path className="ink-rule ink-tone-ink" strokeWidth={1.7} d={CARD} />
        </g>
      ))}
    </svg>
  );
}
