"use client";

/**
 * Card object (Phase 26) — a structured "ticket" on the canvas.
 *
 * Distinct from a sticky: a card has title + description + assignee +
 * due date + points + status. When `sourceRef.tool === "backlog"`,
 * this card is a live projection of the corresponding `Story` in
 * the workspace store. The canvas's cross-tool-sync layer handles
 * the bidirectional update on title/description/assignee/etc.; we
 * just render and provide inline-edit for the title. The chips are set
 * from the property bar while the card is selected (card-sections).
 *
 * It is drawn as an index card: a strip along its top in the card's colour
 * and a ruled line under its title.
 */

import { memo, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { WhiteboardCard } from "@/lib/stores/workspace-types";
import { dueLabel, isOverdue } from "../../lib/card-due";
import { CARD_CORNERS, cssCorners, inkMix } from "../../lib/object-ink";
import { HeadMark, LeafMark, PEN, PEN_PX, sheetShadow } from "./drawn-parts";

import { largestFitting } from "../../lib/fit-text";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The sizes a card's words go through, in twentieths (an export's too: cardWordsSvg). */
const WORDS_FULL = 20;
const WORDS_LEAST = 6;

/**
 * Keeps a card's words on the card. A long title with many details is set
 * smaller until it fits, the whole of it still there to zoom in on: it ran
 * out of the box and over what stands under it. The box keeps the size it
 * has, as a kanban stacks its cards by it and arrows end on it. `deps`: what
 * the words and the box depend on, never the card's place, so a drag
 * measures nothing. Words that fit, as most do, are only read: setting a size
 * lays the board out again, card by card, as a big one opens.
 */
function useWordsFit(ref: RefObject<HTMLElement>, deps: readonly unknown[]) {
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const setAt = (size: number) => {
      el.style.setProperty("zoom", String(size / WORDS_FULL));
    };
    const size = largestFitting(WORDS_LEAST, WORDS_FULL, (n) => {
      if (n < WORDS_FULL || el.style.getPropertyValue("zoom")) setAt(n);
      // A pixel over is rounding.
      return el.scrollHeight <= el.clientHeight + 1;
    });
    if (size !== WORDS_FULL) setAt(size ?? WORDS_LEAST);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

interface CardObjectProps {
  object: WhiteboardCard;
  selected: boolean;
  editing: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  onCommitEdit?: (text: string) => void;
  /** Its column's name, for its tag (lib/kanban-columns cardStatusLabel). */
  statusLabel?: string;
}

/** Within the pen line, so its words start 12 px in and 9 px from the other edges. */
const CARD_PADDING = "7.5px 7.5px 7.5px 10.5px";

/** The painted top of the card, over the words' own padding. */
const STRIP_STYLE: React.CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  height: 5,
  boxSizing: "border-box",
  borderBottom: `1px solid ${PEN}`,
  borderRadius: "2.5px 3.5px 0 0 / 3.5px 2.5px 0 0",
  pointerEvents: "none",
};

/** Under the title, from edge to edge as an index card is ruled. */
const TITLE_STYLE: React.CSSProperties = {
  margin: "0 -7.5px 3px -10.5px",
  padding: "0 7.5px 0 10.5px",
  borderBottom: "1px solid",
  fontSize: 13,
  fontWeight: 600,
  lineHeight: 1.3,
  wordWrap: "break-word",
};

/**
 * Room at the end of the title's first line for the tool the card came from,
 * which is at that corner. A first word too long to stand beside it starts on
 * the line under it, or it would be cut in two. Both widths are estimates.
 */
function sourceRoom(tool: string, title: string, cardWidth: number): React.CSSProperties {
  const width = 18 + Array.from(tool).length * 6;
  const firstWord = Array.from(title.trim().split(/\s/, 1)[0]).length * 7.5;
  return firstWord > cardWidth - 21 - width
    ? { float: "right", width: "100%", height: 16 }
    : { float: "right", width, height: 12 };
}

/** A mark along the card's foot, 19 px tall whatever it holds. */
const CHIP_STYLE: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  maxWidth: "100%",
  boxSizing: "border-box",
  height: 19,
  borderRadius: "4px 5px 4px 6px / 5px 4px 6px 4px",
};

/** The hole a label is tied on by. */
const HOLE_STYLE: React.CSSProperties = {
  flexShrink: 0,
  width: 5,
  height: 5,
  boxSizing: "border-box",
  border: `1px solid ${PEN}`,
  borderRadius: "50%",
  background: "var(--card)",
};

function CardObjectImpl({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  statusLabel,
}: CardObjectProps) {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (editing && taRef.current) {
      taRef.current.focus();
      taRef.current.setSelectionRange(0, taRef.current.value.length);
    }
  }, [editing]);

  const wordsRef = useRef<HTMLDivElement>(null);
  const accentColor = o.color ?? "#00f0ff";
  const due = dueLabel(o.due);
  const late = isOverdue(o);
  useWordsFit(wordsRef, [
    o.title,
    o.sourceRef?.tool,
    o.description,
    o.assignee,
    due,
    o.points,
    o.status,
    statusLabel,
    // By what they say: another tab's save gives every card a new list.
    o.tags?.join(),
    o.w,
    o.h,
    editing,
  ]);

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      data-canvas-object-kind="card"
      data-canvas-object-id={o.id}
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={onDoubleClick}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        contain: "layout size style",
        background: "var(--card)",
        border: `${PEN_PX}px solid ${PEN}`,
        borderRadius: cssCorners(CARD_CORNERS),
        boxShadow: sheetShadow(selected),
        cursor: editing ? "text" : o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        WebkitUserSelect: editing ? "text" : "none",
        userSelect: editing ? "text" : "none",
        display: "flex",
        flexDirection: "column",
        padding: CARD_PADDING,
        boxSizing: "border-box",
        color: "var(--text)",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <span aria-hidden="true" style={{ ...STRIP_STYLE, background: accentColor }} />
      {editing ? (
        <textarea
          ref={taRef}
          dir="auto"
          aria-label="Card title"
          defaultValue={o.title}
          onBlur={(e) => onCommitEdit?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onCommitEdit?.((e.target as HTMLTextAreaElement).value);
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCommitEdit?.((e.target as HTMLTextAreaElement).value);
            }
            e.stopPropagation();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            inset: 0,
            padding: CARD_PADDING,
            background: "transparent",
            border: "none",
            outline: "2px solid var(--accent)",
            color: "var(--text)",
            fontSize: 13,
            fontWeight: 600,
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            resize: "none",
            boxSizing: "border-box",
          }}
        />
      ) : (
        <>
          <div
            ref={wordsRef}
            data-card-words=""
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minHeight: 0,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                ...TITLE_STYLE,
                flexShrink: 0,
                borderColor: inkMix(accentColor, "var(--card)", 0.5),
              }}
            >
              {o.sourceRef && (
                <span aria-hidden="true" style={sourceRoom(o.sourceRef.tool, o.title, o.w)} />
              )}
              {o.title || <span style={{ opacity: 0.4 }}>Card title</span>}
            </div>
            {o.description && (
              <div
                style={{
                  fontSize: 11,
                  color: "var(--sub)",
                  marginBottom: 6,
                  lineHeight: 1.3,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  display: "-webkit-box",
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: "vertical",
                }}
              >
                {o.description}
              </div>
            )}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "6px 4px",
                marginTop: "auto",
                flexShrink: 0,
                fontSize: 12,
                lineHeight: "15px",
                color: "var(--text)",
              }}
            >
              {o.assignee && (
                <span style={CHIP_STYLE}>
                  <HeadMark name={o.assignee} />
                  <span dir="auto" className="truncate">
                    {o.assignee}
                  </span>
                </span>
              )}
              {due && (
                <span
                  style={{
                    ...CHIP_STYLE,
                    ...(late
                      ? {
                          padding: "0 3px",
                          background: "color-mix(in srgb, var(--danger) 14%, transparent)",
                          color: "var(--danger)",
                          fontWeight: 700,
                        }
                      : null),
                  }}
                  title={late ? "Overdue" : undefined}
                >
                  <LeafMark late={late} />
                  {due}
                </span>
              )}
              {typeof o.points === "number" && (
                <span
                  style={{
                    ...CHIP_STYLE,
                    justifyContent: "center",
                    minWidth: 19,
                    padding: "0 3px",
                    border: `1.25px solid ${PEN}`,
                    borderRadius: "52% 48% 50% 50% / 49% 52% 48% 51%",
                    background: "color-mix(in srgb, var(--pigment-accent3) 20%, transparent)",
                    fontWeight: 700,
                  }}
                >
                  {o.points}pt
                </span>
              )}
              {o.status && (
                <span
                  style={{
                    ...CHIP_STYLE,
                    // One line, whatever the length of the column's name.
                    display: "block",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    padding: "2px 3px",
                    background: "color-mix(in srgb, var(--text) 11%, transparent)",
                  }}
                >
                  {statusLabel ?? o.status.replace(/_/g, " ")}
                </span>
              )}
              {o.tags?.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  style={{
                    ...CHIP_STYLE,
                    padding: "0 4px",
                    border: `1px solid ${PEN}`,
                    borderRadius: "8px 3px 4px 8px / 9px 4px 3px 9px",
                    background: "color-mix(in srgb, var(--pigment-success) 14%, transparent)",
                  }}
                >
                  <span aria-hidden="true" style={HOLE_STYLE} />
                  <span dir="auto" className="truncate">
                    {tag}
                  </span>
                </span>
              ))}
            </div>
          </div>
          {o.sourceRef && (
            <div
              aria-label={`Linked to ${o.sourceRef.tool}`}
              title={`Linked to ${o.sourceRef.tool}`}
              style={{
                position: "absolute",
                top: 8,
                right: 7,
                fontSize: 12,
                lineHeight: "16px",
                color: "var(--sub)",
              }}
            >
              ↳ {o.sourceRef.tool}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export const CardObject = memo(CardObjectImpl);
