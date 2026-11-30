"use client";

import type { ReactNode } from "react";
import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Scrum Guide & Patterns, while it is being built (tools plan, phase 3). The
 * stub keeps the route, its guide and its drawing live; the tool's builder
 * replaces it. `reader` is the server-rendered Scrum Guide reader the page will
 * pass (null until the reader is built).
 */
export function ScrumGuideClient({ reader }: { reader: ReactNode }) {
  return (
    <ToolPageWrapper
      toolId="scrum-guide"
      title="Scrum Guide & Patterns"
      description="The 2020 Scrum Guide to read, and Scrum patterns to try."
    >
      {reader}
      <EmptyState icon={Hammer}>
        Scrum Guide & Patterns is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
