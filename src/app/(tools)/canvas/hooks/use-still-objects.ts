"use client";

import { useRef } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";

/** Something on the board is moving under a pointer: it changes every frame. */
const moving = (s: ReturnType<typeof useCanvasStore.getState>) =>
  s.drag !== null || s.resize !== null || s.rotation !== null;

/**
 * Every board's objects, as they were when the gesture under way began:
 * for what surrounds the board (its bars, menus and Amr), which a dragged
 * note's place says nothing to. The board itself draws each frame. The
 * latest comes in as the gesture ends.
 */
export function useStillObjects(): WhiteboardObject[] | undefined {
  // Redraws as a gesture ends, and so reads the list anew.
  useCanvasStore(moving);
  const held = useRef<{ list: WhiteboardObject[] | undefined } | null>(null);
  return useWorkspaceStore((s) => {
    if (held.current && moving(useCanvasStore.getState())) return held.current.list;
    held.current = { list: s.whiteboardObjects };
    return s.whiteboardObjects;
  });
}
