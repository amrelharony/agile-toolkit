"use client";

import { useEffect } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useBoardChromeStore } from "./use-board-chrome-store";
import { goesUnsaid } from "../lib/comment-drafts";

/**
 * Takes a new comment's pin away as its thread closes with nothing said
 * in it (lib/comment-drafts), however it closes: the close button, Esc,
 * another sheet, another pin, or the board going, by a reload too.
 */
export function useDropEmptyThreads(): void {
  useEffect(
    () =>
      useBoardChromeStore.subscribe((s, prev) => {
        const closed = prev.commentThreadId;
        if (closed === null || s.commentThreadId === closed) return;
        const { whiteboardCommentThreads, removeWhiteboardCommentThread } =
          useWorkspaceStore.getState();
        if (goesUnsaid(whiteboardCommentThreads?.find((t) => t.id === closed))) {
          removeWhiteboardCommentThread(closed);
        }
      }),
    []
  );

  // A reload, or the tab closed, with the thread still open: it closes now,
  // or nobody would know later that the pin was started here. Before the
  // unload as well, while the sync can still send it (syncEngine).
  useEffect(() => {
    const onLeave = () => {
      const { commentThreadId, openCommentThread } = useBoardChromeStore.getState();
      const { whiteboardCommentThreads } = useWorkspaceStore.getState();
      if (goesUnsaid(whiteboardCommentThreads?.find((t) => t.id === commentThreadId))) {
        openCommentThread(null);
      }
    };
    window.addEventListener("beforeunload", onLeave, true);
    window.addEventListener("pagehide", onLeave, true);
    return () => {
      window.removeEventListener("beforeunload", onLeave, true);
      window.removeEventListener("pagehide", onLeave, true);
    };
  }, []);
}
