"use client";

/**
 * The catalog's checks as cards, grouped by family in the order given:
 * each with its picture (the tool's own, by `art`), its name, what it is
 * about, when to use it, how long it takes, any line the tool adds (the ways
 * it runs, "Just you") and its credit line, and a "Use {name}" button, whose
 * name is unique on the page. The
 * check in use says "In use" in words and with a heavier border, so it
 * stands out in high contrast too.
 *
 * While a live round is open the tool passes `disabledReason` (usually
 * LIVE_PICKER_REASON): every button is disabled and the reason shows once,
 * so the room's check can't change under it.
 *
 * `useLoadedInstruments` (loading the checks a tool lists) and
 * LIVE_PICKER_REASON live in `use-loaded-instruments.ts`, re-exported here:
 * a page that needs only those imports that module, not the picker's cards.
 */

import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

export {
  LIVE_PICKER_REASON,
  useLoadedInstruments,
  type LoadedInstruments,
} from "./use-loaded-instruments";

export interface InstrumentPickerProps {
  instruments: readonly AssessmentInstrument[];
  /** The check in use, by id. */
  value: string | null;
  onPick: (id: string) => void;
  /** Why no other check can be picked now; every button is disabled while it is set. */
  disabledReason?: string | null;
  /** The tool's own line on a card (the ways it runs, "Just you"). */
  details?: (instrument: AssessmentInstrument) => ReactNode;
  /** A check's picture, if the tool has one for it. */
  art?: (instrument: AssessmentInstrument) => InkDrawing | undefined;
  /** The group's name; default "Choose a check". */
  label?: string;
  className?: string;
}

/** The instruments grouped by family, in first-appearance order. */
function byFamily(
  instruments: readonly AssessmentInstrument[]
): { family: string; items: AssessmentInstrument[] }[] {
  const out: { family: string; items: AssessmentInstrument[] }[] = [];
  for (const inst of instruments) {
    const group = out.find((g) => g.family === inst.family);
    if (group) group.items.push(inst);
    else out.push({ family: inst.family, items: [inst] });
  }
  return out;
}

/**
 * Which families of one check have a row to themselves: those next to each other
 * share one, two by two, so a card is never beside a hole.
 */
export function aloneOnRow(sizes: readonly number[]): boolean[] {
  let half = false;
  return sizes.map((n, i) => {
    if (n > 1) {
      half = false;
      return true;
    }
    half = !half;
    return half && sizes[i + 1] !== 1;
  });
}

export function InstrumentPicker({
  instruments,
  value,
  onPick,
  disabledReason = null,
  details,
  art,
  label = "Choose a check",
  className,
}: InstrumentPickerProps) {
  const id = useId();
  const reasonId = `${id}-reason`;
  const groups = byFamily(instruments);
  const alone = aloneOnRow(groups.map((g) => g.items.length));
  return (
    <div role="group" aria-label={label} className={cn("@container min-w-0 space-y-4", className)}>
      {disabledReason && (
        <p id={reasonId} className="text-sm text-sub">
          {disabledReason}
        </p>
      )}
      <div className="grid min-w-0 gap-x-3 gap-y-4 @[34rem]:grid-cols-2">
        {groups.map((g, gi) => {
          const familyId = `${id}-family-${gi}`;
          return (
            <div
              key={g.family}
              className={cn("flex min-w-0 flex-col gap-2", alone[gi] && "@[34rem]:col-span-2")}
            >
              <p
                id={familyId}
                className="text-xs font-semibold uppercase tracking-wide text-sub print:break-after-avoid"
              >
                {g.family}
              </p>
              <ul
                aria-labelledby={familyId}
                className={cn(
                  "grid min-w-0 flex-1 gap-3",
                  // The last of an odd number is as wide as the row.
                  g.items.length > 1 &&
                    "@[34rem]:grid-cols-2 @[34rem]:[&>li:last-child:nth-child(odd)]:col-span-2"
                )}
              >
                {g.items.map((inst) => {
                  const inUse = inst.id === value;
                  const picture = art?.(inst);
                  return (
                    <li
                      key={inst.id}
                      data-instrument={inst.id}
                      className={cn(
                        "flex min-w-0 flex-col gap-2 rounded-lg bg-card p-3",
                        inUse ? "border-2 border-accent" : "border border-border"
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        {picture && (
                          <ChoicePicture drawing={picture} chosen={inUse} className="h-14 w-14" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="min-w-0 break-words text-sm font-semibold text-text">
                            {inst.name}
                            {inUse && (
                              <span className="ml-2 text-xs font-medium text-accent">In use</span>
                            )}
                          </p>
                          <p className="min-w-0 break-words text-sm text-sub">{inst.about}</p>
                        </div>
                      </div>
                      <p className="min-w-0 break-words text-xs text-sub">
                        <span className="font-medium text-text">When to use it:</span>{" "}
                        {inst.useWhen}
                      </p>
                      {inst.time && <p className="text-xs text-sub">About {inst.time}</p>}
                      {details?.(inst)}
                      <SectionCreditLine credit={inst.credit} />
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={inUse ? "toolkit" : "outline"}
                          className="gap-1.5 pointer-coarse:min-h-11"
                          aria-pressed={inUse}
                          disabled={Boolean(disabledReason)}
                          aria-describedby={disabledReason ? reasonId : undefined}
                          onClick={() => onPick(inst.id)}
                        >
                          {inUse && <Check className="h-4 w-4" aria-hidden="true" />}
                          Use {inst.name}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
