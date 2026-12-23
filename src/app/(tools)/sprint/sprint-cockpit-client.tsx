"use client";

import { useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SprintCockpit, TOOL_ID } from "./cockpit";

export function SprintCockpitClient() {
  // The tool holds its example; the next step says it reads your own data while it shows.
  const [preview, setPreview] = useState(false);
  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Sprint Cockpit"
      description="Your current sprint on one page: where it stands, each ceremony, the burndown from the sprint board, open blockers, and closing it with carry-over."
      category="Metrics & Dashboards"
      nextStep={{ preview }}
    >
      <SprintCockpit onPreviewChange={setPreview} />
    </ToolPageWrapper>
  );
}
