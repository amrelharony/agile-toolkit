"use client";

import { useCallback, useEffect, useRef } from "react";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardChromeStore } from "./use-board-chrome-store";

/**
 * Whether the AI insights are open, and the toggle that opens them.
 *
 * Open means the board's one sheet is the AI's. Wider screens keep the
 * synced `showAIPanel` as well (it comes back on reload and follows the
 * user to their other screens): the panel shows while it's on and no
 * other sheet holds the slot (useAiPanelSync). On a compact board the AI
 * is a sheet whose open state is held here only (the chrome store): a flag
 * synced from a laptop must not open a sheet over a phone's board, so
 * `showAIPanel` isn't read there.
 */
export function useAiPanel(): { open: boolean; toggle: () => void; close: () => void } {
  const compact = useCompactBoard();
  const open = useBoardChromeStore((s) => s.sheet === "ai");
  const close = useCallback(() => {
    useBoardChromeStore.getState().closeSheet("ai");
    if (!compact) useCanvasStore.getState().setShowAIPanel(false);
  }, [compact]);
  const toggle = useCallback(() => {
    if (open) {
      close();
      return;
    }
    // Asked for, so focus moves into it (and it takes the slot from
    // whatever sheet holds it).
    useBoardChromeStore.getState().openSheet("ai");
    if (!compact) useCanvasStore.getState().setShowAIPanel(true);
  }, [open, close, compact]);
  return { open, toggle, close };
}

/**
 * Wider screens: keeps the synced flag and the board's one sheet in step,
 * once per board. With the flag on, the AI takes the slot whenever it's
 * free (on load, or when the sheet that held it closes), without taking
 * focus; it never takes it from another sheet (a card's details being
 * edited, say), so another sheet opening only hides it, and the flag the
 * user's other screens follow stays on. The flag turning off closes it.
 * Nothing on a compact board, where the flag is ignored.
 */
export function useAiPanelSync(): void {
  const compact = useCompactBoard();
  const synced = useCanvasStore((s) => s.showAIPanel);
  const sheet = useBoardChromeStore((s) => s.sheet);
  // Whether the board was compact when this last ran (null: not yet run).
  const wasCompactRef = useRef<boolean | null>(null);
  useEffect(() => {
    const wasCompact = wasCompactRef.current;
    wasCompactRef.current = compact;
    if (compact) return;
    const chrome = useBoardChromeStore.getState();
    const canvas = useCanvasStore.getState();
    if (chrome.sheet === "ai") {
      if (canvas.showAIPanel) return;
      // The compact AI sheet, still open as the board widens, stays open
      // as the synced panel. Otherwise the flag went off: it closes.
      if (wasCompact !== false) canvas.setShowAIPanel(true);
      else chrome.closeSheet("ai");
    } else if (chrome.sheet === null && canvas.showAIPanel) {
      chrome.openSheet("ai", { focus: false });
    }
  }, [compact, synced, sheet]);
}
