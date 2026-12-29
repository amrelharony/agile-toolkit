import { draftBox, nib } from "@/lib/ink/draft";

/** Five steps on a 40 by 26 box, each higher than the one before. */
const STEPS = Array.from({ length: 5 }, (_, i) => {
  const height = 6 + i * 4.4;
  const d = draftBox(1.6 + i * 7.6, 24.4 - height, 6.4, height, { seed: i + 2, r: 1.2 });
  return { d, line: nib(d, 1.5, i + 3) };
});

/**
 * How far a conflict has gone as a small stair: painted up to the level a view
 * reaches, dashed above it. Decorative: the level is written beside it.
 */
export function LevelStair({ level }: { level: number | null }) {
  return (
    <svg
      viewBox="0 0 40 26"
      className="pointer-events-none h-[26px] w-10 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-level={level ?? 0}
    >
      {STEPS.map(({ d, line }, i) =>
        i < (level ?? 0) ? (
          <g key={i} data-reached="">
            <path className="ink-paint ink-fill-danger" d={d} />
            <path className="ink-fill-ink" d={line} />
          </g>
        ) : (
          <path
            key={i}
            className="ink-rule ink-tone-sub"
            d={d}
            strokeWidth={1.1}
            strokeDasharray="1.8 2"
          />
        )
      )}
    </svg>
  );
}
