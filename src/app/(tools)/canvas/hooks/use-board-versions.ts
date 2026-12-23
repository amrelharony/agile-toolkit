"use client";

import { useEffect, useRef } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  forgetMissingBoards,
  keepVersion,
  listVersions,
  signOf,
} from "@/lib/whiteboard/board-versions";

/** Between one version of a board being worked on and the next. */
export const WORK_EVERY_MS = 10 * 60_000;
/** Leaving the page keeps one sooner: the next change may be far off. */
export const LEAVING_AFTER_MS = 2 * 60_000;
/** This many gone in one go is a lot deleted: the board before it is kept. */
export const MANY_DELETED = 5;

/** Runs `job` when the browser has a moment. */
function whenIdle(job: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(job, { timeout: 2_000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(job, 200);
  return () => clearTimeout(id);
}

/**
 * Keeps earlier versions of the open board (lib/whiteboard/board-versions):
 * as it is when it opens, every ten minutes it changes, as the page is left,
 * and as it was before a lot was deleted. An editor's own boards only: a
 * viewer changes nothing, and a guest's board is somebody else's.
 */
export function useBoardVersions({
  boardId,
  boardIds,
  objects,
  enabled,
}: {
  boardId: string | null;
  /** Every board there is: the versions of one long gone go. */
  boardIds: readonly string[];
  objects: readonly WhiteboardObject[];
  enabled: boolean;
}): void {
  const latest = useRef({ objects, boardIds });
  const before = useRef<{ boardId: string | null; objects: readonly WhiteboardObject[] }>({
    boardId: null,
    objects: [],
  });
  /** When this board's newest version is from, and what it holds. */
  const last = useRef({ at: 0, sign: "" });

  useEffect(() => {
    latest.current = { objects, boardIds };
    const was = before.current;
    before.current = { boardId, objects };
    if (!enabled || !boardId || was.boardId !== boardId) return;
    if (was.objects.length - objects.length < MANY_DELETED) return;
    const here = new Set(objects.map((o) => o.id));
    const gone = was.objects.reduce((n, o) => n + (here.has(o.id) ? 0 : 1), 0);
    if (gone < MANY_DELETED) return;
    void keepVersion(boardId, was.objects, "deleted", { gone }).then((v) => {
      if (v) last.current = { at: v.at, sign: v.sign };
    });
  }, [boardId, boardIds, objects, enabled]);

  useEffect(() => {
    if (!enabled || !boardId) return;
    let stopped = false;
    last.current = { at: 0, sign: "" };
    const keep = (why: "opened" | "work") => {
      const now = latest.current.objects;
      if (stopped || now.length === 0) return;
      const sign = signOf(now);
      if (sign === last.current.sign) return;
      last.current = { at: Date.now(), sign };
      void keepVersion(boardId, now, why);
    };
    const cancelIdle = whenIdle(() => {
      void listVersions(boardId).then((all) => {
        if (stopped) return;
        if (all[0]) last.current = { at: all[0].at, sign: all[0].sign };
        keep("opened");
        void forgetMissingBoards(latest.current.boardIds);
      });
    });
    const timer = setInterval(() => {
      if (Date.now() - last.current.at >= WORK_EVERY_MS) keep("work");
    }, 60_000);
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      if (Date.now() - last.current.at >= LEAVING_AFTER_MS) keep("work");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stopped = true;
      cancelIdle();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [boardId, enabled]);
}
