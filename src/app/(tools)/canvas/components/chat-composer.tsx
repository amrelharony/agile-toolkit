"use client";

/**
 * Cursor-chat composer.
 *
 * Lives as its own component so typing into it only re-renders the
 * composer itself — NOT the entire WhiteboardCanvas (which has 1500+
 * lines of children and selectors). Previously the `chatDraft` state
 * lived inside WhiteboardCanvas and every keystroke triggered a full
 * canvas re-render at typing speed.
 *
 * The parent owns the open/close lifecycle (chatComposerScreen
 * coordinates); this component just renders the input and handles
 * its own draft + publish lifecycle.
 */

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Rect } from "@/lib/geometry/bbox";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { BAR_CORNERS } from "./bar-parts";
import { HARD_SHADE } from "./objects/drawn-parts";
import { BAR_EDGE_MARGIN } from "./property-panel";

interface ChatComposerProps {
  /** Screen-coords (client-relative) anchor for the textbox. */
  screen: { x: number; y: number };
  /** Viewport rect — used to translate `screen` to local-relative
   * positioning inside the absolute-positioned canvas. */
  viewportRect: { left: number; top: number };
  /** How far the stage's chrome (top bars, tag row, tool rail)
   * reaches into the board, px (useStageChromeInsets). */
  chromeInsets?: ChromeInsets;
  /**
   * The board's room now, in its viewport's px (lib/board-safe-rect: less
   * a compact board's chrome, Amr and the on-screen keyboard). The field
   * is kept inside it, read again as the keyboard moves.
   */
  getSafeRect?: () => Rect;
  /** Publish a chat bubble on the realtime channel. */
  onPublish: (text: string) => void;
  onClose: () => void;
}

/** The field's size before it's measured (min-w-[220px], one line of text-sm), px. */
const FIELD_W = 220;
const FIELD_H = 32;

/** `v` within [lo, hi]; `lo` when there's no room between them. */
function clampInto(v: number, lo: number, hi: number): number {
  return hi < lo ? lo : Math.min(Math.max(v, lo), hi);
}

function sameRect(a: Rect | null, b: Rect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function ChatComposerImpl({
  screen,
  viewportRect,
  chromeInsets = NO_CHROME_INSETS,
  getSafeRect,
  onPublish,
  onClose,
}: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // The room it's kept in, and its own size: read before it paints, and
  // again a frame after the keyboard comes up or moves (its focus raises
  // one on a touch screen, over where it opened).
  const [room, setRoom] = useState<Rect | null>(null);
  const [field, setField] = useState({ w: FIELD_W, h: FIELD_H });
  useLayoutEffect(() => {
    if (!getSafeRect) return;
    const read = () => {
      const next = getSafeRect();
      setRoom((prev) => (sameRect(prev, next) ? prev : next));
      const el = boxRef.current;
      const w = el?.offsetWidth || FIELD_W;
      const h = el?.offsetHeight || FIELD_H;
      setField((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    read();
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    const vv = window.visualViewport;
    vv?.addEventListener("resize", later);
    vv?.addEventListener("scroll", later);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", later);
      vv?.removeEventListener("scroll", later);
    };
  }, [getSafeRect]);

  const localX = screen.x - viewportRect.left;
  const localY = screen.y - viewportRect.top;
  // 20 px right of and below the cursor, but never under the stage's
  // chrome: it paints over the board (lib/layers.ts), and would hide the
  // field and what's typed in it.
  let left = Math.max(localX + 20, chromeInsets.left + BAR_EDGE_MARGIN);
  let top = Math.max(localY + 20, chromeInsets.top + BAR_EDGE_MARGIN);
  // Inside the board's room: never off its right edge, nor under a
  // compact board's bottom row or the keyboard.
  if (room) {
    const m = BAR_EDGE_MARGIN;
    left = clampInto(left, room.x + m, room.x + room.w - field.w - m);
    top = clampInto(top, room.y + m, room.y + room.h - field.h - m);
  }

  return (
    <div
      ref={boxRef}
      style={{
        position: "absolute",
        left,
        top,
        zIndex: BOARD_Z.chatComposer,
      }}
      data-canvas-export-ignore="true"
    >
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Say something…"
        aria-label="Cursor chat"
        maxLength={200}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            const text = draft.trim();
            if (text.length > 0) onPublish(text);
            onClose();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        onBlur={() => {
          // Don't close on tab-switch / window-blur — the user may be
          // alt-tabbing to look something up. `document.hidden` is true
          // when the tab is backgrounded; in that case we leave the
          // composer open and preserve the draft. Returning to the tab
          // re-focuses the input automatically (browser default).
          if (typeof document !== "undefined" && document.hidden) return;
          onClose();
        }}
        className={`min-w-[220px] border-[1.5px] border-accent bg-surface px-2 py-1 text-sm text-text outline-none ${BAR_CORNERS}`}
        style={{
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          boxShadow: `2px 2px 0 ${HARD_SHADE}`,
        }}
      />
    </div>
  );
}

export const ChatComposer = memo(ChatComposerImpl);
