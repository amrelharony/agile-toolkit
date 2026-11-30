"use client";

import { Hammer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";

/**
 * Quiz, while it is being built (tools plan, phase 3). The stub keeps the
 * route, its guide and its drawing live; the tool's builder replaces it.
 */
export function QuizClient() {
  return (
    <ToolPageWrapper
      toolId="quiz"
      title="Quiz"
      description="Scrum questions to practise, and live quizzes on the team's phones."
    >
      <EmptyState icon={Hammer}>
        Quiz is being built. How this works, above, says what it will do.
      </EmptyState>
    </ToolPageWrapper>
  );
}
