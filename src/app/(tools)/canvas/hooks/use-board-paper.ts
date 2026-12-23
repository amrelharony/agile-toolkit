"use client";

import { useEffect } from "react";
import { useAppliedTheme } from "@/lib/theme/theme";
import type { BoardPaper } from "@/lib/whiteboard/paper-ink";
import { useCanvasStore } from "../use-canvas-store";

/** On <html> while a light board shows: the board's own light colours (globals.css). */
export const BOARD_PAPER_ATTR = "data-board-paper";

/**
 * The board's paper for whoever is looking: dark, or light once they pick
 * Light board. High contrast has its own black board, whatever they picked.
 */
export function useBoardPaper(): BoardPaper {
  const light = useCanvasStore((s) => s.lightBoard);
  const theme = useAppliedTheme();
  return light && theme !== "hc" ? "light" : "dark";
}

/** Puts the paper on <html> for as long as the board is open, menus and dialogs included. */
export function useBoardPaperAttr(): BoardPaper {
  const paper = useBoardPaper();
  useEffect(() => {
    if (paper !== "light") return;
    const root = document.documentElement;
    root.setAttribute(BOARD_PAPER_ATTR, "light");
    return () => root.removeAttribute(BOARD_PAPER_ATTR);
  }, [paper]);
  return paper;
}
