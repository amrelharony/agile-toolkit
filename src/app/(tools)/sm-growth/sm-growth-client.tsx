"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Scrum Master Growth, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function SmGrowthClient() {
  return (
    <ToolPageWrapper
      toolId="sm-growth"
      title="Scrum Master Growth"
      description="Rate yourself, check how your Scrum runs and plan steps with evidence."
    >
      <EmptyState icon={Hammer}>
        Scrum Master Growth is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
