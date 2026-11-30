"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Flow Games, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function FlowGamesClient() {
  return (
    <ToolPageWrapper
      toolId="flow-games"
      title="Flow Games"
      description="Quick team games with round timers and charts of what changed."
    >
      <EmptyState icon={Hammer}>
        Flow Games is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
