import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { personPaint } from "@/components/ink/person-badge";
import { portraitOf } from "@/lib/ink/drawings/options/persona-library";
import { seedFrom } from "@/lib/ink/rng";
import { PIGMENT_VAR } from "@/lib/ink/types";
import { initialOf } from "@/lib/personas/model";

/**
 * A persona's picture, taped to its card: a drawn figure without a face and the name's
 * first letter. Never a photo, and the same figure for as long as the persona lives.
 */
export function PersonaPortrait({ id, name }: { id: string; name: string }) {
  const paint = personPaint(name);
  const seed = seedFrom(id);
  return (
    <span
      aria-hidden="true"
      data-portrait=""
      className="taped flex w-[4.75rem] shrink-0 flex-col items-center rounded-[3px] border-[1.75px] border-text bg-card p-1 pb-0.5"
      style={{ rotate: `${(seed % 5) - 2}deg`, "--mark": PIGMENT_VAR[paint] } as CSSProperties}
    >
      <span className="relative flex w-full justify-center overflow-hidden rounded-[2px] border border-sub pt-1">
        <span
          className="ink-tint absolute inset-0 opacity-20"
          style={{ backgroundColor: PIGMENT_VAR[paint] }}
        />
        <InkArt
          drawing={portraitOf(seed, paint)}
          still
          prints
          className="relative -mb-0.5 h-14 w-14"
        />
      </span>
      <span className="font-display text-base font-semibold leading-6 text-text">
        {initialOf(name)}
      </span>
    </span>
  );
}
