"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Check,
  EyeOff,
  Frame,
  Grid3X3,
  ImagePlus,
  Info,
  Keyboard,
  Magnet,
  MessageCircle,
  Pencil,
  PlayCircle,
  Plus,
  Tag,
  Timer,
  Trash2,
  UserRound,
  Vote,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import type { BoardInsight } from "@/lib/analytics/board-insights";
import { FavoriteButton } from "@/components/tool-frame/favorite-button";
import { PresentButton } from "@/components/presentation/presentation-mode";
import { SavedChip } from "@/components/data/saved-chip";
import { ToolHistoryDrawer } from "@/components/history/tool-history-drawer";
import { preloadImageExport } from "@/lib/whiteboard/export";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardManagement } from "../hooks/use-board-management";
import {
  setShowAuthors,
  useIsBoardOwner,
  useIsFacilitator,
  useShowAuthorsSetting,
} from "../hooks/use-board-session";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { openDotVoteSheet } from "../hooks/use-dot-vote";
import { openPrivateWritingSheet } from "../hooks/use-private-writing";
import { useBoardViewApi, useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import type { BoardAction, BoardActionId } from "../hooks/use-board-actions";
import { BOARD_EXPORT_FORMATS, type BoardExportFormat } from "./export-menu";
import { useBoardTags } from "./tag-filter-row";
import { CanvasSheet } from "./canvas-sheet";
import { DeleteBoardDialog, focusBoard } from "./delete-board-dialog";
import { BoardAbout } from "./board-about";
import { ImagePickerInput } from "./image-picker-input";

/** A 44 px row. */
const ROW =
  "flex w-full min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent";

function Row({
  icon: Icon,
  label,
  onClick,
  disabled,
  pressed,
  name,
  className,
  buttonRef,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** A toggle's state (aria-pressed), shown with a tick. */
  pressed?: boolean;
  /** An accessible name, where the label says less. */
  name?: string;
  className?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={name}
      className={cn(ROW, className)}
    >
      <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {pressed && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-0.5">
      <h3 className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-sub">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A section that opens in place: the export formats, the frames, the comments, About. */
function Disclosure({
  icon: Icon,
  label,
  onOpen,
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** Called each time the section opens. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  return (
    <details
      className="group rounded-lg"
      onToggle={(e) => {
        if (e.currentTarget.open) onOpen?.();
      }}
    >
      <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </summary>
      <div className="pl-7">{children}</div>
    </details>
  );
}

/** A comment's first words, for its row in the list. */
function threadPreview(t: WhiteboardCommentThread): string {
  const text = t.comments[0]?.text?.trim() ?? "";
  return text.length > 0 ? text : "Empty thread";
}

export interface BoardMenuSheetProps {
  open: boolean;
  onClose: () => void;
  mode: "editor" | "commenter" | "viewer";
  /** The board's actions (useBoardActions): one list with the action bar. */
  actions: Record<BoardActionId, BoardAction>;
  onExport: (format: BoardExportFormat) => void;
  objects: readonly WhiteboardObject[];
  comments: readonly WhiteboardCommentThread[];
  /** The board's insights, for About. */
  insights: readonly BoardInsight[];
  toolId: string;
  toolName: string;
}

/**
 * A compact board's Board menu (the top bar's "..."): everything the page
 * layout spreads over the action bar, the board toolbar, the tag row and
 * the page around the board, in one sheet of 44 px rows.
 *
 *  - Board: Rename, New, Delete (asks first), Templates, Import, Export,
 *    Share, Activity, a photo or image from the device, the session timer,
 *    the dot vote and private writing (its facilitators': session-timer-
 *    sheet, dot-vote-sheet, private-writing-sheet), and (the owner's alone,
 *    the board session's setting) Show who wrote stickies.
 *  - View: snapping, the grid, Fit, Find, the keyboard shortcuts (with a
 *    mouse or trackpad), Present frames, the frames and
 *    comments lists (a pick fits it into the board's safe rect). No
 *    mini-map: it doesn't show on a compact board, where the dock and the
 *    utility pill have the board's bottom corners.
 *  - Filter by tag: the tag row's chips.
 *  - Page: Favorite, Present page, Saved, the page's history, and About
 *    (How this works, insights, the next step, related tools).
 *
 * A viewer or commenter gets View (without the editing toggles), Find,
 * Export, Present and the Page section.
 */
export function BoardMenuSheet({
  open,
  onClose,
  mode,
  actions,
  onExport,
  objects,
  comments,
  insights,
  toolId,
  toolName,
}: BoardMenuSheetProps) {
  const editor = mode === "editor";
  const { board, createBoard, renameBoard, deleteBoard } = useBoardManagement();
  const view = useBoardViewApi();
  const edit = useOpenCanvasActions();
  const snapToGrid = useCanvasStore((s) => s.snapToGrid);
  const setSnapToGrid = useCanvasStore((s) => s.setSnapToGrid);
  const snapToObjects = useCanvasStore((s) => s.snapToObjects);
  const setSnapToObjects = useCanvasStore((s) => s.setSnapToObjects);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const setShowGrid = useCanvasStore((s) => s.setShowGrid);
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const openCommentThread = useBoardChromeStore((s) => s.openCommentThread);
  const upsertThread = useWorkspaceStore((s) => s.upsertWhiteboardCommentThread);
  const { tags, tagFilter, toggleTagFilter, setTagFilter } = useBoardTags(objects);
  const boardOwner = useIsBoardOwner();
  const facilitator = useIsFacilitator();
  const showAuthors = useShowAuthorsSetting();
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  // A mouse or a trackpad (a narrow window, a tablet's keyboard cover):
  // the board's keys are worth listing, as a finger has none.
  const finePointer = useMediaQuery("(pointer: fine)");

  const frames = objects.filter(
    (o): o is Extract<WhiteboardObject, { type: "frame" }> => o.type === "frame"
  );
  const threads = comments.filter((t) => !t.resolved);

  /** Runs `fn` with the sheet closed, so what it opens or shows is in view. */
  const then = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const run = (id: BoardActionId) => then(() => actions[id].run());

  const commitRename = () => {
    renameBoard(nameDraft);
    setRenaming(false);
  };

  // The name field and its Save and Cancel go as renaming ends (Enter,
  // Escape, Save, Cancel), and focus with them: removing a focused element
  // drops focus on <body>, behind this sheet, with no focus event for its
  // trap to catch. Hand it to Rename… again, unless it went somewhere else.
  const renameRowRef = useRef<HTMLButtonElement | null>(null);
  const wasRenaming = useRef(false);
  useEffect(() => {
    if (wasRenaming.current && !renaming) {
      const active = document.activeElement;
      if (!active || active === document.body) renameRowRef.current?.focus({ preventScroll: true });
    }
    wasRenaming.current = renaming;
  }, [renaming]);

  return (
    <>
      <CanvasSheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        size="full"
        title={board?.name ?? "Board"}
        label="Board menu"
        closeLabel="Close board menu"
        data-testid="board-menu-sheet"
        bodyClassName="px-2 pb-4"
      >
        {editor && (
          <Section title="Board">
            {renaming && board ? (
              <div className="flex min-h-11 items-center gap-2 px-3">
                <input
                  autoFocus
                  aria-label="Board name"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setRenaming(false);
                    }
                  }}
                  className="min-h-11 min-w-0 flex-1 rounded border border-border bg-surface-deep px-2 text-sm text-text"
                />
                <button
                  type="button"
                  onClick={commitRename}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-accent hover:bg-accent/10"
                  aria-label="Save the name"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenaming(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sub hover:bg-surface-deep"
                  aria-label="Cancel renaming"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <Row
                icon={Pencil}
                label="Rename…"
                buttonRef={renameRowRef}
                disabled={!board}
                onClick={() => {
                  if (!board) return;
                  setNameDraft(board.name);
                  setRenaming(true);
                }}
              />
            )}
            <Row icon={Plus} label="New board" onClick={then(createBoard)} />
            <Row
              icon={Trash2}
              label="Delete board…"
              disabled={!board}
              className="text-danger"
              onClick={() => setConfirmingDelete(true)}
            />
            <Row
              icon={actions.templates.icon}
              label={actions.templates.label}
              onClick={run("templates")}
            />
            <Row icon={actions.import.icon} label={actions.import.label} onClick={run("import")} />
            <ExportRows onExport={(f) => then(() => onExport(f))()} />
            <Row
              icon={actions.share.icon}
              label={actions.share.label}
              disabled={actions.share.disabled}
              onClick={run("share")}
            />
            <Row
              icon={actions.activity.icon}
              label={actions.activity.label}
              disabled={actions.activity.disabled}
              onClick={run("activity")}
            />
            <Row
              icon={ImagePlus}
              label="Photo or image"
              disabled={!edit}
              onClick={() => fileRef.current?.click()}
            />
            <ImagePickerInput
              ref={fileRef}
              onPicked={onClose}
              data-testid="board-menu-image-input"
            />
            {facilitator && (
              <Row
                icon={Timer}
                label="Session timer…"
                onClick={then(() => useBoardChromeStore.getState().openSheet("sessionTimer"))}
              />
            )}
            {facilitator && <Row icon={Vote} label="Dot vote…" onClick={then(openDotVoteSheet)} />}
            {facilitator && (
              <Row icon={EyeOff} label="Private writing…" onClick={then(openPrivateWritingSheet)} />
            )}
            {boardOwner && (
              <Row
                icon={UserRound}
                label="Show who wrote stickies"
                pressed={showAuthors}
                onClick={() => setShowAuthors(!showAuthors)}
              />
            )}
          </Section>
        )}

        <Section title="View">
          {editor && (
            <>
              <Row
                icon={Grid3X3}
                label="Snap to grid"
                pressed={snapToGrid}
                onClick={() => setSnapToGrid(!snapToGrid)}
              />
              <Row
                icon={Magnet}
                label="Snap to objects"
                pressed={snapToObjects}
                onClick={() => setSnapToObjects(!snapToObjects)}
              />
            </>
          )}
          <Row
            icon={Grid3X3}
            label="Show grid"
            pressed={showGrid}
            onClick={() => setShowGrid(!showGrid)}
          />
          <Row
            icon={actions.fit.icon}
            label={actions.fit.label}
            disabled={actions.fit.disabled}
            onClick={run("fit")}
          />
          <Row icon={actions.find.icon} label={actions.find.label} onClick={run("find")} />
          {finePointer && (
            <Row
              icon={Keyboard}
              label="Keyboard shortcuts"
              onClick={then(() => useBoardChromeStore.getState().openSheet("shortcuts"))}
            />
          )}
          {!editor && <ExportRows onExport={(f) => then(() => onExport(f))()} />}
          <Row
            icon={PlayCircle}
            label="Present frames"
            disabled={frames.length === 0}
            onClick={then(() => setPresentationFrameIndex(0))}
          />
          {frames.length > 0 && (
            <Disclosure icon={Frame} label={`Frames (${frames.length})`}>
              {frames.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={ROW}
                  onClick={then(() => view?.fitRect({ x: f.x, y: f.y, w: f.w, h: f.h }, 0.1))}
                >
                  <span className="min-w-0 flex-1 truncate">{f.label || "Untitled frame"}</span>
                </button>
              ))}
            </Disclosure>
          )}
          {threads.length > 0 && (
            <Disclosure icon={MessageCircle} label={`Comments (${threads.length})`}>
              {threads.map((t) => (
                <div key={t.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className={cn(ROW, "flex-1")}
                    onClick={then(() => {
                      // The pin with room around it, in the safe rect.
                      view?.fitRect({ x: t.x - 160, y: t.y - 120, w: 320, h: 240 }, 0);
                      openCommentThread(t.id);
                    })}
                  >
                    <span className="min-w-0 flex-1 truncate">{threadPreview(t)}</span>
                  </button>
                  {mode !== "viewer" && (
                    <button
                      type="button"
                      // Which thread: a list of bare "Resolve"s can't be told apart.
                      aria-label={`Resolve: ${threadPreview(t)}`}
                      onClick={() => {
                        const live =
                          useWorkspaceStore
                            .getState()
                            .whiteboardCommentThreads?.find((x) => x.id === t.id) ?? t;
                        upsertThread({ ...live, resolved: true });
                      }}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-xs text-sub hover:bg-surface-deep hover:text-text"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </Disclosure>
          )}
        </Section>

        {tags.length > 0 && (
          <Section title="Filter by tag">
            <div className="flex flex-wrap gap-2 px-3" role="group" aria-label="Filter by tag">
              {tags.map(([t, n]) => {
                const on = tagFilter.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTagFilter(t)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-mono",
                      on
                        ? "border-accent/50 bg-accent/20 text-accent"
                        : "border-border bg-surface-deep text-sub hover:text-text"
                    )}
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    {t}
                    <span className="text-sub">{n}</span>
                  </button>
                );
              })}
              {tagFilter.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTagFilter([])}
                  className="inline-flex min-h-11 items-center rounded-full px-3 text-xs text-sub hover:text-text"
                >
                  Clear filter
                </button>
              )}
            </div>
          </Section>
        )}

        <Section title="Page">
          <div className="flex flex-wrap items-center gap-2 px-3 py-1 [&_button]:min-h-11">
            <FavoriteButton toolId={toolId} toolName={toolName} />
            <PresentButton />
            <SavedChip />
            <ToolHistoryDrawer toolId={toolId} />
          </div>
          <Disclosure icon={Info} label="About this tool">
            <div className="py-2 pr-3">
              <BoardAbout toolId={toolId} insights={insights} />
            </div>
          </Disclosure>
        </Section>
      </CanvasSheet>
      {board && (
        <DeleteBoardDialog
          open={confirmingDelete}
          onOpenChange={setConfirmingDelete}
          boardName={board.name}
          onConfirm={() => {
            deleteBoard();
            onClose();
          }}
          returnFocus={focusBoard}
        />
      )}
    </>
  );
}

/**
 * Export, opening to the formats: the desktop Export menu's own list
 * (BOARD_EXPORT_FORMATS), so the two can't drift apart. Like that menu, it
 * starts fetching the image library as it opens.
 */
function ExportRows({ onExport }: { onExport: (format: BoardExportFormat) => void }) {
  return (
    <Disclosure icon={BOARD_EXPORT_FORMATS[0].icon} label="Export" onOpen={preloadImageExport}>
      <div role="group" aria-label="Export formats" data-testid="board-menu-export-formats">
        {BOARD_EXPORT_FORMATS.map(({ id, label, icon: Icon, hint }) => (
          <button key={id} type="button" title={hint} className={ROW} onClick={() => onExport(id)}>
            <Icon className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        ))}
      </div>
    </Disclosure>
  );
}
