"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Team Assessments, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function TeamAssessmentsClient() {
  return (
    <ToolPageWrapper
      toolId="team-assessments"
      title="Team Assessments"
      description="Short team checks on phones or paper, with totals only."
    >
      <EmptyState icon={Hammer}>
        Team Assessments is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
