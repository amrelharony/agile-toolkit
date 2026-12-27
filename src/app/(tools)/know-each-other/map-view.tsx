/**
 * A personal map drawn in ink: the person's name in the middle and their
 * branches around it, each with a dot per item. Decoration only
 * (`aria-hidden`): the branch cards beside it are the accessible view, and a
 * phone shows only those.
 */

import type { KnowHead } from "@/lib/stores/workspace-types";

// Wide enough for a cut label (22 letters) beside the outermost branches;
// one in capitals can run a little past it (overflow-visible below).
const W = 640;
const H = 330;
const CX = W / 2;
const CY = H / 2;

/** The name's oval: branches start at its edge, so no line runs through the name. */
const RX = 58;
const RY = 24;

/** A label cut to fit beside its branch. */
const fit = (s: string, max = 22) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function MapView({
  name,
  branches,
}: {
  name: string;
  branches: readonly { head: KnowHead; items: number }[];
}) {
  const n = branches.length;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      focusable="false"
      className="hidden h-auto w-full max-w-2xl overflow-visible text-text md:block [&_text]:[unicode-bidi:plaintext]"
    >
      {branches.map(({ head, items }, i) => {
        const angle = (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2;
        const x = CX + Math.cos(angle) * 105;
        const y = CY + Math.sin(angle) * 95;
        // Past the last of the six dots, so a dot never sits on the label.
        const lx = CX + Math.cos(angle) * 160;
        const ly = CY + Math.sin(angle) * 152;
        const anchor =
          Math.abs(Math.cos(angle)) < 0.3 ? "middle" : Math.cos(angle) > 0 ? "start" : "end";
        return (
          <g key={head.id}>
            <path
              d={`M ${CX + Math.cos(angle) * RX} ${CY + Math.sin(angle) * RY} Q ${(CX + x) / 2 + 6} ${(CY + y) / 2 - 6} ${x} ${y}`}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              className="text-sub"
            />
            <circle cx={x} cy={y} r={5} fill="currentColor" className="text-accent" />
            {Array.from({ length: Math.min(items, 6) }, (_, k) => (
              <circle
                key={k}
                cx={x + Math.cos(angle) * (12 + k * 7)}
                cy={y + Math.sin(angle) * (12 + k * 7)}
                r={1.8}
                fill="currentColor"
                className="text-sub"
              />
            ))}
            <text
              x={lx}
              y={ly}
              textAnchor={anchor}
              dominantBaseline="middle"
              fontSize={12}
              fill="currentColor"
            >
              {fit(head.label)}
            </text>
          </g>
        );
      })}
      <ellipse
        cx={CX}
        cy={CY}
        rx={RX}
        ry={RY}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-accent"
      />
      <text
        x={CX}
        y={CY}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={13}
        fill="currentColor"
      >
        {fit(name, 14)}
      </text>
    </svg>
  );
}
