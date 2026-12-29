"use client";

import { useMemo } from "react";
import { Plus } from "lucide-react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { useBoardManagement } from "../hooks/use-board-management";
import { SWIPE } from "./bar-parts";
import { CanvasSheet } from "./canvas-sheet";
import { TemplateThumbnail } from "./template-thumbnail";

const NOTHING: readonly WhiteboardObject[] = [];

function howMuch(n: number): string {
  if (n === 0) return "Empty";
  return n === 1 ? "1 object" : `${n} objects`;
}

/** Each board's objects, for its picture. */
function useObjectsByBoard(): ReadonlyMap<string, readonly WhiteboardObject[]> {
  const all = useWorkspaceStore((s) => s.whiteboardObjects);
  return useMemo(() => {
    const byBoard = new Map<string, WhiteboardObject[]>();
    for (const o of all ?? []) {
      const on = byBoard.get(o.boardId);
      if (on) on.push(o);
      else byBoard.set(o.boardId, [o]);
    }
    return byBoard;
  }, [all]);
}

/**
 * The boards, each with a small picture of what's on it: a compact board's
 * sheet from the top bar's board switcher, and a wider one's panel from the
 * board menu's See all boards. The open one is marked. A pick opens that
 * board and closes the sheet; New board is at the foot.
 */
export function BoardsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { boards, board, switchBoard, createBoard } = useBoardManagement();
  const objects = useObjectsByBoard();
  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="half"
      title="Boards"
      closeLabel="Close boards"
      data-testid="boards-sheet"
      bodyClassName="p-2"
      footer={
        <div className="p-2">
          <button
            type="button"
            onClick={() => {
              createBoard();
              onClose();
            }}
            className="flex w-full min-h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium text-accent hover:bg-accent/10"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New board
          </button>
        </div>
      }
    >
      <ul className="space-y-1" aria-label="Your boards">
        {boards.map((b) => {
          const current = b.id === board?.id;
          const on = objects.get(b.id) ?? NOTHING;
          return (
            <li key={b.id}>
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => {
                  if (!current) switchBoard(b.id);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-3 p-2 text-left text-sm",
                  current
                    ? [SWIPE, "text-text"]
                    : "rounded-lg text-sub hover:bg-surface-deep hover:text-text"
                )}
              >
                <TemplateThumbnail objects={on} className="h-[3.75rem] w-24 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words font-medium">{b.name}</span>
                  <span className="mt-0.5 block text-xs text-sub">{howMuch(on.length)}</span>
                </span>
                {current && <ChosenTick className="h-6 w-6" />}
              </button>
            </li>
          );
        })}
      </ul>
    </CanvasSheet>
  );
}
