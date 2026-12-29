"use client";

/**
 * Summary stat tile for the CFD header row: label, big value + unit (with
 * warning/accent colouring), an optional sub-line footer, and a drawing of
 * what the figure counts. It hangs on tape like the shared tile.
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
  warning = false,
  footer,
}: {
  label: string;
  value: string | number;
  unit?: string;
  art: InkDrawing;
  accent?: boolean;
  warning?: boolean;
  /** Sub-line under the value (e.g. the measured cycle time). */
  footer?: React.ReactNode;
}) {
  return (
    <Card
      className="taped border-border bg-surface"
      data-tone={warning ? "warning" : undefined}
      style={turnOf(label, 7)}
    >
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
          <span
            className={`text-2xl font-data font-bold ${
              warning ? "text-warning" : accent ? "text-accent" : "text-text"
            }`}
          >
            {value}
          </span>
          {unit && <span className="text-sm text-sub">{unit}</span>}
        </div>
        {footer && <p className="mt-1 text-xs text-sub">{footer}</p>}
      </CardContent>
    </Card>
  );
}
