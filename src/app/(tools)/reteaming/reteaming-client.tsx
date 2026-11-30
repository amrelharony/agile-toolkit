"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Reteaming, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function ReteamingClient() {
  return (
    <ToolPageWrapper
      toolId="reteaming"
      title="Reteaming"
      description="A team change planned: who moves, a checklist and how the teams settle."
    >
      <EmptyState icon={Hammer}>
        Reteaming is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
