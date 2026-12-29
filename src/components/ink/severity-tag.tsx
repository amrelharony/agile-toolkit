import type { ReactNode } from "react";
import { SEVERITY_SCALE } from "@/lib/utils/severity-color";
import { tint } from "@/lib/utils/theme-color";

/** The words the AI logs and the accessibility tracker have for a severity, on one scale. */
const LEVEL = new Map([
  ["low", 1],
  ["minor", 1],
  ["medium", 2],
  ["moderate", 2],
  ["high", 3],
  ["serious", 3],
  ["critical", 4],
]);
const COLOR = [
  "var(--sub)",
  SEVERITY_SCALE.low,
  SEVERITY_SCALE.medium,
  SEVERITY_SCALE.high,
  SEVERITY_SCALE.critical,
];

/**
 * A severity: its word in its colour, after one to four rising notches, so the
 * order shows without the colour. A word that isn't on the scale gets none.
 */
export function SeverityTag({
  severity,
  children = severity,
}: {
  severity: string;
  /** Its words, when they say more than the severity. */
  children?: ReactNode;
}) {
  const level = LEVEL.get(severity) ?? 0;
  const color = COLOR[level];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded border-[1.5px] border-current px-1.5 text-xs font-bold leading-5"
      style={{ color, backgroundColor: tint(color, 13) }}
    >
      <svg
        viewBox="0 0 20 12"
        className="h-3 w-5 shrink-0"
        aria-hidden="true"
        focusable="false"
        data-notches={level}
      >
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d={
              i < level
                ? `M${2.6 + i * 5} 10.4L${3 + i * 5} ${7.6 - i * 1.9}`
                : `M${2.6 + i * 5} 10.4h0.01`
            }
            stroke="currentColor"
            strokeWidth={i < level ? 2.8 : 1.8}
            strokeLinecap="round"
          />
        ))}
      </svg>
      {children}
    </span>
  );
}
