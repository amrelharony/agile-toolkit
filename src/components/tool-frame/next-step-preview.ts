"use client";

import { useEffect } from "react";

/** The prop a tool that holds its example below the page's wrapper takes. */
export interface NextStepPreviewProps {
  /** Whether the tool's example is on screen, for the page's next-step card. */
  onPreviewChange?: (preview: boolean) => void;
}

/**
 * For a tool that keeps its example below its page's `<ToolPageWrapper>`
 * (in the tool's own component, or a shell it shares with other tools):
 * tells the page whether the example is on screen, so the page can hand
 * its "Next step" card `nextStep={{ preview }}` (next-step-page). It says
 * false again once the tool unmounts. Without `onPreviewChange` (the tool
 * shown somewhere with no card, such as the home page) it does nothing.
 */
export function useNextStepPreview(
  preview: boolean,
  onPreviewChange: ((preview: boolean) => void) | undefined
): void {
  useEffect(() => {
    if (!onPreviewChange) return;
    onPreviewChange(preview);
    return () => onPreviewChange(false);
  }, [preview, onPreviewChange]);
}
