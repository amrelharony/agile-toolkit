"use client";

import { useCallback, useEffect, useRef } from "react";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardChromeStore } from "./use-board-chrome-store";

/**
 * Whether the AI insights are open, and the toggle that opens them.
 *
 * Wider screens keep the synced `showAIPanel` (it comes back on reload and
 * follows the user to their other screens), shown as the board's one
 * panel. On a compact board the AI is a sheet whose open state is held
 * here only (the chrome store): a flag synced from a laptop must not open
 * a sheet over a phone's board, so `showAIPanel` isn't read there.
 */
export function useAiPanel(): { open: boolean; toggle: () => void; close: () => void } {
  const compact = useCompactBoard();
  const synced = useCanvasStore((s) => s.showAIPanel);
  const sheetOpen = useBoardChromeStore((s) => s.sheet === "ai");
  const open = compact ? sheetOpen : synced;
  const close = useCallback(() => {
    useBoardChromeStore.getState().closeSheet("ai");
    if (!compact) useCanvasStore.getState().setShowAIPanel(false);
  }, [compact]);
  const toggle = useCallback(() => {
    if (open) {
      close();
      return;
    }
    // Asked for, so focus moves into it.
    useBoardChromeStore.getState().openSheet("ai");
    if (!compact) useCanvasStore.getState().setShowAIPanel(true);
  }, [open, close, compact]);
  return { open, toggle, close };
}

/**
 * Wider screens: keeps the synced flag and the board's one sheet in step,
 * once per board. The flag turning on (on load, or from another screen)
 * opens the AI as the sheet, without taking focus; another sheet opening
 * turns the flag off. Nothing on a compact board, where the flag is
 * ignored.
 */
export function useAiPanelSync(): void {
  const compact = useCompactBoard();
  const synced = useCanvasStore((s) => s.showAIPanel);
  const sheet = useBoardChromeStore((s) => s.sheet);
  // The flag as last seen here, so only a change of it opens the panel:
  // a board that leaves the compact layout with another sheet open keeps
  // that one (and turns the flag off) instead.
  const seenRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (compact) {
      seenRef.current = null;
      return;
    }
    const chrome = useBoardChromeStore.getState();
    const prev = seenRef.current;
    seenRef.current = synced;
    if (synced && chrome.sheet !== "ai") {
      if (prev === false || chrome.sheet === null) chrome.openSheet("ai", { focus: false });
      else useCanvasStore.getState().setShowAIPanel(false);
    } else if (!synced && chrome.sheet === "ai") {
      // The compact AI sheet, still open as the board widens, stays open.
      if (prev === null) useCanvasStore.getState().setShowAIPanel(true);
      else chrome.closeSheet("ai");
    }
  }, [compact, synced]);
  useEffect(() => {
    if (compact) return;
    // Read live: the effect above may have opened it in this same commit.
    const live = useBoardChromeStore.getState().sheet;
    if (live !== "ai" && useCanvasStore.getState().showAIPanel) {
      useCanvasStore.getState().setShowAIPanel(false);
    }
  }, [compact, sheet]);
}
