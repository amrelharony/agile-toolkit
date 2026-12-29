import { mulberry32, r1 } from "@/lib/ink/rng";

const TEETH = 30;

/** A sheet cut straight on three sides and torn off along the bottom, on a square of 100. */
const SHEET = (() => {
  const rand = mulberry32(9);
  const tear = Array.from({ length: TEETH + 1 }, (_, i) => {
    const y = i % 2 ? 97 + rand() * 3 : 91 + rand() * 3;
    return `L${r1(100 - (i / TEETH) * 100)} ${r1(y)}`;
  });
  return `M0 0L100 0${tear.join("")}Z`;
})();

/** The paper under a slip's words: it lies behind them in an `isolate` box, at any size. */
export function TornPaper() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d={SHEET} />
      <path
        className="ink-rule ink-tone-ink"
        d={SHEET}
        strokeWidth={1.75}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
