"use client";

import type { ReactNode } from "react";
import { SECTION_TOOL_ART } from "@/lib/ink/drawings/by-section";
import { getSectionForTool } from "@/lib/constants/sections";
import { LazyDrawing } from "./lazy-drawing";

interface ToolDrawingProps {
  toolId: string;
  /** The box, which is the same size before and after the drawing arrives. */
  className?: string;
  /** Shown until then, and for good if it never does: the tool's icon. */
  children: ReactNode;
}

/**
 * A tool's own drawing on a card that links to it (DNA-SPEC §9), the one its
 * page wears in the header. A section's drawings come together (LazyDrawing).
 */
export function ToolDrawing({ toolId, className, children }: ToolDrawingProps) {
  return (
    <LazyDrawing
      from={SECTION_TOOL_ART[getSectionForTool(toolId)?.id ?? ""]}
      id={toolId}
      className={className}
    >
      {children}
    </LazyDrawing>
  );
}
