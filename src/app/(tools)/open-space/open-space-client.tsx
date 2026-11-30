"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Open Space, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function OpenSpaceClient() {
  return (
    <ToolPageWrapper
      toolId="open-space"
      title="Open Space"
      description="A big group sets its own agenda in rooms and times, and keeps the notes."
    >
      <EmptyState icon={Hammer}>
        Open Space is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
