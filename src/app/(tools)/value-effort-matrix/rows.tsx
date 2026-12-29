"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Balance } from "@/components/ink/balance";
import { MapDot } from "@/components/ink/map-dot";
import { BacklogRowLink } from "@/components/prioritization/backlog-link";
import { LegacyChoice } from "@/components/prioritization/method-tool";
import { ScaleValue } from "@/components/shared/scale-picker";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { VALUE_EFFORT, type Values } from "@/lib/prioritization/methods";
import { VE_EFFORT_STEPS, VE_VALUE_STEPS } from "@/lib/prioritization/methods/value-effort";
import type { RankedRow } from "@/lib/prioritization/rank";
import { QUADRANT_DOT } from "./matrix";
import { offScaleNote, placeOf, quadrantOf, ratioText } from "./model";

/**
 * One item in its quadrant's list: title and backlog link, value and
 * effort as it shows them (a linked row's from its backlog item; "custom"
 * when off the scale), value ÷ effort, Edit and Delete. `legacyNote` says
 * when the value was read from the old 1–10 value (legacyValueNote);
 * `editRef` takes the Edit button, where focus comes back after the row's
 * editor closes. A row linked before Phase 7 that disagrees with its
 * backlog item asks once which values stay (the shell's LegacyChoice),
 * answered through `onUseRow` / `onKeepItem`.
 */
export function VeRow({
  ranked,
  selected,
  onEdit,
  onRemove,
  onUseRow,
  onKeepItem,
  editRef,
  legacyNote,
  number,
}: {
  ranked: RankedRow;
  selected: boolean;
  onEdit: () => void;
  onRemove: () => void;
  /** A legacy row's choice: write its own values through to the item… */
  onUseRow?: (values: Values) => void;
  /** …or take the item's values into the row's own copy. */
  onKeepItem?: () => void;
  editRef?: (el: HTMLElement | null) => void;
  legacyNote?: string | null;
  /** Its number on the map; a row that isn't placed has none. */
  number?: number;
}) {
  const { row } = ranked;
  const at = placeOf(ranked);
  const ratio = ratioText(ranked);
  const note = offScaleNote(ranked);
  const quadrant = quadrantOf(ranked);
  return (
    // Side by side where the list has room; else the sum goes under the title
    // and the buttons stay beside it.
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-md @[36rem]:grid-cols-[minmax(0,1fr)_auto_auto]",
        selected && "bg-accent/10"
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5 text-sm text-text">
        {quadrant && number !== undefined && (
          <MapDot className={QUADRANT_DOT[quadrant]}>{number}</MapDot>
        )}
        <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 break-words">{row.title}</span>
          <BacklogRowLink row={row} />
        </span>
      </span>
      <div
        className={cn(
          "col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 @[36rem]:col-span-1 @[36rem]:col-start-2 @[36rem]:row-start-1 @[36rem]:gap-x-4",
          number !== undefined && quadrant && "@[22rem]:pl-[2.375rem] @[36rem]:pl-0"
        )}
      >
        <Balance left={at.value} right={at.effort} className="h-8 w-[2.67rem]" />
        <dl className="flex items-center gap-2 font-mono text-xs text-sub">
          <div className="flex min-w-[3.375rem] gap-1 @[22rem]:min-w-[3.75rem]">
            <dt className="font-sans">Value</dt>
            <dd className="text-text">
              {at.value === null ? "—" : <ScaleValue steps={VE_VALUE_STEPS} value={at.value} />}
            </dd>
          </div>
          <div className="flex gap-1 @[22rem]:min-w-[4.5rem]">
            <dt className="font-sans">
              {ratio !== null && (
                <span className="mr-2" aria-hidden="true">
                  ÷
                </span>
              )}
              Effort
            </dt>
            <dd className="text-text">
              {ranked.values.effort === undefined ? (
                "—"
              ) : (
                <ScaleValue steps={VE_EFFORT_STEPS} value={ranked.values.effort} />
              )}
            </dd>
          </div>
        </dl>
        <span className="shrink-0 font-mono text-sm text-text @[36rem]:w-20 @[36rem]:text-right">
          {ratio === null ? (
            <span className="font-sans text-xs text-sub">Not placed</span>
          ) : (
            <>
              <span className="sr-only">Value ÷ effort </span>
              <span className="mr-2 text-xs text-sub" aria-hidden="true">
                =
              </span>
              {ratio}
            </>
          )}
        </span>
      </div>
      <span className="col-start-2 row-start-1 flex shrink-0 items-center @[36rem]:col-start-3">
        <IconButton
          ref={editRef}
          label={`Edit ${row.title}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          onClick={onEdit}
        />
        <IconButton
          label={`Delete ${row.title}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          onClick={onRemove}
        />
      </span>
      {legacyNote && <p className="col-span-full text-xs text-sub">{legacyNote}</p>}
      {note && <p className="col-span-full text-xs text-warning">{note}</p>}
      {ranked.live && onUseRow && onKeepItem && (
        <LegacyChoice method={VALUE_EFFORT} row={row} onUseRow={onUseRow} onKeepItem={onKeepItem} />
      )}
    </div>
  );
}
