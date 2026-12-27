"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import { normalizedRect, rectUnion } from "@/lib/geometry/bbox";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyContent } from "@/lib/whiteboard/paste-text";
import { claimNextZ, claimZRange } from "@/lib/whiteboard/z-order";
import { selectToolStyles, useCanvasStore } from "../use-canvas-store";
import { colorName } from "../components/property-sections/shared";
import type { UndoToken } from "../use-undo-stack";
import { sayBoardNote } from "../lib/board-note";
import { personName } from "../lib/board-people";
import { inReadingOrder, type ListPlace } from "../lib/board-list";
import { canvasAuthor } from "../lib/canvas-author";
import { makeCard, makeFrame, makeSticky } from "../lib/create-object";
import { frameDropChange, frameMembers, placedNew, raiseOrder } from "../lib/frame-membership";
import {
  commonFrame,
  groupChoices,
  lotsInFrame,
  lotsInFrames,
  noteLots,
  type GroupBy,
  type GroupFacts,
} from "../lib/group-by";
import { isPlainKanban, kanbanCardSlot } from "../lib/kanban-columns";
import { overLimitNote } from "../lib/kanban-layout";
import { canMoveTo, moveTo, spotInFrame, spotInOpen, type ListMove } from "../lib/list-moves";
import { stickySize } from "../lib/tool-styles";
import { countObjects } from "./use-canvas-shortcuts";
import type { OfferUndo } from "./use-undo-toast";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** Putting things somewhere by name: the list's, and Sort into groups. */
export interface ListEdits {
  /** A note in `place` for each line of `text` (a card, in a column). Their ids. */
  addTo: (place: ListPlace, name: string, text: string) => string[];
  /** `ids` to `place`, as one undo step. */
  moveTo: (place: ListPlace, name: string, ids: readonly string[]) => void;
  /** `ids` in a new frame called `name`, beside what's on the board. */
  moveToNewFrame: (name: string, ids: readonly string[]) => void;
  /** The selection sorted into lots, a frame each; one frame's notes stay in it. */
  groupBy: (by: GroupBy) => void;
  /** The ways the selection can be sorted now, for the menus: with none they show no such section. */
  sorts: () => GroupBy[];
}

const BY_WORDS: Record<GroupBy, string> = {
  color: "colour",
  person: "person",
  tag: "tag",
  votes: "votes",
};

/** The longest a frame's name is in a note, characters. */
const NAME_IN_NOTE = 24;
const short = (name: string) => {
  const chars = Array.from(name);
  return chars.length <= NAME_IN_NOTE ? name : `${chars.slice(0, NAME_IN_NOTE - 1).join("")}…`;
};

/** What sorting by colour and by person goes by. A note still private is nobody's. */
export function groupFacts(authorsShown: boolean): GroupFacts {
  return {
    colorName,
    person: (o) => {
      if (!authorsShown || (o.type === "sticky" && o.privateBy)) return null;
      return o.createdByName?.trim() || (o.createdBy ? personName(o.createdBy) : null);
    },
  };
}

/** What of `chosen` Sort into groups takes, in reading order: a frame's contents for a frame. */
export function sortable(
  ids: readonly string[],
  objects: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const held = ids.some((id) => byId.get(id)?.type === "frame")
    ? frameMembers(objects, byId)
    : null;
  const chosen = new Set(ids.flatMap((id) => held?.get(id)?.map((o) => o.id) ?? [id]));
  return inReadingOrder(
    objects.filter(
      (o) => chosen.has(o.id) && (o.type === "sticky" || o.type === "card") && canMoveTo(o, byId)
    )
  );
}

export function useListEdits(params: {
  boardId: string;
  topZRef: RefObject<number>;
  /** The middle of what's in view, as a board point: where an empty board's first note goes. */
  middle: () => Vec2;
  upsertMany: (objects: WhiteboardObject[]) => void;
  pushSnapshot: () => UndoToken | null | void;
  setSelection: (ids: string[]) => void;
  fitRect: (rect: Rect, padding?: number, maxZoom?: number) => void;
  authorsShown: boolean;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  onUndoable?: OfferUndo;
  readOnly: boolean;
}): ListEdits {
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });

  return useMemo(() => {
    const onBoard = () =>
      (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === latest.current.boardId
      );

    /** `move` written as one step: what changed a version on, and over the frame it's in now. */
    const write = (move: ListMove, before: readonly WhiteboardObject[], label: string) => {
      const p = latest.current;
      if (move.kept > 0)
        sayBoardNote(`Kept ${move.kept} where ${move.kept === 1 ? "it is" : "they are"}`);
      if (move.moved === 0) return false;
      const now = new Date().toISOString();
      const was = new Map(before.map((o) => [o.id, o]));
      const next = new Map(move.changed.map((o) => [o.id, o]));
      const board = [
        ...before.map((o) => next.get(o.id) ?? o),
        ...move.changed.filter((o) => !was.has(o.id)),
      ];
      const byId = new Map(board.map((o) => [o.id, o]));
      const moved = move.changed.filter((o) => o.type !== "frame" && o.type !== "kanban");
      const under = new Set(
        moved.filter((o) => frameDropChange(o, board, byId)?.raise).map((o) => o.id)
      );
      const up = raiseOrder(moved, under);
      const z = claimZRange(p.topZRef, up.length);
      up.forEach((id, i) => {
        const o = next.get(id);
        if (o) next.set(id, { ...o, z: z + i });
      });
      const token = p.pushSnapshot();
      p.upsertMany(
        Array.from(next.values()).map((o) =>
          was.has(o.id) ? { ...o, version: o.version + 1, updatedAt: now } : o
        )
      );
      p.log(CANVAS_ACTIONS.OBJECTS_MOVED, { count: move.moved, action: "put-in" });
      const over = overLimitNote(board, moved);
      if (over) sayBoardNote(over);
      p.onUndoable?.(label, token ?? null);
      return true;
    };

    const newFrame = (z: number) => (rect: Rect, label: string) =>
      makeFrame({ boardId: latest.current.boardId, z, author: canvasAuthor() }, rect, label);
    /** Under what is on the board: it's drawn on clear ground, and what goes in it is over it. */
    const lowestZ = (objects: readonly WhiteboardObject[]) =>
      objects.reduce((z, o) => Math.min(z, o.z), 0) - 1;

    return {
      addTo: (place, name, text) => {
        const p = latest.current;
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (p.readOnly || lines.length === 0) return [];
        const before = onBoard();
        let board = before;
        const made: WhiteboardObject[] = [];
        const grown = new Map<string, WhiteboardObject>();
        const now = new Date().toISOString();
        const style = selectToolStyles(useCanvasStore.getState()).sticky;
        for (const line of lines) {
          const target = place.kind === "open" ? null : board.find((o) => o.id === place.id);
          const ctx = { boardId: p.boardId, z: claimNextZ(p.topZRef), author: canvasAuthor(), now };
          let growTo: number | null = null;
          let note: WhiteboardObject;
          if (place.kind === "column") {
            if (target?.type !== "kanban" || !isPlainKanban(target)) return [];
            const slot = kanbanCardSlot(target, place.col, board);
            if (!slot) {
              sayBoardNote("Column full: unlock the kanban to make room");
              break;
            }
            growTo = slot.growTo;
            note = makeCard(ctx, slot.rect, {
              title: line,
              status: target.columns[place.col],
              frameId: target.id,
            });
          } else {
            // As big as the notes already there: a column of small ones stays one.
            const held = target ? (frameMembers(board).get(target.id) ?? []) : [];
            const like = held.filter((o) => o.type === "sticky").pop();
            const size = like ? { w: like.w, h: like.h } : stickySize(style);
            if (place.kind === "frame" && target?.type !== "frame") return [];
            const spot =
              target?.type === "frame"
                ? spotInFrame(target, size, board)
                : { rect: spotInOpen(size, board, p.middle()), growTo: null };
            growTo = spot.growTo;
            note = makeSticky(ctx, spot.rect, { content: stickyContent(line), style });
          }
          if (target && growTo !== null) {
            const taller = { ...target, h: growTo } as WhiteboardObject;
            grown.set(target.id, taller);
            board = board.map((o) => (o.id === target.id ? taller : o));
          }
          const placed = place.kind === "column" ? note : placedNew(note, board);
          made.push(placed);
          board = [...board, placed];
        }
        if (made.length === 0) return [];
        const token = p.pushSnapshot();
        p.upsertMany([
          ...Array.from(grown.values()).map((o) => ({
            ...o,
            version: o.version + 1,
            updatedAt: now,
          })),
          ...made,
        ]);
        made.forEach((o) => p.log(CANVAS_ACTIONS.OBJECT_ADDED, { id: o.id, type: o.type }));
        p.logActivity(
          "added",
          made.length === 1 ? `Created ${made[0].type}` : `Created ${made.length} notes`
        );
        const over = overLimitNote(board, made);
        if (over) sayBoardNote(over);
        const what = made.length === 1 ? "Added" : `Added ${made.length}`;
        p.onUndoable?.(`${what} to ${short(name)}`, token ?? null);
        return made.map((o) => o.id);
      },

      moveTo: (place, name, ids) => {
        if (latest.current.readOnly || ids.length === 0) return;
        const before = onBoard();
        const move = moveTo(place, ids, before);
        if (move.moved === 0 && move.kept === 0) {
          sayBoardNote(ids.length === 1 ? "It's there already" : "They're there already");
          return;
        }
        const where = place.kind === "open" ? "out of the frames" : `to ${short(name)}`;
        write(move, before, `Moved ${countObjects(move.moved)} ${where}`);
      },

      moveToNewFrame: (name, ids) => {
        const p = latest.current;
        if (p.readOnly || ids.length === 0) return;
        const before = onBoard();
        const made = lotsInFrames([{ name, ids: [...ids] }], before, newFrame(lowestZ(before)));
        write(made, before, `Moved ${countObjects(made.moved)} to ${short(name)}`);
      },

      sorts: () => {
        const p = latest.current;
        const ids = useCanvasStore.getState().selection;
        if (p.readOnly || ids.length === 0) return [];
        return groupChoices(sortable(ids, onBoard()), groupFacts(p.authorsShown));
      },

      groupBy: (by) => {
        const p = latest.current;
        if (p.readOnly) return;
        const before = onBoard();
        const chosen = sortable(useCanvasStore.getState().selection, before);
        const lots = noteLots(by, chosen, groupFacts(p.authorsShown));
        if (lots.length < 2) {
          sayBoardNote(`Nothing to sort by ${BY_WORDS[by]}`);
          return;
        }
        const home = commonFrame(chosen, before);
        const label = (n: number) => `Sorted ${countObjects(n)} by ${BY_WORDS[by]}`;
        if (home) {
          const move = lotsInFrame(lots, home, before);
          write(move, before, label(move.moved));
          return;
        }
        const made = lotsInFrames(lots, before, newFrame(lowestZ(before)));
        if (!write(made, before, label(made.moved)) || made.frames.length === 0) return;
        p.setSelection([]);
        p.fitRect(
          made.frames.map((f) => normalizedRect(f)).reduce((a, b) => rectUnion(a, b)),
          0.08,
          1
        );
      },
    };
  }, []);
}
