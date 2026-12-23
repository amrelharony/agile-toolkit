"use client";

import { useEffect } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useBoardChromeStore } from "./use-board-chrome-store";
import { goesUnsaid } from "../lib/comment-drafts";

/**
 * Takes a new comment's pin away as its thread closes with nothing said
 * in it (lib/comment-drafts), however it closes: the close button, Esc,
 * another sheet, another pin, or the board going.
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
}
