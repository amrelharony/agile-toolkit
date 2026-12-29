/**
 * Where a version stands, drawn: the three steps to production beside its
 * status word, and its knot on the trunk that joins a prompt's versions. Only
 * the word is read out; the drawings say the same.
 */

import { Eye, Pencil, Rocket } from "lucide-react";
import { InkCircle, StepLink, StepMark } from "@/components/ink/ink-circle";
import type { PromptVersion } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

type Status = PromptVersion["status"];

const STEPS = [
  { status: "draft", icon: Pencil, paint: "tool", ink: "text-text" },
  { status: "review", icon: Eye, paint: "warning", ink: "text-warning" },
  { status: "production", icon: Rocket, paint: "success", ink: "text-success" },
] as const;

/** How far along the trail a status is. One this page doesn't know counts as a draft. */
export const stepOf = (status: Status) =>
  Math.max(
    0,
    STEPS.findIndex((s) => s.status === status)
  );

export function StatusTrail({ status }: { status: Status }) {
  if (status === "deprecated")
    return <span className="ink-stamp text-sub line-through">{status}</span>;
  const at = stepOf(status);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        {STEPS.map(({ status: step, icon: Icon, paint }, i) => (
          <span key={step} className="contents">
            {i > 0 && <StepLink done={i <= at} className="w-4 flex-none" />}
            {i === at ? (
              <InkCircle seed={i + 1} paint={paint}>
                <Icon className="h-3.5 w-3.5" />
              </InkCircle>
            ) : (
              <StepMark state={i < at ? "done" : "next"} seed={i + 1} className="h-6 w-6">
                <Icon className="h-3 w-3" />
              </StepMark>
            )}
          </span>
        ))}
      </span>
      <span className={cn("text-xs font-semibold", STEPS[at].ink)}>{status}</span>
    </span>
  );
}

const KNOT: Record<string, string> = {
  production: "border-text bg-success",
  review: "border-text bg-warning",
  draft: "border-text bg-card",
  deprecated: "border-sub bg-card",
};

/** The knot of one version, and its stretch of the trunk: from the newest version's to the oldest's. */
export function VersionTrunk({
  status,
  newest,
  oldest,
  first,
}: {
  status: Status;
  newest: boolean;
  oldest: boolean;
  /** The first of the whole list stands without the space above it. */
  first: boolean;
}) {
  // The middle of the card's first row, under the space above the card.
  const at = first ? "1.625rem" : newest ? "3.125rem" : "2.375rem";
  const line = "absolute left-[0.5625rem] border-l-2 border-text md:left-[0.8125rem]";
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-7 md:w-9">
      {!newest && <span data-trunk="" className={line} style={{ top: 0, height: at }} />}
      {!oldest && <span data-trunk="" className={line} style={{ top: at, bottom: 0 }} />}
      <span
        className="absolute left-4 right-0 border-t-2 border-text"
        style={{ top: `calc(${at} - 1px)` }}
      />
      <span
        className={cn(
          "absolute left-0 flex h-5 w-5 items-center justify-center rounded-full border-2 [print-color-adjust:exact] md:left-1",
          KNOT[status] ?? KNOT.draft
        )}
        style={{ top: `calc(${at} - 0.625rem)` }}
      >
        {status === "deprecated" && (
          <svg viewBox="0 0 12 12" className="h-3 w-3" focusable="false">
            <path
              className="ink-rule ink-tone-sub"
              d="M2.4 2.2L9.8 9.8M9.6 2.4L2.2 9.6"
              strokeWidth={2}
            />
          </svg>
        )}
      </span>
    </span>
  );
}
