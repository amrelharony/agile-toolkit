"use client";

import { useCallback } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  hasStamp,
  takesStamps,
  withStamp,
  withStamps,
  type StampEmoji,
} from "@/lib/whiteboard/stamps";
import { canvasAuthorInPublic } from "../lib/canvas-author";
import { useCanvasStore } from "../use-canvas-store";

/**
 * This person's stamps (lib/whiteboard/stamps): on the selection, from
 * its menus, and on one object, from a stamp already on it. One they have
 * on all of it comes off; else it goes on what hasn't got it. A lock
 * doesn't stop it, as it changes nothing of the object, and it takes no
 * undo step: the same press takes it back.
 */
export function useStamps({
  upsertMany,
  log,
  readOnly,
}: {
  upsertMany: (objects: WhiteboardObject[]) => void;
  log: ReturnType<typeof useHistoryLogger>["log"];
  readOnly: boolean;
}) {
  const stampObjects = useCallback(
    (ids: readonly string[], emoji: StampEmoji) => {
      const me = canvasAuthorInPublic();
      if (readOnly || !me) return;
      const wanted = new Set(ids);
      const on = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => wanted.has(o.id) && takesStamps(o)
      );
      const missing = on.filter((o) => !hasStamp(o, me.id, emoji));
      const changed = missing.length > 0 ? missing : on;
      if (changed.length === 0) return;
      const now = new Date().toISOString();
      upsertMany(
        changed.map((o) => ({
          ...withStamps(o, withStamp(o, me, emoji, missing.length > 0)),
          version: o.version + 1,
          updatedAt: now,
        }))
      );
      log(CANVAS_ACTIONS.OBJECT_UPDATED, { count: changed.length, action: "stamp" });
    },
    [upsertMany, log, readOnly]
  );
  const stampSelection = useCallback(
    (emoji: StampEmoji) => stampObjects(useCanvasStore.getState().selection, emoji),
    [stampObjects]
  );
  return { stampObjects, stampSelection };
}
