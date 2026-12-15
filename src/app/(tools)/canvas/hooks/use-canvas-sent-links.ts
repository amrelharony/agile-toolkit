"use client";

import { useMemo } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { canvasSentLinks, type CanvasSentLinks } from "../lib/canvas-handoffs";

const NONE: CanvasSentLinks = new Map();

/**
 * Where `boardId`'s objects were sent (lib/canvas-handoffs), kept up as the
 * targets change: a send, its Undo, a target deleted in its own tool or
 * synced in from another screen. `enabled` false (a guest's board, whose
 * workspace isn't the owner's) reads nothing.
 */
export function useCanvasSentLinks(boardId: string | null, enabled = true): CanvasSentLinks {
  const on = enabled && !!boardId;
  const stories = useWorkspaceStore((s) => (on ? s.stories : undefined));
  const impediments = useWorkspaceStore((s) => (on ? s.impediments : undefined));
  const risks = useWorkspaceStore((s) => (on ? s.risks : undefined));
  const decisions = useWorkspaceStore((s) => (on ? s.decisions : undefined));
  const retroBoards = useWorkspaceStore((s) => (on ? s.retroBoards : undefined));
  return useMemo(
    () =>
      on && boardId
        ? canvasSentLinks({ stories, impediments, risks, decisions, retroBoards }, boardId)
        : NONE,
    [on, boardId, stories, impediments, risks, decisions, retroBoards]
  );
}
