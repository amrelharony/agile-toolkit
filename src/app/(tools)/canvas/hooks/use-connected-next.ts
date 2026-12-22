"use client";

import { useCallback, useMemo, type MutableRefObject, type RefObject } from "react";
import type { Camera, Rect, Vec2 } from "@/lib/geometry/bbox";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { isShapeObject, shapeKindOf, type ShapeKindId } from "@/lib/whiteboard/shape-kinds";
import { claimZRange } from "@/lib/whiteboard/z-order";
import { SHAPE_DEFAULT } from "../constants";
import { selectToolStyles, useCanvasStore } from "../use-canvas-store";
import { stickySize } from "../lib/tool-styles";
import type { UndoToken } from "../use-undo-stack";
import { readBoardSafeRect } from "../lib/board-safe-rect";
import { canvasAuthor } from "../lib/canvas-author";
import {
  makeConnector,
  makeLine,
  makeShape,
  makeSticky,
  makeWidget,
  type CreateContext,
} from "../lib/create-object";
import { withFrameId } from "../lib/frame-membership";
import { holdsEnds, sideSpot, spotPoint } from "../lib/stuck-ends";
import { endFields } from "@/lib/whiteboard/stuck-line";
import { shapeSize } from "../lib/more-shapes";
import {
  droppedShapeRect,
  isFlowBox,
  nextShapeRect,
  oppositeSide,
  type FlowBox,
  type Side,
} from "../lib/next-shape";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** What a connector let go on bare board can be given to go to. */
export type DropKind = ShapeKindId | "sticky" | "same" | "arrow";

export interface ConnectedNext {
  /**
   * The next box off `side` of `id`, like it (its kind, size and look, no
   * words), joined to it and open for its words. From its editor, `text`
   * is committed first. False when `id` can't have one.
   */
  next: (id: string, side: Side, text?: string) => boolean;
  /**
   * A new box where a connector pulled from `side` of `fromId` was let go,
   * joined to it. "same": like `fromId`. "arrow": no box, an arrow from
   * that side to there.
   */
  place: (fromId: string, side: Side, at: Vec2, kind: DropKind) => boolean;
}

/** A new box that looks like `src`, blank, in `rect`. */
function boxLike(ctx: CreateContext, src: FlowBox, rect: Rect): FlowBox {
  if (src.type === "sticky") {
    return {
      ...makeSticky(ctx, rect, {
        style: { color: src.color, fontSize: src.fontSize, fontFamily: src.fontFamily },
      }),
      ...(src.textColor ? { textColor: src.textColor } : {}),
    };
  }
  if (src.type === "diagramShape") {
    const made = makeWidget(ctx, "diagramShape", rect, { diagramKind: src.kind });
    return {
      ...made,
      ...rect,
      ...(src.fill ? { fill: src.fill } : {}),
      ...(src.stroke ? { stroke: src.stroke } : {}),
    } as FlowBox;
  }
  return {
    ...makeShape(ctx, shapeKindOf(src), rect, {
      fill: src.fill ?? null,
      stroke: src.stroke ?? "#94a3b8",
      strokeWidth: src.strokeWidth ?? 1.5,
      dashed: !!src.dashed,
    }),
    ...(src.contentColor ? { contentColor: src.contentColor } : {}),
    ...(src.opacity ? { opacity: src.opacity } : {}),
  };
}

/**
 * Building a flowchart without the Connector tool: the next box and its
 * arrow in one step (lib/next-shape says where), from the + buttons of a
 * selected shape, Mod+Arrow, Tab in its editor, and a connector pulled out
 * to bare board. One undo step; the view pans only if the new box would
 * land outside the board's safe rect.
 */
export function useConnectedNext(params: {
  boardId: string;
  readOnly: boolean;
  topZRef: MutableRefObject<number>;
  viewportRef: RefObject<HTMLElement | null>;
  size: { w: number; h: number };
  compactBoard: boolean;
  commitEdit: (id: string, text: string) => void;
  upsertMany: (objs: WhiteboardObject[]) => void;
  pushSnapshot: () => UndoToken | null;
  setSelection: (ids: string[]) => void;
  setEditingObjectId: (id: string | null) => void;
  setCamera: (cam: Camera) => void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
}): ConnectedNext {
  const {
    boardId,
    readOnly,
    topZRef,
    viewportRef,
    size,
    compactBoard,
    commitEdit,
    upsertMany,
    pushSnapshot,
    setSelection,
    setEditingObjectId,
    setCamera,
    log,
    logActivity,
  } = params;

  const onBoard = useCallback(
    () =>
      (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === boardId),
    [boardId]
  );

  /** Adds what `make` returns joined to `src`, selects it and opens it for its words. */
  const add = useCallback(
    (
      src: WhiteboardObject,
      ends: { fromAnchor: Side; toAnchor: Side | "auto" },
      make: (ctx: CreateContext) => WhiteboardObject
    ) => {
      const z = claimZRange(topZRef, 2);
      const author = canvasAuthor();
      const box = withFrameId(make({ boardId, z, author }), onBoard());
      const wire = {
        ...makeConnector({ boardId, z: z + 1, author }, { fromId: src.id, toId: box.id }),
        ...ends,
      };
      pushSnapshot();
      upsertMany([box, wire]);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { id: box.id, type: box.type });
      logActivity("added", `Created ${box.type} and connector`);
      setSelection([box.id]);
      setEditingObjectId(box.id);
      const camera = useCanvasStore.getState().camera;
      const next = panRectIntoView(
        camera,
        box,
        readBoardSafeRect(viewportRef.current, size, compactBoard)
      );
      if (next !== camera) setCamera(next);
      return true;
    },
    [
      boardId,
      topZRef,
      onBoard,
      pushSnapshot,
      upsertMany,
      log,
      logActivity,
      setSelection,
      setEditingObjectId,
      viewportRef,
      size,
      compactBoard,
      setCamera,
    ]
  );

  const next = useCallback(
    (id: string, side: Side, text?: string) => {
      if (readOnly) return false;
      const src = onBoard().find((o) => o.id === id);
      if (!isFlowBox(src) || src.locked) return false;
      if (text !== undefined) commitEdit(id, text);
      const rect = nextShapeRect(src, side, onBoard());
      return add(src, { fromAnchor: side, toAnchor: oppositeSide[side] }, (ctx) =>
        boxLike(ctx, src, rect)
      );
    },
    [readOnly, onBoard, commitEdit, add]
  );

  const place = useCallback(
    (fromId: string, side: Side, at: Vec2, kind: DropKind) => {
      if (readOnly) return false;
      const src = onBoard().find((o) => o.id === fromId);
      if (!src) return false;
      const styles = selectToolStyles(useCanvasStore.getState());
      if (kind === "arrow") {
        const from = spotPoint(src, sideSpot[side]);
        const ctx = { boardId, z: claimZRange(topZRef, 1), author: canvasAuthor() };
        const arrow = {
          ...makeLine(ctx, "arrow", from, styles.line),
          w: at.x - from.x,
          h: at.y - from.y,
          ...(holdsEnds(src) ? endFields("start", { id: src.id, at: sideSpot[side] }) : {}),
        };
        pushSnapshot();
        upsertMany([withFrameId(arrow, onBoard())]);
        log(CANVAS_ACTIONS.OBJECT_ADDED, { id: arrow.id, type: arrow.type });
        logActivity("added", "Created arrow");
        setSelection([arrow.id]);
        return true;
      }
      const ends = { fromAnchor: side, toAnchor: "auto" as const };
      const drop = (s: { w: number; h: number }) => droppedShapeRect(src, at, s);
      if (kind === "same" && isFlowBox(src)) {
        return add(src, ends, (ctx) => boxLike(ctx, src, drop(src)));
      }
      if (kind === "sticky") {
        return add(src, ends, (ctx) =>
          makeSticky(ctx, drop(stickySize(styles.sticky)), { style: styles.sticky })
        );
      }
      const shape = kind === "same" ? "rect" : kind;
      return add(src, ends, (ctx) => {
        const box = makeShape(ctx, shape, drop(shapeSize(shape, SHAPE_DEFAULT)), styles.shape);
        // In the source shape's own look, so a flowchart stays one colour.
        return isShapeObject(src)
          ? boxLike(ctx, { ...src, type: box.type, variant: box.variant }, box)
          : box;
      });
    },
    [
      readOnly,
      onBoard,
      add,
      boardId,
      topZRef,
      pushSnapshot,
      upsertMany,
      log,
      logActivity,
      setSelection,
    ]
  );

  return useMemo(() => ({ next, place }), [next, place]);
}
