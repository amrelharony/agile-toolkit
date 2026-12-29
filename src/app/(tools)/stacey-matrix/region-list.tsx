/** One region's items: each with its pin's number, and its two values as short meters. */

import { Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { Meter } from "@/components/ink/meter";
import type { StaceyItem } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { REGION_LOOK, type Region } from "./regions";

export function RegionList({
  region,
  items,
  numberOf,
  onRemove,
}: {
  region: Region;
  items: readonly StaceyItem[];
  numberOf: ReadonlyMap<string, number>;
  onRemove: (item: StaceyItem, button: HTMLElement) => void;
}) {
  const look = REGION_LOOK[region];
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-deep p-3 @container">
      <div className="flex items-center gap-2">
        <InkArt drawing={look.art} still rich className="h-11 w-11" />
        <span className={cn("min-w-0 flex-1 font-semibold capitalize", look.text)}>{region}</span>
        <span className="font-data text-sm text-sub">{items.length}</span>
      </div>
      <ul className="text-sm">
        {items.map((it) => {
          const n = numberOf.get(it.id) ?? 0;
          return (
            <li
              key={it.id}
              className="mt-2 flex min-w-0 items-start gap-2 border-t border-border pt-2"
            >
              <MapDot className={cn("h-6 w-6", look.fill)}>{n > 99 ? "" : n}</MapDot>
              <div className="min-w-0 flex-1 pt-0.5">
                <span className="block break-words text-text">{it.title}</span>
                <span className="mt-1 flex gap-x-4 font-data text-xs text-sub">
                  <span className="flex flex-col gap-1 @[17rem]:flex-row @[17rem]:items-center @[17rem]:gap-1.5">
                    a{it.agreement.toFixed(2)}
                    <Meter value={it.agreement} max={1} fill={look.fill} small className="w-14" />
                  </span>{" "}
                  <span className="flex flex-col gap-1 @[17rem]:flex-row @[17rem]:items-center @[17rem]:gap-1.5">
                    c{it.certainty.toFixed(2)}
                    <Meter value={it.certainty} max={1} fill={look.fill} small className="w-14" />
                  </span>
                </span>
              </div>
              <button
                type="button"
                data-remove-row
                onClick={(e) => onRemove(it, e.currentTarget)}
                aria-label={`Remove ${it.title}`}
                className="min-touch-coarse inline-flex h-6 w-6 shrink-0 items-center justify-center text-sub hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
