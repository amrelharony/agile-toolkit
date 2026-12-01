/**
 * A personal map drawn in ink: the person's name in the middle and their
 * branches around it, each with a dot per item. Decoration only
 * (`aria-hidden`): the branch cards beside it are the accessible view, and a
 * phone shows only those.
 */

import type { KnowHead } from "@/lib/stores/workspace-types";

const W = 420;
const H = 300;
const CX = W / 2;
const CY = H / 2;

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
      className="hidden h-auto w-full max-w-xl text-text md:block"
    >
      {branches.map(({ head, items }, i) => {
        const angle = (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2;
        const x = CX + Math.cos(angle) * 105;
        const y = CY + Math.sin(angle) * 95;
        const lx = CX + Math.cos(angle) * 150;
        const ly = CY + Math.sin(angle) * 125;
        const anchor =
          Math.abs(Math.cos(angle)) < 0.3 ? "middle" : Math.cos(angle) > 0 ? "start" : "end";
        return (
          <g key={head.id}>
            <path
              d={`M ${CX} ${CY} Q ${(CX + x) / 2 + 6} ${(CY + y) / 2 - 6} ${x} ${y}`}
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
        rx={48}
        ry={24}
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
