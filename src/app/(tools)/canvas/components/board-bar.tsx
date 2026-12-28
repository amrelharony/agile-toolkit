"use client";

import { useState } from "react";
import {
  ChevronDown,
  Copy,
  Download,
  HardDrive,
  History,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus, shortcutLabel } from "@/lib/whiteboard/keyboard";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { SavedChip, YourDataDialog } from "@/components/data/saved-chip";
import { ToolHistoryDrawer } from "@/components/history/tool-history-drawer";
import { preloadImageExport } from "@/lib/whiteboard/export";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBoardManagement } from "../hooks/use-board-management";
import type { BoardAction, BoardActionId } from "../hooks/use-board-actions";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { useUndoAvailability } from "../use-undo-stack";
import { BAR, BAR_BUTTON, BarDivider, MenuRow, useAfterMenu } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { DeleteBoardDialog } from "./delete-board-dialog";
import { BOARD_EXPORT_FORMATS, type BoardExportFormat } from "../lib/export-formats";

/**
 * The board's card, top left on a wider board:
 *
 *   [My first board v]  Saved in this browser | [Undo] [Redo]
 *
 * The board's name opens everything about the boards: the others (and all
 * of them as pictures), New, Rename, Duplicate, Templates, Import, Export, History, Activity, Back up and
 * Delete (which asks first). A viewer or a commenter sees their role in
 * it, and a menu with what they can do: Export and Activity. A compact
 * board has its top bar and Board menu instead (board-top-bar,
 * board-menu-sheet).
 */
export function BoardBar({
  mode,
  actions,
  onExport,
}: {
  mode: "editor" | "commenter" | "viewer";
  /** The board's actions (useBoardActions): one list with the Board menu. */
  actions: Record<BoardActionId, BoardAction>;
  onExport: (format: BoardExportFormat) => void;
}) {
  const { boards, board, switchBoard, createBoard, duplicateBoard, renameBoard, deleteBoard } =
    useBoardManagement();
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const { visitor } = useOwnerState();
  const portal = useBoardPortal();
  const editor = mode === "editor";
  const { buttonRef, after, onCloseAutoFocus } = useAfterMenu();
  // Null while the name isn't being changed. A draft of its own, so a
  // rename landing from another tab doesn't change what's being typed.
  const [draft, setDraft] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(board);
  const [deleting, setDeleting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);

  /** Focus back to the menu's button from what it opened, unless it went elsewhere first. */
  const focusBack = () =>
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        buttonRef.current?.focus({ preventScroll: true });
      }
    });

  const endRename = (save: boolean) => {
    if (save && draft !== null) renameBoard(draft, renaming);
    setDraft(null);
    // The field goes, and focus with it.
    focusBack();
  };

  return (
    <div
      role="group"
      aria-label="Board"
      className={BAR}
      // PNG export filters out anything carrying this attribute.
      data-canvas-export-ignore="true"
      // The selection's bars keep below it (use-stage-chrome-insets).
      data-board-chrome="top"
    >
      {draft !== null ? (
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- Rename was just picked
          autoFocus
          aria-label="Board name"
          value={draft}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => endRename(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") endRename(true);
            if (e.key === "Escape") {
              // The field's own Escape: the board's (clear the selection)
              // stands down.
              e.preventDefault();
              endRename(false);
            }
          }}
          className="h-9 w-[12rem] min-w-0 rounded-md border border-border bg-surface-deep px-2 text-[0.9375rem] font-semibold text-text pointer-coarse:h-11"
        />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              ref={buttonRef}
              type="button"
              aria-label={`Board: ${board?.name ?? "none"}. Board menu`}
              title="Boards, templates, import, export and more"
              className={cn(
                BAR_BUTTON,
                "min-w-0 shrink px-2.5 text-[0.9375rem] font-semibold text-text"
              )}
            >
              <span className="max-w-[9rem] truncate @[58rem]:max-w-[16rem]">
                {board?.name ?? "Boards"}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={8}
            container={portal ?? undefined}
            className="w-[17rem] border-border bg-surface"
            onCloseAutoFocus={onCloseAutoFocus}
          >
            {editor && (
              <>
                <DropdownMenuLabel className="text-xs font-normal text-sub">
                  Boards
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={board?.id ?? ""}
                  onValueChange={switchBoard}
                  aria-label="Active board"
                  className="max-h-[min(14rem,40dvh)] overflow-y-auto"
                >
                  {boards.map((b) => (
                    <DropdownMenuRadioItem
                      key={b.id}
                      value={b.id}
                      className="cursor-pointer text-text"
                    >
                      <span className="truncate">{b.name}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <MenuRow icon={LayoutGrid} onSelect={after(() => openSheet("boards"))}>
                  See all boards
                </MenuRow>
                <MenuRow icon={Plus} onSelect={createBoard}>
                  New board
                </MenuRow>
                <DropdownMenuSeparator />
                <MenuRow
                  icon={Pencil}
                  disabled={!board}
                  onSelect={after(() => {
                    setRenaming(board);
                    setDraft(board?.name ?? "");
                  })}
                >
                  Rename…
                </MenuRow>
                <MenuRow icon={Copy} disabled={!board} onSelect={duplicateBoard}>
                  Duplicate
                </MenuRow>
                <MenuRow
                  icon={RotateCcw}
                  disabled={!board}
                  onSelect={after(() => openSheet("versions"))}
                >
                  Earlier versions…
                </MenuRow>
                <MenuRow icon={actions.templates.icon} onSelect={after(actions.templates.run)}>
                  Templates…
                </MenuRow>
                <MenuRow icon={actions.import.icon} onSelect={after(actions.import.run)}>
                  Import…
                </MenuRow>
              </>
            )}
            <DropdownMenuSub
              // Export starts fetching the image library as it opens, so a
              // picture format's click doesn't wait for the download.
              onOpenChange={(open) => {
                if (open) preloadImageExport();
              }}
            >
              <DropdownMenuSubTrigger className="cursor-pointer gap-2.5 text-text">
                <Download className="text-sub" aria-hidden="true" />
                Export
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal container={portal ?? undefined}>
                <DropdownMenuSubContent className="min-w-[12rem] border-border bg-surface">
                  {BOARD_EXPORT_FORMATS.map(({ id, label, icon: Icon, hint }) => (
                    <DropdownMenuItem
                      key={id}
                      onSelect={() => onExport(id)}
                      title={hint}
                      className="cursor-pointer gap-2.5 text-text"
                    >
                      <Icon className="text-sub" aria-hidden="true" />
                      {label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            {editor && (
              <MenuRow icon={History} onSelect={after(() => setHistoryOpen(true))}>
                History
              </MenuRow>
            )}
            <MenuRow
              icon={actions.activity.icon}
              disabled={actions.activity.disabled}
              onSelect={after(actions.activity.run)}
            >
              Activity
            </MenuRow>
            {/* The owner's boards sync to their account: nothing to back up here. */}
            {editor && visitor && (
              <MenuRow icon={HardDrive} onSelect={after(() => setBackupOpen(true))}>
                Back up boards…
              </MenuRow>
            )}
            {editor && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!board}
                  onSelect={after(() => setDeleting(true))}
                  className="cursor-pointer gap-2.5 text-danger"
                >
                  <Trash2 aria-hidden="true" />
                  Delete board…
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {editor ? (
        <>
          <SavedChip plain className="pointer-coarse:min-h-11" />
          <BarDivider />
          <UndoRedo boardId={board?.id ?? null} />
        </>
      ) : (
        <span
          className={cn(
            "mr-1 shrink-0 rounded px-2 py-1 text-xs font-medium",
            mode === "commenter" ? "bg-accent/10 text-accent" : "bg-warning/10 text-warning"
          )}
        >
          {mode === "commenter" ? "You can comment" : "View only"}
        </span>
      )}
      {board && (
        <DeleteBoardDialog
          open={deleting}
          onOpenChange={setDeleting}
          boardName={board.name}
          onConfirm={deleteBoard}
          returnFocus={() => buttonRef.current}
        />
      )}
      <ToolHistoryDrawer
        toolId="canvas"
        open={historyOpen}
        onOpenChange={(open) => {
          setHistoryOpen(open);
          // With no button of its own it has nowhere to give focus back to.
          if (!open) focusBack();
        }}
      />
      {backupOpen && <YourDataDialog open onOpenChange={setBackupOpen} />}
    </div>
  );
}

/** The board's own Undo and Redo, greyed out with nothing to undo or redo. */
function UndoRedo({ boardId }: { boardId: string | null }) {
  const history = useOpenCanvasActions();
  const { canUndo, canRedo } = useUndoAvailability(boardId);
  return (
    <>
      <button
        type="button"
        onClick={() => history?.undo()}
        onMouseDown={keepBoardFocus}
        disabled={!history || !canUndo}
        aria-label="Undo"
        title={`Undo (${shortcutLabel("Mod+Z")})`}
        className={BAR_BUTTON}
      >
        <Undo2 className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => history?.redo()}
        onMouseDown={keepBoardFocus}
        disabled={!history || !canRedo}
        aria-label="Redo"
        title={`Redo (${shortcutLabel("Mod+Shift+Z")} or ${shortcutLabel("Ctrl+Y")})`}
        className={BAR_BUTTON}
      >
        <Redo2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </>
  );
}
