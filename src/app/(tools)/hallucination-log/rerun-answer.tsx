"use client";

/**
 * The answer Reproduce got, shown under the wrong one it would otherwise
 * have replaced. The pasted answer is the evidence of the incident, so it
 * stays until the person says to use this one instead.
 */

import { Balloon } from "@/components/ink/balloon";
import { Button } from "@/components/ui/button";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import { nib } from "@/lib/ink/draft";
import { RIGHT, WOBBLY } from "@/lib/ink/drawings/options/hallucination-log";
import type { HallucinationRerun } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { formatDate } from "@/lib/utils/formatters";

type RerunResult = NonNullable<HallucinationRerun["result"]>;

const RESULTS: (ToggleOption<RerunResult> & { label: string })[] = [
  { value: "still-wrong", label: "Still wrong", art: WOBBLY },
  { value: "right-this-time", label: "Right this time", art: RIGHT },
];

const short = (text: string, max: number) => (text.length > max ? `${cutText(text, max)}…` : text);

/** What the person said about a rerun, for the log and the CSV; "" when they didn't. */
export const rerunResultText = (rerun: HallucinationRerun | undefined) =>
  RESULTS.find((r) => r.value === rerun?.result)?.label ?? "";

/** The rerun being logged, with the choices about it. */
export function RerunAnswer({
  rerun,
  onResult,
  onUse,
}: {
  rerun: HallucinationRerun;
  onResult: (result: RerunResult) => void;
  onUse: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Rerun"
      className="mt-2 rounded-md border border-border bg-surface-deep p-3 text-sm"
    >
      <Balloon tail="right">
        <p className="text-text [overflow-wrap:anywhere]">
          Rerun{rerun.model ? ` with ${rerun.model}` : ""}: “{short(rerun.text, 600)}”
        </p>
      </Balloon>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <ToggleGroup
          label="Is the rerun still wrong?"
          size="sm"
          options={RESULTS}
          value={rerun.result ?? null}
          onValueChange={onResult}
        />
        <Button type="button" size="sm" variant="outline" onClick={onUse}>
          Use this answer instead
        </Button>
      </div>
      <p className="mt-2 text-xs text-sub">
        Both answers are saved. The rerun had only your input, without your assistant&apos;s own
        instructions and sources, so a right answer here doesn&apos;t show that the problem is
        fixed.
      </p>
    </div>
  );
}

/** From the first answer round to the second. */
const AGAIN = nib("M19 1.6Q4.4 3.6 5.4 14.6Q7 24.8 21.4 24", 2.4, 3);
const AGAIN_HEAD = nib("M15.4 18.6L22.2 24.2L15 29.2", 2.2, 5);

/** A saved rerun, under the answer in the log. */
export function SavedRerun({ rerun }: { rerun: HallucinationRerun }) {
  const result = rerunResultText(rerun);
  return (
    <div className="relative pl-7">
      <svg
        viewBox="0 0 26 32"
        className="absolute -top-2 left-0 h-8 w-[1.625rem]"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-fill-ink" d={AGAIN} />
        <path className="ink-fill-ink" d={AGAIN_HEAD} />
      </svg>
      <Balloon tail="right" className="px-3 py-2">
        <p className="text-xs text-sub [overflow-wrap:anywhere]">
          <span className="text-text">
            Rerun {formatDate(rerun.at)}
            {rerun.model ? `, ${rerun.model}` : ""}
            {result ? ` (${result.toLowerCase()})` : ""}:
          </span>{" "}
          {short(rerun.text, 200)}
        </p>
      </Balloon>
    </div>
  );
}
