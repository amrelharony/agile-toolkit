"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Feedback Studio, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function FeedbackStudioClient() {
  return (
    <ToolPageWrapper
      toolId="feedback-studio"
      title="Feedback Studio"
      description="Feedback people can use, and upward or 360 rounds that save only totals."
    >
      <EmptyState icon={Hammer}>
        Feedback Studio is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
