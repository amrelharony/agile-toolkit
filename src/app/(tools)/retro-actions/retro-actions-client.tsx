"use client";

import { useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { RetroActionsTracker, TOOL_ID } from "./tracker";

export function RetroActionsClient() {
  // The tool holds its example; the next step says it reads your own data while it shows.
  const [preview, setPreview] = useState(false);
  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Retro Actions"
      description="Every action the team agreed in a retro, with owner, due date and done — until it's really done — and how much of each retro's actions got done."
      category="Ceremonies"
      nextStep={{ preview }}
    >
      <RetroActionsTracker onPreviewChange={setPreview} />
    </ToolPageWrapper>
  );
}
