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
 */

import { memo, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { User, Calendar, Tag as TagIcon } from "lucide-react";
import type { WhiteboardCard } from "@/lib/stores/workspace-types";
import { dueLabel, isOverdue } from "../../lib/card-due";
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
        // Its box is its own: fitting its words lays out this card alone.
        contain: "layout size style",
        background: "var(--wb-card, #1e293b)",
        borderLeft: `4px solid ${accentColor}`,
        borderTop: "1px solid var(--wb-line, #475569)",
        borderRight: "1px solid var(--wb-line, #475569)",
        borderBottom: "1px solid var(--wb-line, #475569)",
        borderRadius: 6,
        boxShadow: selected
          ? "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)"
          : "0 1px 3px rgba(0,0,0,0.3)",
        cursor: editing ? "text" : o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: editing ? "text" : "none",
        WebkitUserSelect: editing ? "text" : "none",
        display: "flex",
        flexDirection: "column",
        padding: 8,
        boxSizing: "border-box",
        color: "var(--wb-ink, #e5e7eb)",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
      }}
    >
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
            padding: 8,
            background: "transparent",
            border: "none",
            outline: "2px solid var(--accent)",
            color: "var(--wb-ink, #e5e7eb)",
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
                fontSize: 13,
                fontWeight: 600,
                color: "var(--wb-ink, #f1f5f9)",
                marginBottom: 4,
                lineHeight: 1.3,
                wordWrap: "break-word",
                flexShrink: 0,
              }}
            >
              {o.title || <span style={{ opacity: 0.4 }}>Card title</span>}
            </div>
            {o.description && (
              <div
                style={{
                  fontSize: 11,
                  color: "var(--wb-soft, #94a3b8)",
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
                gap: 6,
                marginTop: "auto",
                flexShrink: 0,
                fontSize: 10,
                color: "var(--wb-soft, #94a3b8)",
              }}
            >
              {o.assignee && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: "color-mix(in srgb, var(--accent) 10%, transparent)",
                  }}
                >
                  <User style={{ width: 9, height: 9, flexShrink: 0 }} />
                  <span dir="auto" className="truncate">
                    {o.assignee}
                  </span>
                </span>
              )}
              {due && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: late ? "rgba(248,113,113,0.2)" : "rgba(245,158,11,0.1)",
                    ...(late ? { color: "var(--wb-red, #fca5a5)", fontWeight: 700 } : null),
                  }}
                  title={late ? "Overdue" : undefined}
                >
                  <Calendar style={{ width: 9, height: 9 }} />
                  {due}
                </span>
              )}
              {typeof o.points === "number" && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: "rgba(167,139,250,0.15)",
                    color: "var(--wb-violet, #c4b5fd)",
                    fontWeight: 700,
                  }}
                >
                  {o.points}pt
                </span>
              )}
              {o.status && (
                <span
                  style={{
                    // One line, whatever the length of the column's name.
                    maxWidth: "100%",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: "rgba(148,163,184,0.15)",
                  }}
                >
                  {statusLabel ?? o.status.replace(/_/g, " ")}
                </span>
              )}
              {o.tags?.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                    padding: "2px 6px",
                    borderRadius: 10,
                    background: "rgba(52,211,153,0.1)",
                    color: "var(--wb-green, #6ee7b7)",
                  }}
                >
                  <TagIcon style={{ width: 9, height: 9, flexShrink: 0 }} />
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
                top: 4,
                right: 4,
                fontSize: 8,
                color: "var(--wb-soft, #64748b)",
                textTransform: "uppercase",
                letterSpacing: 0.5,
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
