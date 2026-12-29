"use client";

/**
 * Sticky-note object view. Extracted verbatim from object-renderer's
 * `case "sticky"`. Font auto-scales with the shorter dimension unless the user
 * set an explicit fontSize (lib/sticky-font), and long text steps down to fit
 * the note; a set size keeps its size and fades out at the foot instead
 * (lib/fit-text). Zoomed out past 25% (`lowDetail`) it draws its colour and
 * its first line only, which is all that reads at that size. A dot vote
 * puts its buttons or its count at the note's foot (sticky-dot-vote).
 *
 * A teammate's private note (private writing, lib/whiteboard/private-
 * writing) has no words here: it lies face down, drawn from its back with
 * "Writing…" and "Hidden until reveal", and never opens in an editor. One
 * of this person's own says "Only you" on a tab above it.
 *
 * It is drawn as a paper note (DNA-SPEC §9): its outline and its turned
 * corner are its own paper with its words' ink mixed in, so they go with
 * any colour somebody picked. The outline is a shadow inside the box, not
 * a border, which would take room from the words.
 */

import React from "react";
import type { WhiteboardSticky } from "@/lib/stores/workspace-types";
import { TiptapInlineEditor } from "../tiptap-inline-editor";
import { firstTextLine, isRichHtml } from "../../lib/object-render-utils";
import { isBlankText } from "../../lib/fresh-edits";
import { STICKY_FONT_FAMILY, STICKY_LINE_HEIGHT, STICKY_PADDING } from "../../lib/sticky-font";
import { stickyFitBox, useFitText } from "../../lib/fit-text";
import {
  NOTE_BACK,
  NOTE_INK,
  cssCorners,
  foldSize,
  inkMix,
  noteCorners,
} from "../../lib/object-ink";
import { PEN_PX, SELECTED_RING, SHEET_SHADOW } from "./drawn-parts";
import { RichContent, LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";
import { StickyDotVote } from "./sticky-dot-vote";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";

/**
 * Text that runs past the note at its size: clipped at the note's padding,
 * its last line fading out, so it never runs over the next note. Shared by
 * every such sticky (module scope, one style object).
 */
const OVERFLOW_STYLE: React.CSSProperties = {
  height: "100%",
  overflow: "hidden",
  maskImage: "linear-gradient(to bottom, #000 calc(100% - 1.2em), transparent)",
  WebkitMaskImage: "linear-gradient(to bottom, #000 calc(100% - 1.2em), transparent)",
};

/** A teammate's private note, in place of its words. */
const HIDDEN_STYLE: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "0.25em",
  opacity: 0.75,
};

/**
 * The "Only you" mark on this person's own private note: a tab hung from
 * its top edge, outside it, so it never covers the words it marks (they
 * start at the note's padding). 16 px tall, as the gap the sticky chain
 * leaves between notes (NEXT_STICKY_GAP).
 */
const ONLY_YOU_STYLE: React.CSSProperties = {
  position: "absolute",
  bottom: "100%",
  left: 8,
  height: 16,
  boxSizing: "border-box",
  padding: "0 6px",
  border: `${PEN_PX}px solid var(--note-ink)`,
  borderBottom: "none",
  borderRadius: "5px 8px 0 0 / 5px 11px 0 0",
  background: "var(--note)",
  color: "inherit",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: 12,
  lineHeight: "14px",
  pointerEvents: "none",
  whiteSpace: "nowrap",
};

/** The corner that has come up off the board, showing the note's back. */
const FOLD_STYLE: React.CSSProperties = {
  position: "absolute",
  bottom: 0,
  boxSizing: "border-box",
  border: `${PEN_PX}px solid var(--note-ink)`,
  background: inkMix("var(--note-ink)", "var(--note)", NOTE_BACK),
  pointerEvents: "none",
};

/** The strip of glue on the back of a note lying face down, over its words' own padding. */
const GLUE_STYLE: React.CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  height: 9,
  boxSizing: "border-box",
  border: `${PEN_PX}px solid var(--note-ink)`,
  borderBottomWidth: 1,
  borderRadius: "3px 5px 0 0 / 4px 3px 0 0",
  background: inkMix("var(--note-ink)", "var(--note)", NOTE_BACK),
  pointerEvents: "none",
};

/** The one line a sticky shows at low detail. */
const FIRST_LINE_STYLE: React.CSSProperties = {
  display: "block",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
};

export function StickyObject({
  object: o,
  selected,
  editing: editingProp,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onStickyNext,
  stickyNextNeedsText,
  lowDetail = false,
  dotsMine,
  dotsCount,
  selfId,
}: ObjectViewBaseProps & {
  object: WhiteboardSticky;
  /** This person's room id: whose private notes they read (theirs alone). */
  selfId?: string;
  /** Zoomed out past 25%: its colour and first line only (whiteboard-canvas). */
  lowDetail?: boolean;
  /** The chain's next sticky from this one's editor (Tab, Next): see TiptapInlineEditor. */
  onStickyNext?: (id: string, text: string, dir: "right" | "below") => boolean;
  /** Whether it has no next while it's blank: a new sticky (hooks/use-fresh-edits). */
  stickyNextNeedsText?: (id: string) => boolean;
  /** A dot vote covers it and this person places dots: theirs on it (its buttons show). */
  dotsMine?: number;
  /**
   * A dot vote covers it: the count it shows in place of its stamped one
   * (`dotVotes`), 0 for none. Unset: no vote covers it, and the stamp shows.
   */
  dotsCount?: number;
}) {
  // A teammate's private note: its colour only, and no editor.
  const hidden = isHiddenFrom(o, selfId);
  const onlyYou = !hidden && o.privateBy !== undefined;
  const editing = !!editingProp && !hidden;
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const dblClick = () => onDoubleClick?.(o.id);
  const commitEdit = (text: string) => onCommitEdit?.(o.id, text);
  const next = onStickyNext
    ? (text: string, dir: "right" | "below") => onStickyNext(o.id, text, dir)
    : undefined;
  const words = o.textColor ?? "#0b0f17";
  const fold = foldSize(o.w, o.h);
  const corners = noteCorners(fold, hidden);

  // Scales with the note's shorter side unless the user set a size
  // (lib/sticky-font, which the property bar's Auto reads too), and steps
  // down for text too long to fit (lib/fit-text: measured when the text,
  // the box or the size changes, never on a move). The editor opens at the
  // same size, so the text doesn't jump as it does.
  // At low detail nothing is measured: one line shows, at the note's size.
  const brief = lowDetail && !editing;
  const fontFamily = o.fontFamily ?? STICKY_FONT_FAMILY;
  const fit = useFitText(stickyFitBox(o), !brief);
  const fontSize = fit.fontSize;
  const text = hidden ? (
    <span data-private-hidden="" style={brief ? FIRST_LINE_STYLE : HIDDEN_STYLE}>
      <span>Writing…</span>
      {!brief && <span style={{ fontSize: "0.7em" }}>Hidden until reveal</span>}
    </span>
  ) : brief ? (
    <span data-low-detail="" style={FIRST_LINE_STYLE}>
      {firstTextLine(o.content)}
    </span>
  ) : isBlankText(o.content) ? (
    // Also for an editor's empty paragraph ("<p></p>"), which shows nothing.
    <span style={{ opacity: 0.4 }}>Sticky note</span>
  ) : isRichHtml(o.content) ? (
    <RichContent html={o.content} />
  ) : (
    o.content
  );
  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind="sticky"
      data-canvas-object-id={o.id}
      data-private={hidden ? "hidden" : onlyYou ? "mine" : undefined}
      onPointerDown={editing ? undefined : handle}
      onDoubleClick={dblClick}
      style={{
        position: "absolute",
        // `transform: translate3d` instead of left/top so the browser
        // promotes each object to its own GPU layer; left/top mutations
        // trigger layout, transform mutations only compositor work. At
        // 500 objects with frequent drags this is the difference
        // between a steady 60 fps and a stuttering 20 fps.
        ["--note" as string]: o.color || "transparent",
        ["--note-ink" as string]: inkMix(words, "var(--note)", NOTE_INK),
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        background: o.color,
        color: words,
        padding: STICKY_PADDING,
        boxSizing: "border-box",
        borderRadius: cssCorners(corners),
        fontSize,
        lineHeight: STICKY_LINE_HEIGHT,
        fontFamily,
        whiteSpace: "pre-wrap",
        wordWrap: "break-word",
        cursor: editing ? "text" : o.locked ? "default" : "move",
        userSelect: editing ? "text" : "none",
        WebkitUserSelect: editing ? "text" : "none",
        boxShadow: `inset 0 0 0 ${PEN_PX}px var(--note-ink), ${selected ? SELECTED_RING : SHEET_SHADOW}`,
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
      }}
    >
      {!brief && (
        <>
          {hidden && <span aria-hidden="true" style={GLUE_STYLE} />}
          <span
            aria-hidden="true"
            data-note-fold=""
            style={{
              ...FOLD_STYLE,
              [hidden ? "right" : "left"]: 0,
              width: fold,
              height: fold,
              borderRadius: hidden
                ? `4px 0 ${fold + 1}px 0 / 3px 0 ${fold}px 0`
                : `0 4px 0 ${fold + 1}px / 0 3px 0 ${fold}px`,
            }}
          />
        </>
      )}
      {editing ? (
        <TiptapInlineEditor
          initialText={o.content}
          onCommit={commitEdit}
          label="Sticky note text"
          background="transparent"
          color={words}
          fontSize={fontSize}
          onCommitAndNext={next}
          nextNeedsText={!!next && !!stickyNextNeedsText?.(o.id)}
          placeholder="Type an idea"
        />
      ) : fit.overflows ? (
        <div data-text-overflow="" style={OVERFLOW_STYLE}>
          {text}
        </div>
      ) : (
        text
      )}
      {o.locked && !editing && <LockBadge z={o.z} />}
      {onlyYou && !editing && !brief && (
        <span
          data-only-you=""
          aria-hidden="true"
          // Chrome, not the note: an export leaves it out.
          data-canvas-export-ignore="true"
          style={{ ...ONLY_YOU_STYLE, zIndex: o.z + 1 }}
        >
          Only you
        </span>
      )}
      {!editing && (
        <StickyDotVote
          id={o.id}
          content={o.content}
          // Too small to press zoomed out: the count only.
          mine={brief ? undefined : dotsMine}
          count={dotsCount ?? o.dotVotes ?? 0}
        />
      )}
    </div>
  );
}
