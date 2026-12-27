"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  Activity,
  FileInput,
  LayoutTemplate,
  Maximize2,
  Search,
  Share2,
  type LucideIcon,
} from "lucide-react";
import { isShortcutKey } from "@/lib/whiteboard/keyboard";
import { useBoardChromeStore } from "./use-board-chrome-store";

/** The board's panels opened from its actions (one of the board's sheets
 *  each, and the Find bar beside them). */
export type BoardPanel = "templates" | "import" | "find" | "share" | "activity";

export type BoardActionId = "templates" | "import" | "share" | "activity" | "fit" | "find";

/** One board-level action, as every surface that offers it shows it. */
export interface BoardAction {
  id: BoardActionId;
  /** The short visible label ("Templates"). */
  label: string;
  /** The accessible name, for a button that may show only its icon. */
  name: string;
  /** The tooltip. */
  hint: string;
  icon: LucideIcon;
  disabled: boolean;
  run: () => void;
}

export interface BoardActions {
  /** Which panels are open (one sheet at most, and Find). */
  panels: Record<BoardPanel, boolean>;
  openPanel: (panel: BoardPanel) => void;
  closePanel: (panel: BoardPanel) => void;
  actions: Record<BoardActionId, BoardAction>;
}

/**
 * The board's own actions (Templates, Import, Share, Activity, Fit, Find)
 * and the panels they open. The bars over the board and a compact
 * board's Board menu (board-menu-sheet) both render this list, so a label,
 * a disabled rule or what a pick opens can't differ between the two.
 *
 * Also owns Cmd/Ctrl+F, which opens Find.
 *
 * The panels are the board's sheets (board chrome store): one open at a
 * time, the AI panel, a comment thread and a card's details included, so
 * opening one closes the one before and one Escape closes just that one.
 * Find is a bar beside them, open or not on its own (`findOpen`).
 */
export function useBoardActions(params: {
  /** A board is open (Share and Activity need one). */
  hasBoard: boolean;
  /** Objects on the board (Fit needs one). */
  objectCount: number;
  /** Fit to content (useFitToContent). */
  onFit: () => void;
}): BoardActions {
  const { hasBoard, objectCount, onFit } = params;
  const sheet = useBoardChromeStore((s) => s.sheet);
  const findOpen = useBoardChromeStore((s) => s.findOpen);
  const panels = useMemo<Record<BoardPanel, boolean>>(
    () => ({
      templates: sheet === "templates",
      import: sheet === "import",
      find: findOpen,
      share: sheet === "share",
      activity: sheet === "activity",
    }),
    [sheet, findOpen]
  );
  const openPanel = useCallback((panel: BoardPanel) => {
    const chrome = useBoardChromeStore.getState();
    if (panel === "find") chrome.setFindOpen(true);
    else chrome.openSheet(panel);
  }, []);
  const closePanel = useCallback((panel: BoardPanel) => {
    const chrome = useBoardChromeStore.getState();
    if (panel === "find") chrome.setFindOpen(false);
    else chrome.closeSheet(panel);
  }, []);
  // The store outlives the page: a sheet (or Find) left open doesn't come
  // back with it. (The AI panel on a wider screen does, from its synced flag.)
  useEffect(
    () => () => {
      const chrome = useBoardChromeStore.getState();
      chrome.closeSheet();
      chrome.setFindOpen(false);
    },
    []
  );

  // Cmd+F / Ctrl+F opens the find bar. Captured at the window level
  // so it works regardless of focus inside the canvas. We deliberately
  // intercept before the browser's native find shortcut would scroll
  // the page — for an infinite canvas the native browser find is
  // useless anyway since most text lives in SVGs and absolutely-
  // positioned divs outside the document flow.
  //
  // INPUT/TEXTAREA/contentEditable guard: while a user is editing a
  // sticky / card title / comment textarea, Cmd+F is text-input
  // territory (some browsers offer in-field find, and we shouldn't
  // hijack typed input). Without this, hitting Cmd+F while editing a
  // sticky would yank focus away from the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!((e.metaKey || e.ctrlKey) && isShortcutKey(e, "f"))) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      openPanel("find");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPanel]);

  const actions = useMemo<Record<BoardActionId, BoardAction>>(
    () => ({
      templates: {
        id: "templates",
        label: "Templates",
        name: "Browse templates",
        hint: "Browse templates",
        icon: LayoutTemplate,
        disabled: false,
        run: () => openPanel("templates"),
      },
      import: {
        id: "import",
        label: "Import",
        name: "Import from another tool",
        hint: "Import from another tool",
        icon: FileInput,
        disabled: false,
        run: () => openPanel("import"),
      },
      share: {
        id: "share",
        label: "Share",
        name: "Share this board",
        hint: "Share this board",
        icon: Share2,
        disabled: !hasBoard,
        run: () => openPanel("share"),
      },
      activity: {
        id: "activity",
        label: "Activity",
        name: "Show activity stream",
        hint: "Show activity stream",
        icon: Activity,
        disabled: !hasBoard,
        // A toggle: the button that opens the stream also closes it.
        run: () => {
          const chrome = useBoardChromeStore.getState();
          if (chrome.sheet === "activity") chrome.closeSheet("activity");
          else chrome.openSheet("activity");
        },
      },
      fit: {
        id: "fit",
        label: "Fit to content",
        name: "Fit to content",
        hint: "Pan and zoom so every object fits the viewport",
        icon: Maximize2,
        disabled: objectCount === 0,
        run: () => onFit(),
      },
      find: {
        id: "find",
        label: "Find",
        name: "Find on the board",
        hint: "Find on the board (Cmd/Ctrl+F)",
        icon: Search,
        disabled: false,
        run: () => openPanel("find"),
      },
    }),
    [hasBoard, objectCount, onFit, openPanel]
  );

  return { panels, openPanel, closePanel, actions };
}
