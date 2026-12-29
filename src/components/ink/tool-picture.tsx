"use client";

import { ToneIcon } from "@/components/ink/tone-icon";
import { ToolDrawing } from "@/components/ink/tool-drawing";
import { getSectionForTool } from "@/lib/constants/sections";
import type { ToolDefinition } from "@/lib/constants/tools";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { cn } from "@/lib/utils";

/**
 * What a link to a tool shows beside its name: the tool's own drawing, and its icon
 * on its section's wash until that arrives (or for good if it never does). 48 px
 * unless `className` says otherwise. Decorative: the name is the link's.
 */
export function ToolPicture({ tool, className }: { tool: ToolDefinition; className?: string }) {
  const Icon = tool.icon;
  return (
    <ToolDrawing toolId={tool.id} className={cn("h-12 w-12", className)}>
      <ToneIcon
        tone={SECTION_TONE[getSectionForTool(tool.id)?.id ?? ""] ?? "accent"}
        seedKey={tool.id}
        className="h-4/5 w-4/5 [&>span]:h-full [&>span]:w-full [&>span]:items-center [&>span]:justify-center"
      >
        <Icon className="h-[70%] w-[70%]" aria-hidden="true" />
      </ToneIcon>
    </ToolDrawing>
  );
}
