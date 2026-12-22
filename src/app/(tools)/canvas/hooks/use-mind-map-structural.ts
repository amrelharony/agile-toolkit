"use client";

import { useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import { mindMapBranch, mindMapFamily } from "@/lib/whiteboard/mind-map-layout";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { claimNextZ } from "@/lib/whiteboard/z-order";
import { useCanvasStore } from "../use-canvas-store";
import { readBoardSafeRect } from "../lib/board-safe-rect";
import { canvasAuthor } from "../lib/canvas-author";
import { makeMindMapNode } from "../lib/create-object";
import { isBlankText } from "../lib/fresh-edits";
import {
  addTopic,
  closedUp,
  foldTopic,
  moveTopic,
  promoteTopic,
  withTopicText,
  writeTopic,
  type TopicSide,
} from "../lib/mind-map-edit";
import { lastPressWasTouch } from "./use-edit-on-touch";

export type MindMapAction = "child" | "sibling" | "promote";

/**
 * Whether `action` on `node` changes its mind map's tree. A root has no
 * siblings, and neither a root nor a first-level node can be promoted:
 * for those the callback below only commits the node's text.
 */
export function mindMapActionChangesTree(
  node: WhiteboardMindMapNode,
  action: MindMapAction,
  objectsById: ReadonlyMap<string, WhiteboardObject>
): boolean {
  if (action === "child") return true;
  if (action === "sibling") return !!node.parentNodeId;
  // The parent as the callback finds it: a node of the same mind map.
  const parent = node.parentNodeId ? objectsById.get(node.parentNodeId) : undefined;
  return (
    parent?.type === "mindMapNode" && parent.mindMapId === node.mindMapId && !!parent.parentNodeId
  );
}

export interface MindMapEdits {
  /**
   * Tab, Enter and Shift+Tab in a topic's editor, the edit bar's and the
   * More sheet's Child, Sibling and Promote, and the + buttons: saves
   * `text`, then
   *
   *   - `child`    adds a topic under it (on `side` of a root),
   *   - `sibling`  adds one right after it (a root has none),
   *   - `promote`  moves it up a level (not from the first).
   *
   * A new topic is selected, opened and brought into view. One still
   * blank adds nothing: Enter there ends the run instead, so the last
   * Enter of a brainstorm leaves no empty topic behind, and Tab indents
   * it, under the topic it came after.
   */
  structural: (nodeId: string, action: MindMapAction, text: string, side?: TopicSide) => void;
  /** An editor closed with `text`. A topic just added and left blank goes. */
  commitText: (nodeId: string, text: string) => void;
  /** Folds a topic's branch away, or opens it out. */
  setCollapsed: (nodeId: string, collapsed: boolean) => void;
}

/**
 * A mind map's own edits (lib/mind-map-edit has what each saves). Each is
 * one undo step, its tidy-up included, and the root stays where it is.
 */
export function useMindMapStructural(params: {
  boardId: string;
  readOnly: boolean;
  topZRef: MutableRefObject<number>;
  viewportRef: RefObject<HTMLElement | null>;
  size: { w: number; h: number };
  compactBoard: boolean;
  upsertMany: (objs: WhiteboardObject[]) => void;
  removeMany: (ids: string[]) => void;
  setSelection: (ids: string[]) => void;
  setEditingObjectId: (id: string | null) => void;
  setCamera: (cam: Camera) => void;
  pushSnapshot: () => void;
  logActivity: (kind: string, summary: string) => void;
}): MindMapEdits {
  const latest = useRef(params);
  latest.current = params;
  // The topic last added here, while nothing has been written in it.
  const blankRef = useRef<{ id: string; from: string } | null>(null);

  return useMemo<MindMapEdits>(() => {
    const mapOf = (nodeId: string) => {
      const objects = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === latest.current.boardId
      );
      const node = objects.find((o) => o.id === nodeId);
      return node?.type === "mindMapNode"
        ? { node, family: mindMapFamily(objects, node.mindMapId) }
        : null;
    };
    const endEdit = (nodeId: string) => {
      if (useCanvasStore.getState().editingObjectId === nodeId) {
        latest.current.setEditingObjectId(null);
      }
    };
    const save = (topics: WhiteboardObject[]) => {
      if (topics.length === 0) return;
      latest.current.pushSnapshot();
      latest.current.upsertMany(topics);
    };
    /** A topic added here and still blank: `id`'s, or null once it says something. */
    const blank = (nodeId: string, family: readonly WhiteboardMindMapNode[]) => {
      const held = blankRef.current;
      if (held?.id !== nodeId) return null;
      const kept = mindMapBranch(nodeId, family).length > 0;
      return kept || !isBlankText(family.find((n) => n.id === nodeId)?.text ?? "") ? null : held;
    };
    /** Takes it off again, in the step that added it, and goes back to where it came from. */
    const dropBlank = (
      held: { id: string; from: string },
      family: readonly WhiteboardMindMapNode[]
    ) => {
      const { removeMany, upsertMany, setSelection } = latest.current;
      blankRef.current = null;
      endEdit(held.id);
      removeMany([held.id]);
      const settled = closedUp(family, new Set([held.id]), new Date().toISOString());
      if (settled.length > 0) upsertMany(settled);
      const { selection } = useCanvasStore.getState();
      if (selection.length === 0 || selection.includes(held.id)) setSelection([held.from]);
    };

    const commitText = (nodeId: string, text: string) => {
      if (latest.current.readOnly) return endEdit(nodeId);
      const map = mapOf(nodeId);
      if (!map) return endEdit(nodeId);
      const held = isBlankText(text) ? blank(nodeId, map.family) : null;
      if (held) return dropBlank(held, map.family);
      if (blankRef.current?.id === nodeId) blankRef.current = null;
      const topics = writeTopic(map.family, nodeId, text, new Date().toISOString());
      save(topics);
      if (topics.length > 0) {
        const said = text.trim().slice(0, 40);
        latest.current.logActivity(
          "edited",
          said ? `Edited topic: "${said}${text.trim().length > 40 ? "…" : ""}"` : "Cleared a topic"
        );
      }
      endEdit(nodeId);
    };

    const structural: MindMapEdits["structural"] = (nodeId, action, text, side) => {
      const { boardId, topZRef, setSelection, setEditingObjectId, readOnly } = latest.current;
      const map = readOnly ? null : mapOf(nodeId);
      if (!map) return setEditingObjectId(null);
      const { node, family } = map;
      const now = new Date().toISOString();
      const stillBlank = isBlankText(text) && blank(nodeId, family);
      if (stillBlank && action === "sibling") return dropBlank(stillBlank, family);
      if (stillBlank && action === "child") {
        // Tab there indents it instead: under the topic it came after.
        const topics = moveTopic(family, nodeId, stillBlank.from, now);
        if (topics) save(topics);
        return;
      }
      const written = node.text === text ? node : withTopicText(node, text, now);
      const current = family.map((n) => (n.id === nodeId ? written : n));
      const saved = (topics: WhiteboardMindMapNode[]) =>
        written === node || topics.some((n) => n.id === nodeId) ? topics : [...topics, written];

      if (action === "promote") {
        const topics = promoteTopic(current, nodeId, now);
        save(saved(topics ?? []));
        setSelection([nodeId]);
        // A finger has no Tab or Enter to go on with: its edit stays
        // open, as after Child and Sibling, and Done ends it.
        setEditingObjectId(topics && lastPressWasTouch() ? nodeId : null);
        return;
      }
      const added = addTopic(
        current,
        nodeId,
        action,
        (start) =>
          makeMindMapNode(
            { boardId, z: claimNextZ(topZRef), author: canvasAuthor(), now },
            { x: node.x, y: node.y },
            { ...start, mindMapId: node.mindMapId }
          ),
        now,
        side
      );
      if (!added) {
        // Enter in the root: it has no siblings, so it only saves its text.
        save(saved([]));
        setEditingObjectId(null);
        return;
      }
      save(saved(added.save));
      latest.current.logActivity("added", "Added a topic");
      blankRef.current = { id: added.id, from: nodeId };
      setSelection([added.id]);
      setEditingObjectId(added.id);
      const made = added.save.find((n) => n.id === added.id);
      const { camera } = useCanvasStore.getState();
      const { viewportRef, size, compactBoard, setCamera } = latest.current;
      const next = made
        ? panRectIntoView(camera, made, readBoardSafeRect(viewportRef.current, size, compactBoard))
        : camera;
      if (next !== camera) setCamera(next);
    };

    return {
      structural,
      commitText,
      setCollapsed: (nodeId, collapsed) => {
        const map = latest.current.readOnly ? null : mapOf(nodeId);
        if (map) save(foldTopic(map.family, nodeId, collapsed, new Date().toISOString()));
      },
    };
  }, []);
}
