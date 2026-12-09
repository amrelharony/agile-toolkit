"use client";

import type { BoardInsight } from "@/lib/analytics/board-insights";

/**
 * The board's insights (its anti-patterns and cross-tool checks): under
 * the board on the page layout, in the Board menu's About on a compact
 * board. Nothing when there are none.
 */
export function BoardInsightsList({ insights }: { insights: readonly BoardInsight[] }) {
  if (insights.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="board-insights">
      <div className="text-xs uppercase tracking-wider text-sub">Board insights</div>
      {insights.map((i) => (
        <div
          key={i.id}
          className="text-xs border border-border bg-surface rounded p-2 flex items-start gap-2"
        >
          <span
            // Higher-contrast palette: light text on a darker
            // translucent base (was text-*-300 on bg-*-500/20 which
            // scored ~1.2:1 — WCAG fails). text-*-100 on bg-*-700/50
            // brings critical/warn/info badges above 4.5:1 in the
            // canvas's dark surface.
            className={`uppercase font-bold text-xs px-1.5 py-0.5 rounded ${
              i.severity === "critical"
                ? "bg-danger/10 text-danger"
                : i.severity === "warn"
                  ? "bg-warning/10 text-warning"
                  : "bg-accent/10 text-accent"
            }`}
          >
            {i.severity}
          </span>
          <div>
            <div className="text-text font-medium">{i.title}</div>
            <div className="text-sub mt-0.5">{i.detail}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
