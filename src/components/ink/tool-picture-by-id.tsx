"use client";

import { Wrench } from "lucide-react";
import { ToneIcon } from "@/components/ink/tone-icon";
import { ToolDrawing } from "@/components/ink/tool-drawing";
import { getSectionForTool } from "@/lib/constants/sections";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { cn } from "@/lib/utils";

/**
 * ToolPicture for a page that knows only the tool's id: the guests' pages, which would
 * load the whole list of tools with its 160 icons for the one they stand in for. A
 * plain spanner on the section's wash waits instead. Nothing for an id no section has.
 */
export function ToolPictureById({ toolId, className }: { toolId: string; className?: string }) {
  const section = getSectionForTool(toolId);
  if (!section) return null;
  return (
    <ToolDrawing toolId={toolId} className={cn("h-12 w-12", className)}>
      <ToneIcon
        tone={SECTION_TONE[section.id] ?? "accent"}
        seedKey={toolId}
        className="h-3/4 w-3/4"
      >
        <Wrench className="h-[55%] w-[55%]" aria-hidden="true" />
      </ToneIcon>
    </ToolDrawing>
  );
}
