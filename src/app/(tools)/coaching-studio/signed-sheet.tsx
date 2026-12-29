"use client";

/**
 * The agreement as a sheet everybody in it signs: a line for each person, a
 * scrawl on it once they have ticked Agreed, and a seal when all of them have.
 * A scrawl is never a real signature or name. Decorative: the rows under it
 * say who is in it and hold the ticks.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { draftCurve, nib, type Point } from "@/lib/ink/draft";
import { AGREED_SEAL } from "@/lib/ink/drawings/options/coaching-studio-agreement";
import { mulberry32, seedFrom } from "@/lib/ink/rng";
import type { CoachingAgreementParty } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const WRITING = ["M2 5C60 3.6 150 5.6 238 4.4", "M2 16C50 17 130 15 196 16.2"].map((d, i) =>
  nib(d, 2.2, i + 3)
);

/** Somebody's scrawl on a line 72 across: always the same for the same person. */
export function scrawl(name: string): string {
  const rand = mulberry32(seedFrom(name.toLowerCase()) + 7);
  const points: Point[] = [[5, 13]];
  const loops = 4 + Math.floor(rand() * 5);
  const long = 40 + rand() * 18;
  // One or two letters stand tall, the rest runs out flat.
  const tall = 1 + 2 * Math.floor(rand() * 2);
  for (let i = 1; i <= loops; i++) {
    const x = 5 + (i * long) / loops + (rand() - 0.5) * 6;
    points.push([x, i % 2 ? (i <= tall ? 1 : 7) + rand() * 4 : 13 + rand() * 6]);
  }
  return draftCurve([...points, [long + 11, 9 + rand() * 6]], 1.6 + rand());
}

function Line({ party }: { party: CoachingAgreementParty }) {
  const name = party.name ?? "";
  const d = useMemo(() => scrawl(name), [name]);
  const agreed = Boolean(party.agreedAt);
  return (
    <span
      className="flex min-w-0 flex-1 basis-24 items-end gap-1.5"
      data-signed={agreed ? "yes" : "no"}
    >
      <PersonBadge name={name} className="h-8 w-8" />
      <span className="relative mb-0.5 h-6 min-w-0 flex-1 border-b-2 border-sub">
        {agreed && (
          <svg
            viewBox="0 0 72 22"
            className="absolute bottom-0 left-0 h-[22px] w-[72px] max-w-full overflow-visible"
            focusable="false"
          >
            <path className="ink-rule ink-tone-accent2" d={d} strokeWidth={1.9} />
          </svg>
        )}
      </span>
    </span>
  );
}

export function SignedSheet({ parties }: { parties: readonly CoachingAgreementParty[] }) {
  if (parties.length === 0) return null;
  // The seal's place is kept, so the last tick doesn't push the rows down under the finger.
  const several = parties.length > 1;
  const all = several && parties.every((p) => p.agreedAt);
  return (
    <div
      className={cn("ink-box relative mx-auto w-full max-w-md px-4 pb-4 pt-4", several && "mb-5")}
      aria-hidden="true"
      data-sheet=""
    >
      <svg
        viewBox="0 0 240 20"
        preserveAspectRatio="xMinYMid meet"
        className="h-5 w-3/4"
        focusable="false"
      >
        {WRITING.map((d) => (
          <path key={d} className="ink-fill-sub" d={d} />
        ))}
      </svg>
      <span className={cn("mt-3 flex flex-wrap gap-x-4 gap-y-3", several && "pr-12")}>
        {parties.map((p) => (
          <Line key={p.role} party={p} />
        ))}
      </span>
      {all && (
        <InkArt
          drawing={AGREED_SEAL}
          still
          rich
          prints
          className="absolute -bottom-4 right-2 h-14 w-14"
        />
      )}
    </div>
  );
}
