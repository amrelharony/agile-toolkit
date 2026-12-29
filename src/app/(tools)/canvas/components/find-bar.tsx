"use client";

/**
 * Find on board (Cmd+F).
 *
 * A power-user shortcut every Miro/Figma user expects. Opens a small
 * search overlay anchored to the top-center of the canvas; matches are
 * computed live via `searchObjects` against all text-bearing objects
 * (sticky, text, shape content, frame label, connector label, embed
 * URL, image alt). Enter cycles forward, Shift+Enter cycles backward.
 *
 * Pressing a result pans + zooms the camera to centre that object
 * via `fitToRects` and selects it. The bar stays open so the user
 * can keep scanning.
 *
 * Auto-closes on Esc (also commits any unsaved camera focus to the
 * last hit). Esc is marked handled so the canvas-level Esc handler
 * doesn't also clear the selection at the same time.
 *
 * It stays open beside the board's sheets, and keeps clear of one that
 * stands beside the board (findBarPlace). On wider screens it sits on the
 * right under the top bars and the tag row (the presence chips have
 * the top-right corner); on a compact board it takes the top bar's place
 * across the stage, the top bar stepping aside while it's open.
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Search, X, ChevronDown, ChevronUp } from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { shownFor } from "@/lib/whiteboard/mind-map-layout";
import { searchObjects, type SearchHit } from "@/lib/whiteboard/search";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { CANVAS_BOARD_ATTR, claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import type { Camera } from "@/lib/geometry/bbox";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardViewApi } from "../hooks/use-canvas-shortcuts";
import { BOARD_CHROME_ATTR } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { selectionBox } from "../lib/selection-box";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";
import { SIDE_SHEET_SELECTOR } from "./canvas-sheet";

/** The bar's gap from the stage's edges (its `top-3 right-3`), and from a sheet beside it, px. */
const FIND_EDGE = 12;
const FIND_GAP = 8;
/**
 * The narrowest it gets beside a sheet, px: the field on one row, the
 * count and buttons wrapped under it.
 */
export const FIND_MIN_W = 144;

/** A box on screen (a DOMRect's edges). */
type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width" | "height">;

/**
 * Where the bar sits in the stage: its right edge's distance from the
 * stage's, px, and a cap on its width (null: its own, 20rem).
 */
export interface FindBarPlace {
  right: number;
  maxWidth: number | null;
}

/** Its own place, in the stage's top-right corner. */
export const FIND_BAR_HOME: FindBarPlace = { right: FIND_EDGE, maxWidth: null };

/**
 * Where the bar goes in the stage `stage` (its box on screen) with the
 * board's side sheets `sheets` open. The sheets are out in the board's
 * portal host, a layer over the whole page (lib/layers.ts): a bar under
 * one can't be seen or used. So its right edge keeps left of a sheet on
 * the stage's right-hand side, and it is no wider than the room left
 * between that and a sheet on the left (or the stage's own edge), down to
 * FIND_MIN_W. With none over the stage it keeps its own place.
 */
export function findBarPlace(stage: Box, sheets: readonly Box[]): FindBarPlace {
  let right = stage.right - FIND_EDGE;
  let left = stage.left + FIND_EDGE;
  let beside = false;
  const middle = (stage.left + stage.right) / 2;
  for (const s of sheets) {
    if (s.width <= 0 || s.height <= 0) continue;
    if (s.right <= stage.left || s.left >= stage.right) continue;
    if (s.bottom <= stage.top || s.top >= stage.bottom) continue;
    beside = true;
    if ((s.left + s.right) / 2 >= middle) right = Math.min(right, s.left - FIND_GAP);
    else left = Math.max(left, s.right + FIND_GAP);
  }
  if (!beside) return FIND_BAR_HOME;
  return {
    right: Math.round(stage.right - right),
    maxWidth: Math.max(FIND_MIN_W, Math.floor(right - left)),
  };
}

/**
 * How far the stage's top chrome (the top bars, the tag row, the
 * role badge: BOARD_CHROME_ATTR "top") reaches down into `stage`, px, not
 * counting `self`. 0 with none.
 */
export function topChromeBottom(stage: HTMLElement, self: Element | null): number {
  const box = stage.getBoundingClientRect();
  let bottom = 0;
  for (const el of Array.from(stage.querySelectorAll(`[${BOARD_CHROME_ATTR}]`))) {
    if (el === self) continue;
    const edge = el.getAttribute(BOARD_CHROME_ATTR);
    if (edge !== "" && edge !== "top") continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= box.top || r.top >= box.bottom) continue;
    bottom = Math.max(bottom, r.bottom - box.top);
  }
  return Math.round(bottom);
}

/**
 * findBarPlace for the bar in `barRef`, kept current as a sheet opens or
 * closes (the board's one sheet) or changes size, and as the stage does.
 * With it, the bar's top: under the stage's top chrome (null until that
 * is measured, when its classes place it under the toolbar).
 */
function useFindBarPlace(barRef: RefObject<HTMLElement | null>): {
  place: FindBarPlace;
  top: number | null;
} {
  const sheet = useBoardChromeStore((s) => s.sheet);
  const [place, setPlace] = useState<FindBarPlace>(FIND_BAR_HOME);
  const [top, setTop] = useState<number | null>(null);
  // Before paint, so the bar doesn't show under a sheet for a frame.
  useLayoutEffect(() => {
    const bar = barRef.current;
    const stage = bar?.parentElement;
    if (!stage) return;
    const sheetEls = Array.from(document.querySelectorAll<HTMLElement>(SIDE_SHEET_SELECTOR));
    const read = () => {
      const next = findBarPlace(
        stage.getBoundingClientRect(),
        sheetEls.map((el) => el.getBoundingClientRect())
      );
      setPlace((prev) =>
        prev.right === next.right && prev.maxWidth === next.maxWidth ? prev : next
      );
      const chrome = topChromeBottom(stage, bar);
      setTop(chrome > 0 ? chrome + FIND_GAP : null);
    };
    read();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    resize?.observe(stage);
    sheetEls.forEach((el) => resize?.observe(el));
    stage.querySelectorAll(`[${BOARD_CHROME_ATTR}]`).forEach((el) => {
      if (el !== bar) resize?.observe(el);
    });
    // The tag row comes and goes with the board's first tag.
    const changes = typeof MutationObserver === "undefined" ? null : new MutationObserver(read);
    changes?.observe(stage, { childList: true });
    window.addEventListener("resize", read);
    // A side sheet slides in (and out) with a transform, which no
    // ResizeObserver sees: measured as it opens, it's still off to the
    // side. Its end puts the bar where the sheet has come to rest.
    const settle = (e: Event) => {
      if (e.target === e.currentTarget) read();
    };
    for (const el of sheetEls) {
      el.addEventListener("animationend", settle);
      el.addEventListener("transitionend", settle);
    }
    return () => {
      resize?.disconnect();
      changes?.disconnect();
      window.removeEventListener("resize", read);
      for (const el of sheetEls) {
        el.removeEventListener("animationend", settle);
        el.removeEventListener("transitionend", settle);
      }
    };
  }, [barRef, sheet]);
  return { place, top };
}

interface FindBarProps {
  objects: readonly WhiteboardObject[];
  viewportSize: { w: number; h: number };
  onPanToRect: (camera: Camera) => void;
  onSelect: (ids: string[]) => void;
  onClose: () => void;
}

function FindBarImpl({ objects, viewportSize, onPanToRect, onSelect, onClose }: FindBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const { place, top } = useFindBarPlace(barRef);
  const compact = useCompactBoard();
  // The open board's view: a jump fits the hit into its safe rect, clear
  // of a compact board's bars and Amr (lib/board-safe-rect).
  const view = useBoardViewApi();
  const [query, setQuery] = useState("");
  // Debounced version of `query` — `searchObjects` runs against ALL
  // objects on every change. At 1000+ objects + fast typing this can
  // burn ~5000 ops/sec and lag the input. 120 ms feels instant while
  // letting fast typists race ahead before we recompute.
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    if (query === debouncedQuery) return;
    const h = setTimeout(() => setDebouncedQuery(query), 120);
    return () => clearTimeout(h);
  }, [query, debouncedQuery]);
  // Current result cursor — Enter advances. -1 means "no hit selected
  // yet"; first Enter jumps to index 0 (otherwise initialising to 0
  // would make first Enter jump to hit #2 because we'd do (0 + 1) %
  // length). Render shows 0/N while cursor is -1.
  const [cursor, setCursor] = useState(-1);

  // Stable onClose ref so the window-level Esc effect below doesn't
  // re-register on every parent render — the canvas commonly passes
  // an inline `onClose={() => setShowFind(false)}`.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Auto-focus the input on mount + select existing text so a second
  // Cmd+F opens fresh.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(0, el.value.length);
    // Closed with focus in it, it gives focus to the board: the keys go on there.
    return () => {
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)?.focus({ preventScroll: true });
    };
  }, []);

  // Document-level Esc handler. Previously Esc only fired when focus was
  // INSIDE the find bar (onKeyDown on the wrapper div), so a user who
  // had clicked back onto the canvas couldn't dismiss the bar via Esc.
  // We close when:
  //   1. Esc hits the find-bar input itself (looking up via the
  //      `data-find-bar` attribute on the wrapper).
  //   2. Esc fires outside any text input — i.e. the canvas, a
  //      non-input element, or nothing focused.
  // We still skip Esc when focus is in a foreign INPUT/TEXTAREA so we
  // don't steal the IME dismissal / browser-autocomplete dismissal
  // from someone editing a sticky's title.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A menu or popover above closed on this Escape (the Export menu,
      // Tags): it was meant for that, not for Find.
      if (escapeTakenAbove(e)) return;
      const target = e.target as HTMLElement | null;
      const insideFindBar =
        target && target.tagName === "INPUT" && target.closest("[data-find-bar]");
      const inForeignInput =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) &&
        !insideFindBar;
      // Either way the key is marked handled, so the board's own Escape
      // (clear the selection) stands down: closing Find keeps it.
      if (insideFindBar) {
        // Esc in the find bar input — close.
        claimPanelEscape(e);
        onCloseRef.current();
      } else if (!inForeignInput) {
        // Esc outside any input (canvas / non-input element) — close.
        claimPanelEscape(e);
        onCloseRef.current();
      }
      // Otherwise: Esc is in some unrelated input. Let it through.
    };
    // On document, not window: document's listeners run before window's,
    // where the board's shortcuts listen, so the Escape is marked handled
    // in time whichever mounted first.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const hits = useMemo<SearchHit[]>(
    () => searchObjects(objects, debouncedQuery),
    [objects, debouncedQuery]
  );

  // Clamp cursor when hits change (e.g. typing narrows results). Reset
  // to -1 ("no hit selected yet") so the next Enter jumps to hit #1,
  // not hit #2.
  useEffect(() => {
    if (hits.length === 0) {
      if (cursor !== -1) setCursor(-1);
    } else if (cursor >= hits.length) {
      setCursor(-1);
    }
  }, [hits.length, cursor]);

  /** Pan + select to a specific hit index. Defensive: if a peer
   * deleted the target object between the search and the click,
   * `objects` no longer contains it. We re-check ownership here so
   * we don't set a ghost selection. */
  const goToHit = (idx: number, among: readonly SearchHit[] = hits) => {
    if (among.length === 0 || viewportSize.w === 0) return;
    const clamped = ((idx % among.length) + among.length) % among.length;
    setCursor(clamped);
    const hit = among[clamped];
    // Verify the hit is still in the live object list. If the object
    // was deleted (locally or by a peer) since the search ran, skip
    // the selection — selecting a phantom id would confuse the
    // property panel / selection handles.
    const found = objects.find((o) => o.id === hit.id);
    if (!found) return;
    const target = shownFor(found, objects);
    // Its box on the board: a connector's is what it joins, and a line
    // drawn up or to the left still has one.
    const rect = selectionBox([target], new Map(objects.map((o) => [o.id, o])));
    if (rect && view) view.fitRect(rect, 0.6);
    else if (rect) {
      const camera = fitToRects([rect], viewportSize.w, viewportSize.h, 0.6);
      if (camera) onPanToRect(camera);
    }
    onSelect([target.id]);
  };

  /** Enter / Shift+Enter handler. Special-cases the initial cursor=-1
   * state so the FIRST Enter lands on hit #1 instead of hit #2 (which
   * is what the naïve `cursor + 1` formula produces from cursor=0). */
  const advance = (direction: 1 | -1) => {
    // Enter straight after the last letter, before the search has caught up:
    // what's typed is looked for now.
    const late = query !== debouncedQuery;
    const among = late ? searchObjects(objects, query) : hits;
    if (late) setDebouncedQuery(query);
    if (cursor === -1) goToHit(direction === 1 ? 0 : among.length - 1, among);
    else goToHit(cursor + direction, among);
  };

  return (
    <div
      ref={barRef}
      role="search"
      aria-label="Find on board"
      data-find-bar=""
      // Under the top bars (66 px down on touch) until the chrome is
      // measured; across the top, where the top bar was, on a compact
      // board (`!`: over the measured inline place).
      className={`absolute top-[4.125rem] pointer-coarse:top-[4.625rem] right-3 ${BOARD_Z.findBar} flex flex-col ${BAR_CORNERS} ${BOARD_PAPER} w-[min(20rem,calc(100vw-1.5rem))] compact-board:!top-2 compact-board:!left-2 compact-board:!right-2 compact-board:!w-auto compact-board:!max-w-none`}
      // Under the top chrome, and beside a sheet that stands beside the
      // board (findBarPlace).
      style={{
        ...(top === null ? null : { top }),
        ...(place === FIND_BAR_HOME
          ? null
          : { right: place.right, maxWidth: place.maxWidth ?? undefined }),
      }}
      data-canvas-export-ignore="true"
      // In the top bar's place on a compact board: fits keep below it.
      {...(compact ? { [BOARD_CHROME_ATTR]: "top" } : null)}
    >
      {/* In a bar narrowed beside a sheet, the count and buttons wrap
          under the field. The session timer's pill steps under this row,
          not the results list that comes and goes under it with the query
          (session-timer-pill). */}
      <div data-find-bar-field="" className="flex flex-wrap items-center gap-2 px-3 py-2">
        <Search className="w-4 h-4 text-sub flex-shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            // Other words, other matches: Enter starts at the first again.
            setQuery(e.target.value);
            setCursor(-1);
          }}
          placeholder="Find on board…"
          aria-label="Find on board query"
          // Combobox pattern (WAI-ARIA APG): the input drives a listbox
          // of results below. `aria-controls` ties them together so
          // screen readers announce "10 results" when the user types,
          // and `aria-activedescendant` tracks the current cursor row
          // inside the listbox without moving focus off the input.
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={query.trim().length > 0 && hits.length > 0}
          aria-controls="find-bar-results"
          aria-activedescendant={
            cursor >= 0 && hits[cursor] ? `find-bar-hit-${hits[cursor].id}` : undefined
          }
          className="flex-1 min-w-[4.5rem] bg-transparent text-sm text-text outline-none placeholder:text-sub"
          onKeyDown={(e) => {
            // Enter cycles forward; Shift+Enter cycles backward.
            // ↓/↑ also navigate (matches browser find / VS Code).
            // stopPropagation so canvas-level shortcuts don't fire
            // through the find bar (Esc handled at window level).
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              advance(e.shiftKey ? -1 : 1);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              e.stopPropagation();
              advance(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              e.stopPropagation();
              advance(-1);
            }
            // Stop space + letter keys from triggering canvas tool
            // shortcuts. `keyboard.ts` already skips input/textarea
            // targets, but we still want a clean barrier here.
            e.stopPropagation();
          }}
        />
        <span className="text-xs font-mono text-sub tabular-nums whitespace-nowrap">
          {hits.length > 0 ? `${cursor === -1 ? 0 : cursor + 1}/${hits.length}` : "0/0"}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => advance(-1)}
            disabled={hits.length === 0}
            aria-label="Previous match"
            className="min-touch-coarse w-5 h-5 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronUp className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => advance(1)}
            disabled={hits.length === 0}
            aria-label="Next match"
            className="min-touch-coarse w-5 h-5 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close find bar"
            className="min-touch-coarse w-5 h-5 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Results list — only renders when there's something to show. */}
      {query.trim().length > 0 && (
        <div
          id="find-bar-results"
          className="max-h-[220px] overflow-y-auto overscroll-contain-strict rounded-b-[inherit] border-t border-border"
          role="listbox"
          aria-label="Find results"
        >
          {hits.length === 0 ? (
            <div className="px-3 py-2 text-xs text-sub italic">No matches</div>
          ) : (
            hits.map((h, i) => (
              <button
                key={h.id}
                id={`find-bar-hit-${h.id}`}
                type="button"
                role="option"
                aria-selected={cursor === i}
                onClick={() => goToHit(i)}
                className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 transition-colors ${
                  cursor === i
                    ? "bg-accent/10 text-text"
                    : "text-sub hover:bg-surface-deep hover:text-text"
                }`}
              >
                <span className="font-mono text-xs uppercase text-sub flex-shrink-0">{h.kind}</span>
                <span className="truncate flex-1">{h.preview}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export const FindBar = memo(FindBarImpl);
