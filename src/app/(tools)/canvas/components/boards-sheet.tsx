"use client";

import { Check, Plus } from "lucide-react";
import { useBoardManagement } from "../hooks/use-board-management";
import { CanvasSheet } from "./canvas-sheet";

/**
 * A compact board's Boards sheet, from the top bar's board switcher: the
 * boards as 44 px rows (the open one marked) and New board. A pick opens
 * that board and closes the sheet.
 */
export function BoardsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { boards, board, switchBoard, createBoard } = useBoardManagement();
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
          return (
            <li key={b.id}>
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => {
                  if (!current) switchBoard(b.id);
                  onClose();
                }}
                className={`flex w-full min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm ${
                  current
                    ? "bg-accent/10 text-text"
                    : "text-sub hover:bg-surface-deep hover:text-text"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {current && <Check className="w-4 h-4 text-accent" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </CanvasSheet>
  );
}
