"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Management Kit, while it is being built (tools plan, phase 3). The stub keeps
 * the route, its guide and its drawing live; the tool's builder replaces it.
 */
export function ManagementKitClient() {
  return (
    <ToolPageWrapper
      toolId="management-kit"
      title="Management Kit"
      description="Who decides what, what drives each person, peer points and team values."
    >
      <EmptyState icon={Hammer}>
        Management Kit is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
