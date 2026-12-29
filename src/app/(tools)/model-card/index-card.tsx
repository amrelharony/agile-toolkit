/**
 * What makes a saved card an index card: the rings it hangs on, and its sections
 * in ruled rows with a drawing each. A section left empty keeps its place as a
 * dashed ring, so a thin card shows. Drawings only: the words are the card's.
 */

import { InkArt } from "@/components/ink/ink-art";
import { EVALUATION, LICENCE, LIMITS, TRAINING, USE } from "@/lib/ink/drawings/options/model-card";
import type { InkDrawing } from "@/lib/ink/types";
import type { ModelCard } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

type Section = "intendedUse" | "trainingData" | "evaluation" | "limitations" | "license";

const SECTIONS: readonly { field: Section; label: string; art: InkDrawing }[] = [
  { field: "intendedUse", label: "Use:", art: USE },
  { field: "trainingData", label: "Training data:", art: TRAINING },
  { field: "evaluation", label: "Eval:", art: EVALUATION },
  { field: "limitations", label: "Limits:", art: LIMITS },
  { field: "license", label: "License:", art: LICENCE },
];

/** Out of the hole, over the card's top edge and down behind it. */
const RING = "M12 25C5.4 21 4.6 4 12.4 3.6C18.4 3.4 19.4 9 18.6 14";

/** Two punched holes, and the wire rings through them the card hangs on. */
export function CardRings() {
  return (
    <>
      {["left-6", "right-6"].map((side) => (
        <svg
          key={side}
          viewBox="0 0 24 32"
          className={cn(
            // Off on paper: a card that starts a sheet left its rings on the one before.
            "pointer-events-none absolute -top-3.5 h-8 w-6 print:hidden",
            side
          )}
          aria-hidden="true"
          focusable="false"
        >
          <circle cx={12.6} cy={25} r={4.6} fill="var(--text)" />
          <path d={RING} fill="none" stroke="var(--text)" strokeWidth={5} strokeLinecap="round" />
          <path d={RING} fill="none" stroke="var(--card)" strokeWidth={2} strokeLinecap="round" />
        </svg>
      ))}
    </>
  );
}

export function CardSections({ card }: { card: ModelCard }) {
  const empty = SECTIONS.filter(({ field }) => !card[field]);
  const filled = SECTIONS.filter(({ field }) => card[field]);
  return (
    <div className="@container">
      <div className="grid gap-x-6 @xl:grid-cols-2">
        {filled.map(({ field, label, art }) => (
          <div key={field} className="flex items-center gap-3 border-t border-rule py-2">
            <InkArt drawing={art} still prints className="h-9 w-9 shrink-0" />
            <p className="min-w-0 text-xs text-sub [overflow-wrap:anywhere]">
              <span className="font-semibold text-text">{label}</span> {card[field]}
            </p>
          </div>
        ))}
        {empty.length > 0 && (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 border-t border-rule py-2",
              filled.length % 2 === 0 && "@xl:col-span-2"
            )}
            aria-hidden="true"
            data-empty={empty.length}
          >
            {empty.map(({ field, art }) => (
              <span
                key={field}
                className="flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-dashed border-sub"
              >
                <InkArt drawing={art} still prints className="h-6 w-6 opacity-60" />
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
