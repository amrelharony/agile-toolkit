"use client";

/**
 * One method's cell in the items table, edited in place: the method's
 * result ("8.00", "Must have", "Not scored") and a button that opens the
 * method's own inputs right there (a popover anchored to the cell).
 *
 * The inputs are the method registry's (MethodInputs: Fibonacci scale
 * pickers to 20 for WSJF with "Custom" for an off-scale value the item
 * already holds, RICE's reach with its period, impact and confidence with
 * their meanings, Value/Effort's two scales). Nothing is filled in that the
 * item doesn't hold, read as its cell reads it (with what a link made
 * before Phase 7 still holds: the workspace's method `rows`), so a Save
 * left as it opened changes nothing; Enter saves, Escape cancels, and
 * focus goes back to the button. A method left blank saves as Not scored
 * ("Clear all").
 *
 * The popover is one per cell, and only the one opened renders its form,
 * so the items table's desktop rows and phone cards (both in the DOM) never
 * hold two copies of a draft.
 */

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { MethodInputs, type MethodInputArt } from "@/components/prioritization/method-inputs";
import { BUCKET_ART } from "@/components/prioritization/moscow-art";
import type { BacklogItem, PrioritizationItem, ReachPeriod } from "@/lib/stores/workspace-types";
import { editedInputs } from "@/lib/prioritization/edited-inputs";
import { method, type MethodScore, type Values } from "@/lib/prioritization/methods";
import { cn } from "@/lib/utils";
import {
  HUB_INPUTS,
  customScores,
  heldScores,
  scoreDraft,
  validateScores,
  type HubMethodId,
} from "../hub-form";
import { itemName, methodText } from "../method-text";

/** The buckets as the MoSCoW tool draws them. */
const BUCKET_TILES: Readonly<Record<string, MethodInputArt>> = {
  bucket: { options: BUCKET_ART, optionsClassName: "grid grid-cols-2 gap-2 [&>*]:min-w-0" },
};

/** What each editor adds under the inputs. */
const NOTE: Partial<Record<HubMethodId, string>> = {
  wsjf: "Business value is the item's one value field: Value/Effort's value too.",
  "value-effort":
    "Value is the item's one value field: WSJF's business value too. Clear all unplaces the item and keeps the value WSJF uses.",
};

export function MethodCell({
  item,
  rows,
  methodId,
  result,
  period,
  atEnd = false,
  onSave,
  triggerRef,
}: {
  item: BacklogItem;
  /** The workspace's method rows (links made before Phase 7 read through them). */
  rows: readonly PrioritizationItem[];
  methodId: HubMethodId;
  result: MethodScore;
  /** The reach period a new RICE score starts at (the last one picked). */
  period?: ReachPeriod;
  /** On a phone's card the values end on one line, beside their pencils. */
  atEnd?: boolean;
  onSave: (values: Values) => void;
  /** The edit button, for focus after "Add item". */
  triggerRef?: (el: HTMLButtonElement | null) => void;
}) {
  const m = method(methodId);
  const [open, setOpen] = useState(false);
  const text = methodText(methodId, result);
  const name = itemName(item.name);
  const unscored = result.sortKey === null;
  // "Big Bets (value 8, effort 9)": the word on one line, its numbers under it.
  const [word, numbers] = text.split(/ \((.*)\)$/);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <span className={cn("inline-flex flex-col gap-0.5", atEnd ? "items-end" : "items-start")}>
        <PopoverTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Edit ${m.label} for ${name} (${text})`}
            className={cn(
              "h-auto md-fine:h-auto min-h-8 justify-start gap-1.5 whitespace-normal px-2 py-1",
              atEnd ? "text-right" : "text-left",
              unscored ? "text-xs text-sub" : "font-data text-sm text-text"
            )}
          >
            {!unscored && numbers && methodId === "value-effort" ? (
              <span className="whitespace-nowrap">
                {word}
                <span className="block font-sans text-xs text-sub">{numbers}</span>
              </span>
            ) : (
              <span>{text}</span>
            )}
            <Pencil className="h-3 w-3 shrink-0 opacity-60 print:hidden" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        {result.warnings.length > 0 && (
          <span className="px-2 text-xs text-warning">{result.warnings.join(" ")}</span>
        )}
      </span>
      <PopoverContent
        align="start"
        className="w-[min(28rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)]"
        aria-label={`${m.label} for ${name}`}
      >
        {open && (
          <ScoreForm
            item={item}
            rows={rows}
            methodId={methodId}
            period={period}
            onSave={(values) => {
              onSave(values);
              setOpen(false);
            }}
            onCancel={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function ScoreForm({
  item,
  rows,
  methodId,
  period,
  onSave,
  onCancel,
}: {
  item: BacklogItem;
  rows: readonly PrioritizationItem[];
  methodId: HubMethodId;
  period?: ReachPeriod;
  onSave: (values: Values) => void;
  onCancel: () => void;
}) {
  const m = method(methodId);
  const held = heldScores(methodId, item, rows);
  const [firstPeriod] = useState(period);
  const now = scoreDraft(methodId, item, firstPeriod, rows);
  const [opened] = useState(now);
  const form = useItemForm<Values, Values, string>({
    initial: opened,
    // What the item holds may stay as it is (an off-scale value is "Custom").
    validate: (d) => validateScores(methodId, d, held),
    // The whole draft goes to the save: a blanked input is a clear. An input
    // nobody touched here goes as it reads now, not as it did when this
    // opened: another tab may have saved it since.
    onSave: (_values, draft) => onSave(editedInputs(now, opened, draft)),
    resetOnSave: false,
  });
  const clearAll = () => {
    const blank: Values = {};
    for (const key of HUB_INPUTS[methodId]) if (key !== "reachPeriod") blank[key] = undefined;
    form.update(blank);
  };
  const note = NOTE[methodId];
  return (
    <ItemForm
      form={form}
      submitLabel="Save"
      onCancel={onCancel}
      footer={
        <Button type="button" variant="ghost" onClick={clearAll}>
          Clear all
        </Button>
      }
    >
      <p className="text-sm font-medium text-text">
        {m.label}: {itemName(item.name, 60)}
      </p>
      <MethodInputs
        method={m}
        draft={form.draft}
        update={form.update}
        errors={form.errors}
        custom={customScores(methodId, held)}
        only={HUB_INPUTS[methodId]}
        size="sm"
        // Blank everywhere is a valid save (Not scored), so no input is
        // marked required; a partial score still shows its errors.
        requiredCue={false}
        art={methodId === "moscow" ? BUCKET_TILES : undefined}
      />
      {note && <p className="text-xs text-sub">{note}</p>}
    </ItemForm>
  );
}
