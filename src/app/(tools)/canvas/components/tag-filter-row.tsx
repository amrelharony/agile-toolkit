"use client";

/**
 * Tag filter chip row (Phase 26).
 *
 * Shows every tag currently used by any object on the active board.
 * Clicking a chip toggles it in the canvas-store `tagFilter`. When
 * `tagFilter` is non-empty, the WhiteboardCanvas dims any object
 * whose `tags` doesn't intersect the filter set.
 *
 * Lives just below the top toolbar; hidden when no object has any
 * tags (empty-state collapse keeps the chrome quiet for unconfigured
 * boards).
 */

import { memo, useMemo, useRef, type ReactNode } from "react";
import { X, Tag } from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";
import { scrollFadeMask, scrollFadeStyle, useScrollEdges } from "../hooks/use-scroll-edges";
import { BOARD_Z } from "../lib/layers";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";

interface Props {
  objects: readonly WhiteboardObject[];
}

/**
 * The tags on the board with how many objects carry each, the active
 * filter's first, then the most used: the row's chips here, and the
 * Filter by tag section of a compact board's Board menu.
 */
export function useBoardTags(objects: readonly WhiteboardObject[]) {
  const tagFilter = useCanvasStore((s) => s.tagFilter);
  const toggleTagFilter = useCanvasStore((s) => s.toggleTagFilter);
  const setTagFilter = useCanvasStore((s) => s.setTagFilter);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of objects) for (const t of o.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  }, [objects]);

  const tags = useMemo(() => {
    const entries = Array.from(counts.entries());
    entries.sort((a, b) => {
      const aActive = tagFilter.includes(a[0]) ? 1 : 0;
      const bActive = tagFilter.includes(b[0]) ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      if (a[1] !== b[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });
    return entries;
  }, [counts, tagFilter]);

  return { tags, tagFilter, toggleTagFilter, setTagFilter };
}

/** The chips, scrolling inside the bar's edge and fading at an end that hides more. */
function ChipStrip({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const mask = scrollFadeMask("x", useScrollEdges(ref, "x"));
  return (
    <div
      ref={ref}
      className="flex min-w-0 items-center gap-1 overflow-x-auto px-2 py-1 [mask-image:var(--scroll-fade)] [-webkit-mask-image:var(--scroll-fade)]"
      style={scrollFadeStyle(mask)}
    >
      {children}
    </div>
  );
}

function TagFilterRowImpl({ objects }: Props) {
  const { tags, tagFilter, toggleTagFilter, setTagFilter } = useBoardTags(objects);

  if (tags.length === 0) return null;

  return (
    <div
      data-canvas-export-ignore="true"
      // Centred below the top bars, which end at 58 px with a mouse and at
      // 66 px on touch (bar-parts' BAR). A compact board (every board under `sm`) filters from its
      // Board menu (Filter by tag) instead.
      className={`absolute top-[4.125rem] pointer-coarse:top-[4.625rem] left-1/2 -translate-x-1/2 max-w-[80vw] flex ${BAR_CORNERS} ${BOARD_PAPER} ${BOARD_Z.tagFilter} compact-board:!hidden`}
      aria-label="Filter objects by tag"
      // The selection's bars keep below it (use-stage-chrome-insets).
      data-board-chrome="top"
    >
      <ChipStrip>
        <Tag className="w-3 h-3 text-sub flex-shrink-0" aria-hidden="true" />
        {tags.map(([t, n]) => {
          const active = tagFilter.includes(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={active}
              onClick={() => toggleTagFilter(t)}
              className={`min-touch-coarse inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-mono transition-colors ${
                active
                  ? "bg-accent/20 text-accent border border-accent/50"
                  : "bg-surface-deep text-sub border border-transparent hover:text-text hover:border-border"
              }`}
            >
              {t}
              <span className={`text-xs ${active ? "text-accent" : "text-sub"}`}>{n}</span>
            </button>
          );
        })}
        {tagFilter.length > 0 && (
          <button
            type="button"
            aria-label="Clear tag filter"
            onClick={() => setTagFilter([])}
            className="min-touch-coarse -m-1 p-1 ml-1 shrink-0 text-sub hover:text-text"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </ChipStrip>
    </div>
  );
}

export const TagFilterRow = memo(TagFilterRowImpl);
