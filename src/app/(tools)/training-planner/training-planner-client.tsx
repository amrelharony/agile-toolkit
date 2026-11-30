"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Training Planner, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function TrainingPlannerClient() {
  return (
    <ToolPageWrapper
      toolId="training-planner"
      title="Training Planner"
      description="Training planned in the 4Cs, each part timed and run on a step timer."
    >
      <EmptyState icon={Hammer}>
        Training Planner is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
