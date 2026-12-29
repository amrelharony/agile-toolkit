import { Fragment } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { AGREEMENT_ART } from "@/lib/ink/drawings/options/coaching-studio";
import { outlined } from "@/lib/ink/unpainted";
import type { CoachingAgreementStatus } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const ORDER: readonly CoachingAgreementStatus[] = ["draft", "agreed", "ended"];
const OTHER = Object.fromEntries(ORDER.map((s) => [s, outlined(AGREEMENT_ART[s])])) as Record<
  CoachingAgreementStatus,
  (typeof AGREEMENT_ART)[CoachingAgreementStatus]
>;

/**
 * An agreement's way from a draft to signed to put away, and where it is now.
 * Decorative: the sentence beside it says so.
 */
export function StatusStops({ status }: { status: CoachingAgreementStatus }) {
  return (
    <span className="flex shrink-0 items-center gap-1" aria-hidden="true" data-stops={status}>
      {ORDER.map((s, i) => (
        <Fragment key={s}>
          {i > 0 && <span className="w-3 border-t-2 border-sub" />}
          <InkArt
            drawing={s === status ? AGREEMENT_ART[s] : OTHER[s]}
            still
            prints
            className={cn("shrink-0", s === status ? "h-10 w-10" : "h-7 w-7")}
          />
        </Fragment>
      ))}
    </span>
  );
}
