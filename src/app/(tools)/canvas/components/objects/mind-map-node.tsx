"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import type { Rect } from "@/lib/geometry/bbox";
import { ring } from "@/lib/ink/pen";
import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";
import { inkOnLight } from "@/lib/whiteboard/paper-ink";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBoardPaper } from "../../hooks/use-board-paper";
import { useEditSession, type EditSession } from "../../hooks/use-edit-session";
import { TOPIC_FONT, TOPIC_LINE_HEIGHT, TOPIC_PADDING, topicFont } from "../../lib/mind-map-edit";
import { BUBBLE_CORNERS, PUFFS, SHEET_CORNERS, cssCorners, inkMix } from "../../lib/object-ink";
import { editorFontFit } from "../../lib/touch-text";
import { WORLD_CORNER_TOUCH_HIT_CLASS } from "../../lib/touch-hit";
import { COUNT_FONT, SELECTED_RING, TOPIC_SHADOW } from "./drawn-parts";

/**
 * Rendered as a slip of paper with the node's text centered, outlined in its
 * branch's colour. Root nodes (no parentNodeId) are a thought bubble with a
 * double outline, so they read as the anchor of the map.
 *
 * Inline edit reuses the same textarea + IME pattern as the original
 * sticky InlineEditor — no Tiptap here yet because mind-map nodes are
 * single-line labels in practice and the extra weight isn't worth it.
 */
export type MindMapAction = "child" | "sibling" | "promote";

/** The collapse toggle's size, px (world). */
const TOGGLE_PX = 22;
/** How far it hangs out past the node's padding edge, up and to the right. */
const TOGGLE_OUT_PX = 10;
/** A selected node's border, px: the toggle is placed from inside it. */
const SELECTED_BORDER_PX = 2;

const TOGGLE_STYLE: CSSProperties = {
  position: "absolute",
  top: -TOGGLE_OUT_PX,
  right: -TOGGLE_OUT_PX,
  width: TOGGLE_PX,
  height: TOGGLE_PX,
  boxSizing: "border-box",
  borderRadius: "52% 48% 50% 50% / 49% 52% 48% 51%",
  background: "var(--card)",
  border: "1.5px solid var(--text)",
  color: "var(--text)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontFamily: COUNT_FONT,
  fontSize: 12,
  fontWeight: 600,
  zIndex: 2,
};

/** A fold's mark in the toggle's ring: closed it points on, open it points down. */
function FoldMark({ closed }: { closed: boolean }) {
  return (
    <svg viewBox="0 0 12 12" width={12} height={12} aria-hidden="true" focusable="false">
      <path
        d={closed ? "M4.4 2.6Q6.6 4.4 8 6Q6.4 7.9 4.3 9.4" : "M2.6 4.4Q4.4 6.6 6 8Q7.9 6.4 9.4 4.3"}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PUFF_BOX = { w: 26, h: 20 };
const PUFF_PATHS = PUFFS.map((p, i) => ring(p.x, p.y, p.rx, p.ry, -2 + i, 0.3));

/** The puffs a thought bubble trails, under its left end. */
function Puffs({ ink, paper }: { ink: string; paper: string }) {
  return (
    <svg
      viewBox={`0 0 ${PUFF_BOX.w} ${PUFF_BOX.h}`}
      width={PUFF_BOX.w}
      height={PUFF_BOX.h}
      // From the outside of the bubble's own line.
      style={{ position: "absolute", left: -2, top: "calc(100% + 2px)", pointerEvents: "none" }}
      aria-hidden="true"
      focusable="false"
    >
      {PUFF_PATHS.map((d, i) => (
        <path key={i} d={d} style={{ fill: paper, stroke: ink }} strokeWidth={1.6} />
      ))}
    </svg>
  );
}

/**
 * Where a selected node's collapse toggle is drawn, world px (the node
 * unturned): on its top-right corner. A finger's resize handles keep
 * their targets off it (lib/handle-subset handlesOver).
 */
export function collapseToggleBox(o: Pick<WhiteboardMindMapNode, "x" | "y" | "w">): Rect {
  return {
    x: o.x + o.w - SELECTED_BORDER_PX + TOGGLE_OUT_PX - TOGGLE_PX,
    y: o.y + SELECTED_BORDER_PX - TOGGLE_OUT_PX,
    w: TOGGLE_PX,
    h: TOGGLE_PX,
  };
}

export function MindMapNode({
  object,
  selected,
  editing,
  hasChildren,
  branchColor,
  foldedCount,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onStructuralAction,
  onMutate,
}: {
  object: WhiteboardMindMapNode;
  selected: boolean;
  editing: boolean;
  /** True when this node has at least one child mind-map node. The
   * collapse toggle only renders when true (a childless leaf has
   * nothing to collapse). */
  hasChildren: boolean;
  /** Its colour, or its branch's (lib/whiteboard/mind-map-layout branchColors). */
  branchColor?: string;
  /** How many topics it hides, while collapsed: its toggle says so, selected or not. */
  foldedCount?: number;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  onCommitEdit?: (text: string) => void;
  /** Called from inside the inline editor when the user presses Tab
   * (child), Enter (sibling), or Shift+Tab (promote). The action's
   * text param is whatever was in the editor at the time so the
   * parent can commit-and-act in one undo step. */
  onStructuralAction?: (action: MindMapAction, committedText: string) => void;
  /** Patch the node's own fields (e.g. collapse toggle). Used for
   * non-structural edits that the parent doesn't need to coordinate. */
  onMutate?: (patch: Partial<WhiteboardObject>) => void;
}) {
  const isRoot = !object.parentNodeId;
  const { fontSize, fontWeight } = topicFont(isRoot);
  const own = isRoot ? object.color : branchColor;
  const paper = useBoardPaper();
  // As its limb is drawn (mind-map-edges).
  const ink = own
    ? paper === "light"
      ? inkOnLight(own)
      : own
    : isRoot
      ? "var(--accent)"
      : "var(--border)";
  const bg = own || isRoot ? inkMix(own ?? "var(--accent)", "var(--card)", 0.16) : "var(--card)";
  // The border is the room its words were measured in; the rest of the line is drawn inside it.
  const line = isRoot
    ? `inset 0 0 0 2px ${bg}, inset 0 0 0 3.2px ${ink}`
    : `inset 0 0 0 0.6px ${ink}`;
  const folded = !!object.collapsed && hasChildren;

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), which announces
    // the selection — see use-contextual-shortcuts / whiteboard-canvas.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.();
      }}
      data-canvas-object-kind="mindMapNode"
      data-canvas-object-id={object.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${object.x}px, ${object.y}px, 0)${object.rotation ? ` rotate(${object.rotation}deg)` : ""}`,
        width: object.w,
        height: object.h,
        background: bg,
        border: `${selected ? SELECTED_BORDER_PX : isRoot ? 2 : 1}px solid ${ink}`,
        borderRadius: cssCorners(isRoot ? BUBBLE_CORNERS : SHEET_CORNERS),
        boxShadow: `${line}, ${selected ? SELECTED_RING : TOPIC_SHADOW}`,
        color: "var(--text)",
        // What lib/mind-map-edit measures a topic's height with.
        fontFamily: TOPIC_FONT,
        fontSize,
        fontWeight,
        lineHeight: TOPIC_LINE_HEIGHT,
        padding: TOPIC_PADDING,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        cursor: editing ? "text" : object.locked ? "default" : "move",
        zIndex: object.z,
        opacity: object.locked ? 0.85 : 1,
        userSelect: editing ? "text" : "none",
        WebkitUserSelect: editing ? "text" : "none",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
      }}
    >
      {isRoot && <Puffs ink={ink} paper={bg} />}
      {editing ? (
        <NodeEditor
          initial={object.text}
          fontSize={fontSize}
          onCommit={(t) => onCommitEdit?.(t)}
          onStructuralAction={onStructuralAction}
        />
      ) : (
        object.text || <span style={{ opacity: 0.4 }}>{isRoot ? "Topic" : "Idea"}</span>
      )}
      {/* Collapse/expand toggle — for a selected topic with children, and
          for a collapsed one always, with how many it hides: they are
          nowhere else to be seen. */}
      {!editing && folded && !onMutate && (
        <span
          role="img"
          aria-label={`${foldedCount ?? ""} topics hidden`.trim()}
          style={TOGGLE_STYLE}
        >
          {foldedCount}
        </span>
      )}
      {!editing && hasChildren && (selected || folded) && onMutate && (
        <button
          type="button"
          // 44 px on screen to a finger, drawn as it is, grown out over the
          // board rather than into the node (lib/touch-hit).
          className={WORLD_CORNER_TOUCH_HIT_CLASS}
          aria-label={object.collapsed ? "Expand children" : "Collapse children"}
          title={folded ? `Show ${foldedCount} topic${foldedCount === 1 ? "" : "s"}` : "Collapse"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onMutate({ collapsed: !object.collapsed } as Partial<WhiteboardObject>);
          }}
          style={{ ...TOGGLE_STYLE, cursor: "pointer" }}
        >
          {folded && foldedCount ? foldedCount : <FoldMark closed={!!object.collapsed} />}
        </button>
      )}
    </div>
  );
}

/**
 * Single-line inline editor for a mind-map node label. Reuses the IME
 * + commit semantics from the original sticky InlineEditor: focus +
 * select on mount, Enter / Esc / blur commit. Shift+Enter inserts a
 * newline so multi-line nodes are possible but not the default.
 *
 * On a touch screen the node's text (12 or 14 px) is set at 16 px and
 * scaled back down to its own size, as InlineEditor's is (lib/touch-text's
 * editorFontFit): iOS doesn't zoom in, and the text doesn't grow in its
 * bubble on each Child, Sibling or Promote.
 */
function NodeEditor({
  initial,
  fontSize,
  onCommit,
  onStructuralAction,
}: {
  initial: string;
  /** The node's text size, px. */
  fontSize: number;
  onCommit: (text: string) => void;
  onStructuralAction?: (action: MindMapAction, committedText: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const coarse = useMediaQuery("(pointer: coarse)");
  const fit = editorFontFit(fontSize, coarse);
  // Drawn at `s`: the box, its padding and its outline that much larger,
  // centred in the bubble as it was (it overflows the bubble's flex box
  // evenly, and scales about its middle back into it).
  const s = fit.scale;
  const valueRef = useRef(initial);
  // Latch: once a structural action fires (Tab/Enter/Shift+Tab),
  // skip the onBlur commit. Without this guard, the upcoming
  // setEditingObjectId(null) blurs the textarea, which fires
  // onBlur, which calls onCommit AGAIN — producing a second
  // text-update + a duplicate undo entry.
  const structuralFiredRef = useRef(false);
  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(0, ta.value.length);
  }, []);
  // BUG-RD3-mind-map-node-1: the latch is set BEFORE the call so a
  // synchronous blur during the action doesn't double-commit, and reset
  // if the parent throws (the action never persisted, yet the latch
  // would block every future onBlur — typing in this editor would
  // silently be dropped until unmount). It's reset after the action too:
  // a node promoted on a touch screen keeps this editor open
  // (use-mind-map-structural), and its next blur must commit.
  const structuralRef = useRef(onStructuralAction);
  structuralRef.current = onStructuralAction;
  const tryStructural = (kind: MindMapAction) => {
    const run = structuralRef.current;
    if (!run) return;
    structuralFiredRef.current = true;
    try {
      run(kind, valueRef.current);
    } catch (err) {
      structuralFiredRef.current = false;
      throw err;
    }
    queueMicrotask(() => {
      structuralFiredRef.current = false;
    });
  };
  const tryRef = useRef(tryStructural);
  tryRef.current = tryStructural;
  // The edit bar's Child, Sibling and Promote (a touch keyboard has no Tab).
  const hasStructural = !!onStructuralAction;
  const session = useMemo<EditSession | null>(
    () => (hasStructural ? { mindMap: { run: (kind) => tryRef.current(kind) } } : null),
    [hasStructural]
  );
  useEditSession(session);
  return (
    <textarea
      ref={ref}
      dir="auto"
      aria-label="Mind-map node text"
      maxLength={500}
      defaultValue={initial}
      onChange={(e) => {
        const native = e.nativeEvent as InputEvent;
        if (native && native.isComposing) return;
        valueRef.current = e.target.value;
      }}
      onCompositionEnd={(e) => {
        valueRef.current = (e.target as HTMLTextAreaElement).value;
      }}
      onBlur={() => {
        if (structuralFiredRef.current) return;
        onCommit(valueRef.current);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        // Mind-map structural keys take priority over the plain
        // commit path when a handler is supplied (i.e. we're inside
        // a mind-map node, not a generic sticky/text edit). Return is
        // a sibling on a touch keyboard too.
        if (onStructuralAction) {
          if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            tryStructural("child");
            e.stopPropagation();
            return;
          }
          if (e.key === "Tab" && e.shiftKey) {
            e.preventDefault();
            tryStructural("promote");
            e.stopPropagation();
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            tryStructural("sibling");
            e.stopPropagation();
            return;
          }
        }
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          onCommit(valueRef.current);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onCommit(valueRef.current);
        }
        // Stop bubble so canvas-level shortcuts (V, N, R, …) don't
        // fire while the user is typing letters that happen to be
        // tool keys.
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // Set at 16 px itself on touch: out from under the board's floor.
      data-own-font={s < 1 ? "" : undefined}
      style={{
        ...(s < 1
          ? {
              width: `${100 / s}%`,
              height: `${100 / s}%`,
              flexShrink: 0,
              transform: `scale(${s})`,
              fontSize: fit.fontSize,
            }
          : { width: "100%", height: "100%", fontSize: "inherit" }),
        background: "transparent",
        color: "inherit",
        fontFamily: "inherit",
        fontWeight: "inherit",
        textAlign: "inherit",
        border: "none",
        outline: `${2 / s}px solid var(--accent)`,
        outlineOffset: -1 / s,
        borderRadius: 6 / s,
        padding: 4 / s,
        boxSizing: "border-box",
        resize: "none",
      }}
    />
  );
}
