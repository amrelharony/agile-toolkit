"use client";

import { useEffect, useMemo, useState } from "react";
import { ToolPicture } from "@/components/ink/tool-picture";
import Link from "@/components/motion/transition-link";
import { ArrowRight } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { AmrBeside } from "@/components/shared/amr-still";
import { getToolByPath } from "@/lib/constants/tools";
import { AMR_NEXT_STEP } from "@/lib/mascot/pictures/next-step";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { getNextStepRule, type NextStep, type NextStepRule } from "@/lib/tools/next-steps";
import type { NextStepPage } from "./next-step-page";

const NO_SLICES = {};
const noSlices = () => NO_SLICES;

/**
 * The steps a tool's rule gives for the current workspace, with the page's
 * own data (`NextStepPage.data`) when the page hands it over; [] without a
 * rule, and while a rule's own model is still loading (`lazyRule`), which
 * this starts.
 */
export function useNextSteps(toolId: string, page?: unknown): NextStep[] {
  const rule: NextStepRule<object> | undefined = getNextStepRule(toolId);
  const waiting = Boolean(rule?.load) && !rule?.ready?.();
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (!waiting || !rule?.load) return;
    let live = true;
    rule.load().then(
      () => {
        if (live) setLoaded((n) => n + 1);
      },
      // No model, no step: the card stays away.
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [rule, waiting]);
  const slices = useWorkspaceStore(useShallow(rule?.select ?? noSlices));
  return useMemo(
    () => (rule && !waiting ? rule.steps(slices, page) : []),
    [rule, slices, page, waiting]
  );
}

/**
 * "Next step" under a tool: the first step its rule gives, as one card
 * with a link. Renders nothing for tools without a rule or when no step
 * applies, and nothing until the workspace has loaded from storage (the
 * server render has an empty workspace, so a step would flash in and out).
 *
 * `page` is what the tool's page shows beyond the workspace (`NextStepPage`).
 * Its own data goes to the rule. While it shows an example held in its own
 * state, which no rule reads, the card says its step is for the person's
 * own data, so the step never reads as a claim about the example beside it.
 *
 * The tool it leads to is drawn beside the button.
 */
export function NextStepCard({ toolId, page }: { toolId: string; page?: NextStepPage }) {
  const hydrated = useWorkspaceHydrated();
  const [step] = useNextSteps(toolId, page?.data);
  if (!hydrated || !step) return null;
  const preview = page?.preview === true;
  const leadsTo = getToolByPath(step.href.split(/[?#]/)[0]);

  return (
    <aside
      data-chrome="next-step"
      aria-labelledby={`next-step-${step.id}`}
      className="mt-8 flex flex-col gap-3 rounded-lg border border-accent/30 bg-accent/5 p-4 sm:flex-row sm:items-center"
    >
      <AmrBeside picture={AMR_NEXT_STEP} aside className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-accent">
          {preview ? "Next step for your own data" : "Next step"}
        </p>
        <h2 id={`next-step-${step.id}`} className="mt-0.5 text-sm font-semibold text-text">
          {step.label}
        </h2>
        {step.detail && <p className="mt-0.5 text-sm text-sub">{step.detail}</p>}
        {preview && (
          <p className="mt-0.5 text-sm text-sub">
            This step reads what you&apos;ve saved, not the example.
          </p>
        )}
      </AmrBeside>
      <div className="flex shrink-0 items-center gap-3 self-start sm:self-center">
        {leadsTo && <ToolPicture tool={leadsTo} className="-my-1 h-14 w-14" />}
        <Link
          href={step.href}
          className="inline-flex min-h-9 shrink-0 items-center pointer-coarse:min-h-11 gap-1.5 rounded-md border border-accent/40 bg-card px-3 text-sm font-medium text-accent transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Go<span className="sr-only">: {step.label}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}
