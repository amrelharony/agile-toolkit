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

import { memo, useEffect, useRef, useState } from "react";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { BAR_EDGE_MARGIN } from "./property-panel";

interface ChatComposerProps {
  /** Screen-coords (client-relative) anchor for the textbox. */
  screen: { x: number; y: number };
  /** Viewport rect — used to translate `screen` to local-relative
   * positioning inside the absolute-positioned canvas. */
  viewportRect: { left: number; top: number };
  /** How far the stage's chrome (board toolbar, tag row, tool rail)
   * reaches into the board, px (useStageChromeInsets). */
  chromeInsets?: ChromeInsets;
  /** Publish a chat bubble on the realtime channel. */
  onPublish: (text: string) => void;
  onClose: () => void;
}

function ChatComposerImpl({
  screen,
  viewportRect,
  chromeInsets = NO_CHROME_INSETS,
  onPublish,
  onClose,
}: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const localX = screen.x - viewportRect.left;
  const localY = screen.y - viewportRect.top;
  // 20 px right of and below the cursor, but never under the stage's
  // chrome: it paints over the board (lib/layers.ts), and would hide the
  // field and what's typed in it.
  const left = Math.max(localX + 20, chromeInsets.left + BAR_EDGE_MARGIN);
  const top = Math.max(localY + 20, chromeInsets.top + BAR_EDGE_MARGIN);

  return (
    <div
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
        className="bg-surface/95 border border-accent rounded-lg px-2 py-1 text-sm text-text outline-none shadow-lg min-w-[220px]"
        style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif" }}
      />
    </div>
  );
}

export const ChatComposer = memo(ChatComposerImpl);
