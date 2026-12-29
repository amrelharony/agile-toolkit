"use client";

import { useEffect, useRef } from "react";
import { ArrowRightLeft } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { MethodInputs, type MethodInputArt } from "@/components/prioritization/method-inputs";
import { BUCKET_ART } from "@/components/prioritization/moscow-art";
import {
  shortName,
  useMethodActions,
  type MethodInputsSlotProps,
  type MethodToolConfig,
} from "@/components/prioritization/method-tool";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem } from "@/lib/stores/workspace-types";
import { formatNumber } from "@/lib/prioritization/methods/fields";
import {
  MOSCOW_BUCKETS,
  MOSCOW_LABEL,
  MOSCOW_MEANING,
  moscowSizes,
  type MoscowBucket,
} from "@/lib/prioritization/methods/moscow";
import type { RankedRow } from "@/lib/prioritization/rank";
import { bucketOf, effortScale, effortShare, sizeText, sizesOf } from "./budget";

const NO_ITEMS: BacklogItem[] = [];

const BUCKET_TILES: MethodInputArt = {
  options: BUCKET_ART,
  optionsClassName: "grid grid-cols-2 gap-2 @xl:grid-cols-4",
};
/** The add form says what each bucket means; the small editor in a row has no room for it. */
const FORM_ART = { bucket: { ...BUCKET_TILES, showMeanings: true } };
const ROW_ART = { bucket: BUCKET_TILES };

/**
 * MoSCoW's inputs in the method-tool shell: the bucket (required, never a
 * default: the form starts with none picked) and an optional effort for
 * the Must budget. A row (or an import) whose backlog item has a job size
 * shows it below, read-only, with when it counts: it's changed in the
 * Backlog Prioritizer.
 */
export function MoscowInputs({
  method,
  draft,
  update,
  errors,
  custom,
  size,
  item,
}: MethodInputsSlotProps) {
  const { jobSize } = moscowSizes(undefined, item);
  return (
    <div className="space-y-4 @container">
      <MethodInputs
        method={method}
        draft={draft}
        update={update}
        errors={errors}
        custom={custom}
        size={size}
        labels={{ effort: "Effort (points, optional)" }}
        art={size === "md" ? FORM_ART : ROW_ART}
      />
      {jobSize !== null && (
        <p className="text-sm text-sub">
          Its backlog job size is{" "}
          <span className="font-mono text-text">{formatNumber(jobSize, 2)}</span>. The Must budget
          counts it once every item with a size has one, or while Effort is blank.
        </p>
      )}
    </div>
  );
}

/**
 * The row whose Move menu was just used. Moving a row re-renders it in
 * its new bucket's list (a new element), so its new Move button takes
 * focus back when it mounts.
 */
let refocusMove: string | null = null;

/** An item's effort against the biggest one's: which items eat the budget. A dashed end has none. */
function EffortBar({ share }: { share: number | "none" | null }) {
  return (
    <span
      className="flex h-2 w-14 shrink-0 @[20rem]:w-20 @[28rem]:h-3 @[28rem]:w-24 [print-color-adjust:exact]"
      aria-hidden="true"
      data-effort={share ?? undefined}
    >
      {share === "none" ? (
        <span className="w-6 rounded-r-sm border-[1.5px] border-dashed border-border" />
      ) : (
        share !== null && (
          <span className="flex w-full border-l-2 border-text">
            <span className="rounded-r-sm bg-accent" style={{ width: `${share}%` }} />
          </span>
        )
      )}
    </span>
  );
}

/** A row's effort and backlog job size, and its "Move to" menu. */
export function MoscowRowValues({
  ranked,
  rows,
  config,
}: {
  ranked: RankedRow;
  /** Every row, for the scale the efforts are drawn on. */
  rows: readonly RankedRow[];
  config: MethodToolConfig;
}) {
  const items = useWorkspaceStore((s) => s.backlogItems) ?? NO_ITEMS;
  const actions = useMethodActions(config);
  const announce = useAnnounce();
  const trigger = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const { row } = ranked;
  const bucket = bucketOf(ranked);
  const sizes = sizesOf(ranked, items);
  const size = sizeText(sizes);

  useEffect(() => {
    if (refocusMove !== row.id) return;
    refocusMove = null;
    trigger.current?.focus();
  }, [row.id]);

  const move = (to: MoscowBucket) => {
    moved.current = true;
    refocusMove = row.id;
    actions.save(row.id, { title: row.title, bucket: to });
    announce(`Moved “${shortName(row.title)}” to ${MOSCOW_LABEL[to]}.`);
  };

  return (
    // By the row's own width: beside the site's menu a tablet's row holds the
    // effort under the title, and the buttons beside both (ROW_LAYOUT).
    <div className="flex flex-wrap items-center gap-2 @[20rem]:contents @[28rem]:flex">
      <span className="col-start-1 row-start-2 flex flex-col-reverse justify-center gap-1 @[20rem]:flex-row @[20rem]:items-center @[20rem]:justify-start @[20rem]:gap-2 @[28rem]:justify-center">
        <EffortBar share={effortShare(sizes, effortScale(rows, items))} />
        <span className="text-xs text-sub tabular-nums @[28rem]:min-w-[3.75rem]">
          {size ?? "No effort"}
        </span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            size="sm"
            className="@[20rem]:col-start-2 @[20rem]:row-span-2 @[20rem]:row-start-1"
            aria-label={`${bucket ? "Move" : "Sort"} ${row.title}`}
          >
            <ArrowRightLeft aria-hidden="true" />
            {bucket ? "Move" : "Sort"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-64"
          onCloseAutoFocus={(e) => {
            // After a move the row lives in another list: its new button
            // takes focus (see refocusMove), not this one.
            if (!moved.current) return;
            moved.current = false;
            e.preventDefault();
          }}
        >
          <DropdownMenuLabel className="text-xs font-normal text-sub">
            {bucket ? "Move to" : "Sort into"}
          </DropdownMenuLabel>
          {MOSCOW_BUCKETS.filter((b) => b !== bucket).map((b) => (
            <DropdownMenuItem key={b} onSelect={() => move(b)} className="gap-3">
              <InkArt drawing={BUCKET_ART[b]} still className="!h-9 !w-9 shrink-0" />
              <span className="flex min-w-0 flex-col">
                <span>{MOSCOW_LABEL[b]}</span>
                <span className="text-xs text-sub">{MOSCOW_MEANING[b]}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
