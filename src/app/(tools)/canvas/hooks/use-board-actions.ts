"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  FileInput,
  LayoutTemplate,
  Maximize2,
  Search,
  Share2,
  type LucideIcon,
} from "lucide-react";

/** The board's panels opened from its actions (one flag each). */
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
  /** Which panels are open. */
  panels: Record<BoardPanel, boolean>;
  openPanel: (panel: BoardPanel) => void;
  closePanel: (panel: BoardPanel) => void;
  actions: Record<BoardActionId, BoardAction>;
}

const CLOSED: Record<BoardPanel, boolean> = {
  templates: false,
  import: false,
  find: false,
  share: false,
  activity: false,
};

/**
 * The board's own actions (Templates, Import, Share, Activity, Fit, Find)
 * and the panels they open. The action bar above the board renders them
 * now; the phone's Board menu will render the same list, so a label, a
 * disabled rule or what a pick opens can't differ between the two.
 *
 * Also owns Cmd/Ctrl+F, which opens Find.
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
  const [panels, setPanels] = useState(CLOSED);
  const setPanel = useCallback((panel: BoardPanel, open: boolean) => {
    setPanels((cur) => (cur[panel] === open ? cur : { ...cur, [panel]: open }));
  }, []);
  const openPanel = useCallback((panel: BoardPanel) => setPanel(panel, true), [setPanel]);
  const closePanel = useCallback((panel: BoardPanel) => setPanel(panel, false), [setPanel]);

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
      if (!((e.metaKey || e.ctrlKey) && (e.key === "f" || e.key === "F"))) return;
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
        run: () => setPanels((cur) => ({ ...cur, activity: !cur.activity })),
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
