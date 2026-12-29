"use client";

/**
 * Compact stat tile for the cycle-time summary row: label, big value + unit,
 * an optional inline trailing element (trend chip), a sub-line footer
 * (bootstrap CI bracket) and a drawing of what the figure says. It hangs on
 * tape like the shared tile.
 */

import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { Card, CardContent } from "@/components/ui/card";
import type { InkDrawing } from "@/lib/ink/types";

export function StatCard({
  label,
  value,
  unit,
  art,
  accent = false,
  trailing,
  footer,
}: {
  label: string;
  value: string | number;
  unit?: string;
  art: InkDrawing;
  accent?: boolean;
  /** Inline trailing element next to the value (e.g. trend chip). */
  trailing?: React.ReactNode;
  /** Sub-line under the value (e.g. bootstrap CI bracket "± [2, 6]"). */
  footer?: React.ReactNode;
}) {
  return (
    <Card className="taped border-border bg-surface" style={turnOf(label, 7)}>
      <CardContent className="@container p-4 sm:p-5">
        {/* Four across beside the open menu there is no room for it: the words come first. */}
        <InkArt
          drawing={art}
          still
          rich
          className="float-right -mr-1 -mt-1 ml-2 hidden h-10 w-10 @[7.5rem]:block @[10rem]:h-12 @[10rem]:w-12"
        />
        <p className="text-xs text-sub mb-2">{label}</p>
        <div className="clear-right flex flex-wrap items-baseline gap-x-1.5">
          <span className={`text-2xl font-data font-bold ${accent ? "text-accent" : "text-text"}`}>
            {value}
          </span>
          {unit && <span className="text-sm text-sub">{unit}</span>}
          {trailing}
        </div>
        {footer && <div className="mt-1 text-xs text-sub font-mono">{footer}</div>}
      </CardContent>
    </Card>
  );
}
