"use client";

import { useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { Keyboard, Search } from "lucide-react";
import { altKeyName, canvasShortcutKeys, shortcutLabel } from "@/lib/whiteboard/keyboard";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { TOOL_GROUPS } from "../lib/tool-catalog";
import { CanvasSheet } from "./canvas-sheet";

/** One row of the panel: what happens, and the keys (or gesture) that do it. */
export interface ShortcutRow {
  label: string;
  /** Each a way to do it, as printed ("Ctrl+Z", "⌘Z", "Shift + drag"). */
  keys: string[];
}

export interface ShortcutSection {
  title: string;
  rows: ShortcutRow[];
}

/** The keymap's actions the panel lists, by section, in its words. */
const KEYMAP_SECTIONS: readonly { title: string; rows: readonly [string, string][] }[] = [
  {
    title: "Edit",
    rows: [
      ["undo", "Undo"],
      ["redo", "Redo"],
      ["copy", "Copy"],
      ["cut", "Cut"],
      ["paste", "Paste (text, a copied board's objects, an image)"],
      ["duplicate", "Duplicate"],
      ["deleteSelected", "Delete (locked objects stay)"],
      ["selectAll", "Select all (not locked objects)"],
      ["copyStyle", "Copy style"],
      ["pasteStyle", "Paste style"],
    ],
  },
  {
    title: "Arrange",
    rows: [
      ["groupSelection", "Group"],
      ["ungroupSelection", "Ungroup"],
      ["bringForward", "Bring to front"],
      ["sendBackward", "Send to back"],
      ["toggleLock", "Lock or unlock"],
    ],
  },
  {
    title: "View",
    rows: [
      ["zoomIn", "Zoom in"],
      ["zoomOut", "Zoom out"],
      ["resetZoom", "Zoom to 100%"],
      ["fitToContent", "Fit the whole board"],
      ["zoomToSelection", "Zoom to selection"],
    ],
  },
  {
    title: "Keyboard",
    rows: [
      ["showShortcuts", "This list"],
      ["focusBar", "Go to the selection's style bar (Esc comes back)"],
      ["openMenu", "The selection's menu, or the board's"],
      ["cancel", "Cancel, or clear the selection"],
      ["toggleToolLock", "Keep the tool after each use"],
    ],
  },
];

/**
 * Keys other parts of the board handle (Tab, the arrows, Enter, a card's
 * details, a frame's bookmark) and the mouse's own gestures: not in the
 * keymap, so listed here by hand.
 */
function moreRows(): ShortcutRow[] {
  return [
    { label: "Next or previous object", keys: ["Tab", "Shift+Tab"] },
    { label: "Move the selection 1 px, or 10 px", keys: ["←↑→↓", "Shift+←↑→↓"] },
    { label: "Edit the selected object's text", keys: ["Enter"] },
    { label: "Add a connected shape beside the selected one", keys: [shortcutLabel("Mod+←↑→↓")] },
    { label: "Next connected shape, while typing in one", keys: ["Tab", "Shift+Tab"] },
    { label: "A card's details", keys: [shortcutLabel("Mod+e")] },
    { label: "Bookmark a frame", keys: [shortcutLabel("Mod+Shift+b")] },
    { label: "Pan", keys: ["Space + drag", "Middle button drag", "Two fingers on a trackpad"] },
    { label: "Zoom", keys: ["Mouse wheel", "Pinch", shortcutLabel("Mod+scroll")] },
    { label: "Lasso select", keys: [`${altKeyName()} + drag the board`] },
    { label: "Connect two objects", keys: ["Drag a dot beside one to the other"] },
    { label: "Drag a copy", keys: [`${altKeyName()} + drag an object`] },
    // A frame dragged takes what it holds along (Canvas round 2, PR 10).
    { label: "Move a frame without its contents", keys: [`${altKeyName()} + drag its name tab`] },
    { label: "Add to the selection, or select a locked object", keys: ["Shift + click"] },
    { label: "The object's or the board's menu", keys: ["Right-click"] },
    { label: "The browser's own menu", keys: ["Shift + right-click"] },
  ];
}

/**
 * The labels of `combos`, each once, two at most. A Shift that only types
 * the key's own character (Shift+? beside ?) is the same key.
 */
function labels(combos: readonly string[]): string[] {
  const own = combos.filter((c) => !(c.startsWith("Shift+") && combos.includes(c.slice(6))));
  return Array.from(new Set(own.map((c) => shortcutLabel(c)))).slice(0, 2);
}

/**
 * The panel's sections: the tools' letters (lib/tool-catalog, in the
 * rail's groups), the keymap's actions, both read from the keymap itself
 * (defaultCanvasShortcuts), then the other keys and the mouse's gestures.
 */
export function shortcutSections(): ShortcutSection[] {
  const keys = canvasShortcutKeys();
  const tools: ShortcutRow[] = TOOL_GROUPS.flatMap((g) => g.tools)
    .map((t) => ({ label: t.label, keys: labels(keys.get(`tool:${t.id}`) ?? []) }))
    .filter((row) => row.keys.length > 0);
  const sections: ShortcutSection[] = [{ title: "Tools", rows: tools }];
  for (const s of KEYMAP_SECTIONS) {
    sections.push({
      title: s.title,
      rows: s.rows
        .map(([action, label]) => ({ label, keys: labels(keys.get(action) ?? []) }))
        .filter((row) => row.keys.length > 0),
    });
  }
  sections.push({ title: "Mouse and more", rows: moreRows() });
  return sections;
}

/** `sections` with only the rows whose words or keys hold `query`; an emptied section goes. */
export function filterShortcuts(
  sections: readonly ShortcutSection[],
  query: string
): ShortcutSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...sections];
  return sections
    .map((s) => ({
      ...s,
      rows: s.title.toLowerCase().includes(q)
        ? s.rows
        : s.rows.filter(
            (r) =>
              r.label.toLowerCase().includes(q) || r.keys.some((k) => k.toLowerCase().includes(q))
          ),
    }))
    .filter((s) => s.rows.length > 0);
}

/**
 * The board's keyboard shortcuts ("?", the Board menu with a mouse): a
 * searchable list made from the keymap and the tool catalog, so it can't
 * name a key the board doesn't have. A CanvasSheet: on wider screens the
 * side panel, on the side away from Amr (below the site's header); on a
 * compact board, a sheet clear of him.
 *
 * On the left it stands just inside the board's own edge (`viewportRef`),
 * measured as it opens and as the window changes: pinned to the window's
 * edge, the site's sidebar (over the board's sheets) hid its left side.
 */
export function ShortcutsSheet({
  viewportRef,
}: {
  viewportRef?: RefObject<HTMLElement | null>;
} = {}) {
  const open = useBoardChromeStore((s) => s.sheet === "shortcuts");
  const amrRight = useMascotStore((s) => s.corner === "topRight" || s.corner === "bottomRight");
  const boardLeft = useBoardLeft(open && amrRight, viewportRef);
  const [query, setQuery] = useState("");
  const sections = useMemo(() => (open ? shortcutSections() : []), [open]);
  const shown = filterShortcuts(sections, query);
  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        useBoardChromeStore.getState().closeSheet("shortcuts");
        setQuery("");
      }}
      size="full"
      title={
        <>
          <Keyboard className="h-4 w-4 text-accent" aria-hidden="true" />
          Keyboard shortcuts
        </>
      }
      label="Keyboard shortcuts"
      closeLabel="Close keyboard shortcuts"
      escapeAnywhere
      // Opposite Amr's corner, so he stays in view and in reach.
      panelClassName={
        amrRight
          ? "left-3 right-auto w-[min(22rem,calc(100vw-1.5rem))]"
          : "w-[min(22rem,calc(100vw-1.5rem))]"
      }
      panelStyle={
        amrRight && boardLeft !== null
          ? { left: boardLeft, width: `min(22rem, calc(100vw - ${boardLeft}px - 0.75rem))` }
          : undefined
      }
      bodyClassName="space-y-4 p-3"
      data-testid="shortcuts-sheet"
    >
      <label className="flex items-center gap-2 rounded-md border border-border bg-surface-deep px-2 focus-within:ring-2 focus-within:ring-accent">
        <Search className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search shortcuts"
          placeholder="Search shortcuts"
          className="min-h-9 w-full bg-transparent text-sm text-text placeholder:text-sub focus:outline-none pointer-coarse:min-h-11"
        />
      </label>
      {shown.length === 0 && (
        <p className="text-sm text-sub" role="status">
          No shortcut matches “{query.trim()}”.
        </p>
      )}
      {shown.map((section) => (
        <section key={section.title} aria-label={section.title}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-sub">
            {section.title}
          </h3>
          <ul className="divide-y divide-border">
            {section.rows.map((row) => (
              <li
                key={row.label}
                className="flex items-center justify-between gap-3 py-1.5 text-sm text-text"
              >
                <span className="min-w-0">{row.label}</span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {row.keys.map((k) => (
                    <kbd
                      key={k}
                      className="rounded border border-border bg-surface-deep px-1.5 py-0.5 font-mono text-xs text-text"
                    >
                      {k}
                    </kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </CanvasSheet>
  );
}

/**
 * Where a panel on the board's left stands, in viewport px: 12 px inside
 * the board's edge, or the window's if the board starts at it. Null
 * while `on` is false or with no board to measure.
 */
function useBoardLeft(on: boolean, viewportRef?: RefObject<HTMLElement | null>): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = viewportRef?.current;
    if (!on || !el) {
      setLeft(null);
      return;
    }
    const measure = () => setLeft(Math.max(0, Math.round(el.getBoundingClientRect().left)) + 12);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [on, viewportRef]);
  return left;
}
