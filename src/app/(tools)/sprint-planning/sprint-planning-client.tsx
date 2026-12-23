"use client";

import { useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SprintPlanning, TOOL_ID } from "./planning";

export function SprintPlanningClient() {
  // The tool holds its example; the next step says it reads your own data while it shows.
  const [preview, setPreview] = useState(false);
  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Sprint Planning"
      description="Plan the sprint in one pass: check capacity and velocity, write the goal, pull stories from the backlog, size them and commit."
      category="Sprint Planning & Estimation"
      nextStep={{ preview }}
    >
      <SprintPlanning onPreviewChange={setPreview} />
    </ToolPageWrapper>
  );
}
