"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Coaching Studio, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function CoachingStudioClient() {
  return (
    <ToolPageWrapper
      toolId="coaching-studio"
      title="Coaching Studio"
      description="Coaching sessions, agreements, practice talks and your own stances."
    >
      <EmptyState icon={Hammer}>
        Coaching Studio is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
