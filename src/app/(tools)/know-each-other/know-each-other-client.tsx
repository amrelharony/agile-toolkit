"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Know Each Other, while it is being built (tools plan, phase 3). The stub
 * keeps the route, its guide and its drawing live; the tool's builder replaces
 * it.
 */
export function KnowEachOtherClient() {
  return (
    <ToolPageWrapper
      toolId="know-each-other"
      title="Know Each Other"
      description="User manuals, personal maps, a Johari window and a guess-the-teammate game."
    >
      <EmptyState icon={Hammer}>
        Know Each Other is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
