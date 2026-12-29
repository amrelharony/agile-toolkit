"use client";

/**
 * "Which method?" — one line per prioritization method on when to pick it,
 * linking to its tool. Built from the framework registry's `pickWhen`.
 */

import Link from "@/components/motion/transition-link";
import { Compass } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { SectionCard } from "@/components/shared/section-card";
import {
  CALLED_OUT,
  FOUR_BUCKETS,
  FOUR_PANES,
  ICE_CUBE,
  MONEY_RUNS_OUT,
  SHORT_JOB_FIRST,
  TWO_FACES,
} from "@/lib/ink/drawings/options/prioritizer";
import type { InkDrawing } from "@/lib/ink/types";
import { FRAMEWORKS } from "@/lib/prioritization/frameworks";
import type { MethodId } from "@/lib/prioritization/methods";

type HubMethod = Exclude<MethodId, "eisenhower">;

/** What each method looks at when it ranks. */
const METHOD_ART: Readonly<Record<HubMethod, InkDrawing>> = {
  moscow: FOUR_BUCKETS,
  wsjf: SHORT_JOB_FIRST,
  rice: CALLED_OUT,
  "value-effort": FOUR_PANES,
  ice: ICE_CUBE,
  kano: TWO_FACES,
  "cost-of-delay": MONEY_RUNS_OUT,
};

export function WhichMethod() {
  return (
    <SectionCard
      title="Which method?"
      icon={Compass}
      titleSize="sm"
      className="print:break-inside-avoid"
    >
      <div className="@container">
        <ul className="grid gap-x-6 gap-y-3 text-sm @[44rem]:grid-cols-2">
          {FRAMEWORKS.map((f) => (
            <li key={f.id} className="flex items-center gap-3">
              <InkArt
                drawing={METHOD_ART[f.framework as HubMethod]}
                still
                rich
                className="h-12 w-12 shrink-0"
              />
              <span className="min-w-0">
                <Link
                  href={f.path}
                  className="font-medium text-accent underline-offset-2 hover:underline"
                >
                  {f.label}
                </Link>
                <span className="text-sub">: pick it when {f.pickWhen}.</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs text-sub">
        Scores you add in these tools from the backlog link back here.
      </p>
    </SectionCard>
  );
}
