"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Community of Practice Kit, while it is being built (tools plan, phase 3). The
 * stub keeps the route, its guide and its drawing live; the tool's builder
 * replaces it.
 */
export function CommunityOfPracticeClient() {
  return (
    <ToolPageWrapper
      toolId="community-of-practice"
      title="Community of Practice Kit"
      description="A guild's charter, members, topic backlog, sessions and pulse."
    >
      <EmptyState icon={Hammer}>
        Community of Practice Kit is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
