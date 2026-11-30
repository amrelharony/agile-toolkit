"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Team Types, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function TeamTopologiesClient() {
  return (
    <ToolPageWrapper
      toolId="team-topologies"
      title="Team Types"
      description="Your teams by type, how each pair works together, and each team's load."
    >
      <EmptyState icon={Hammer}>
        Team Types is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
