"use client";

import { useCallback } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";
import { rememberedStyle, type StyleKind, type ToolStyles } from "../lib/tool-styles";

type Patches = { id: string; patch: Partial<WhiteboardObject> }[];

/**
 * The property bar's and the Style sheet's `onPatch`, which also teaches
 * the tools: a style picked for a selection of one kind (stickies, shapes,
 * text, lines and arrows, pen strokes) becomes that kind's default for the
 * next one made (lib/tool-styles' rememberedStyle). A mixed selection, a
 * widget's own edits (a timer's preset, a vote's options) and an edit
 * that isn't a style (tags, a lock) change only the objects, as before.
 */
export function useStylePatch(
  selection: readonly WhiteboardObject[],
  onPatch: (updates: Patches) => void
): (updates: Patches) => void {
  return useCallback(
    (updates: Patches) => {
      onPatch(updates);
      const learned = rememberedStyle(selection, updates);
      if (!learned) return;
      // mergeStyle checks each value, as it does a synced copy's.
      const style = learned.style as Partial<ToolStyles[StyleKind]>;
      useCanvasStore.getState().rememberStyle(learned.kind, style);
    },
    [selection, onPatch]
  );
}
