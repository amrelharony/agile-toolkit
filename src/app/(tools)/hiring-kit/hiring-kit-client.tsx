"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Hiring Kit, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function HiringKitClient() {
  return (
    <ToolPageWrapper
      toolId="hiring-kit"
      title="Hiring Kit"
      description="Structured interviews: competencies, questions, scorecards and a debrief."
    >
      <EmptyState icon={Hammer}>
        Hiring Kit is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
