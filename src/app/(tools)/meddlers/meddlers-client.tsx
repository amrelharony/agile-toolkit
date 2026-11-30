"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Team Structure Game, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function MeddlersClient() {
  return (
    <ToolPageWrapper
      toolId="meddlers"
      title="Team Structure Game"
      description="Team structures played out against real challenges, then the move planned."
    >
      <EmptyState icon={Hammer}>
        Team Structure Game is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
