"use client";

import { useEffect, useMemo } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  CopyCheck,
  CreditCard,
  Dices,
  Eye,
  FoldHorizontal,
  FoldVertical,
  GitBranchPlus,
  Grid2x2Check,
  Group,
  IndentDecrease,
  ListPlus,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  Send,
  SquareDashedMousePointer,
  Sparkles,
  StickyNote,
  Ungroup,
  type LucideIcon,
} from "lucide-react";
import { Sticker } from "@/components/ink/sticker";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import type {
  WhiteboardObject,
  WhiteboardTable,
  WhiteboardVoting,
} from "@/lib/stores/workspace-types";
import type { AlignOp, DistributeOp } from "@/lib/whiteboard/align";
import { preloadImageExport } from "@/lib/whiteboard/export";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import {
  FRAME_STICKY_CHOICES,
  NO_SELECTION_ACTIONS,
  STAMP_ACTIONS,
  selectionMenuOptions,
  objectMenuFacts,
  useSelectionActions,
} from "../hooks/use-selection-actions";
import { isHoldingFrame } from "../lib/frame-membership";
import { mindMapActionChangesTree } from "../hooks/use-mind-map-structural";
import { ALIGN_CHOICES, DISTRIBUTE_CHOICES } from "../lib/align-ops";
import { SORT_CHOICES } from "../lib/sort-choices";
import { isSendable } from "../lib/canvas-handoffs";
import { newRoundPatch } from "../lib/vote-stats";
import { useNewRoundTooSoon } from "../hooks/use-new-round-guard";
import { useCanvasStore } from "../use-canvas-store";
import { keepProportionsShown, keepsShapeByDefault } from "../lib/resize-proportions";
import { useTableEdit } from "../hooks/use-table-edit";
import { CanvasSheet } from "./canvas-sheet";
import { Section } from "./section";
import { PeekSwatch, TILE, TILE_NAME, TILE_ON } from "./tools-sheet";

function Tile({
  label,
  icon: Icon,
  onClick,
  disabled = false,
  pressed,
  destructive = false,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  /** A tile that turns something on and off (Bookmark), on now or not. */
  pressed?: boolean;
  /** Deletes something: in the danger colour, as the menus' and the bar's Delete are. */
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        TILE,
        pressed && TILE_ON,
        destructive && "text-danger hover:bg-danger/10",
        "disabled:opacity-40 disabled:hover:bg-transparent"
      )}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className={TILE_NAME}>{label}</span>
    </button>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** A 44 px step button (a column's width, the column picked). */
const STEP =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-transparent";
/**
 * A stepper's row: its name, then its controls, which wrap under the name
 * as a whole when they don't fit beside it (large text on a phone), so
 * the name never runs under them.
 */
const STEP_ROW = "flex flex-wrap items-center gap-x-2 gap-y-1";
const STEP_NAME = "min-w-32 flex-1 break-words text-sm text-text";
const STEP_CONTROLS = "flex shrink-0 items-center gap-2";
const STEP_VALUE = "min-w-12 whitespace-nowrap text-center text-sm tabular-nums text-text";

/**
 * A table's rows, columns and column widths, for a finger (a mouse has
 * the buttons on the selected table's edges and the drag between its
 * columns). Each change goes through the board's one mutate path, one
 * undo step, and the sheet stays open for the next. The width stepper
 * works on the column picked beside it: the cell last pressed or edited
 * on the table to begin with (a hold on a cell picks its column), the
 * first before one is; and says the width it leaves.
 */
function TableSection({
  table,
  patch,
}: {
  table: WhiteboardTable;
  patch: (p: Partial<WhiteboardObject> | null) => void;
}) {
  const t = useTableEdit(table);
  const n = t.col + 1;
  return (
    <Section
      title="Table"
      lead={
        <p className="px-1 text-xs text-sub" aria-live="polite">
          {plural(t.numRows, "row")}, {plural(t.numCols, "column")}
        </p>
      }
      after={
        t.numCols > 1 && (
          <div className="space-y-2 px-1 pt-2">
            <div role="group" aria-label="Column" className={STEP_ROW}>
              <span className={STEP_NAME}>Column</span>
              <div className={STEP_CONTROLS}>
                <button
                  type="button"
                  aria-label="Previous column"
                  disabled={t.col === 0}
                  onClick={() => t.pickColumn(t.col - 1)}
                  className={STEP}
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <output aria-live="polite" className={STEP_VALUE}>
                  {n} of {t.numCols}
                </output>
                <button
                  type="button"
                  aria-label="Next column"
                  disabled={t.col >= t.numCols - 1}
                  onClick={() => t.pickColumn(t.col + 1)}
                  className={STEP}
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div role="group" aria-label={`Column ${n} width`} className={STEP_ROW}>
              <span className={STEP_NAME}>Column {n} width</span>
              <div className={STEP_CONTROLS}>
                <button
                  type="button"
                  aria-label={`Make column ${n} narrower`}
                  disabled={!t.narrower}
                  onClick={() => patch(t.narrower)}
                  className={STEP}
                >
                  <Minus className="h-5 w-5" aria-hidden="true" />
                </button>
                <output aria-live="polite" className={STEP_VALUE}>
                  {t.width}%
                </output>
                <button
                  type="button"
                  aria-label={`Make column ${n} wider`}
                  disabled={!t.wider}
                  onClick={() => patch(t.wider)}
                  className={STEP}
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )
      }
    >
      <Tile
        label="Add row"
        icon={BetweenHorizontalEnd}
        disabled={!t.addRow}
        onClick={() => patch(t.addRow)}
      />
      <Tile
        label="Remove last row"
        icon={FoldVertical}
        disabled={!t.removeRow}
        onClick={() => patch(t.removeRow)}
      />
      <Tile
        label="Add column"
        icon={BetweenVerticalEnd}
        disabled={!t.addColumn}
        onClick={() => patch(t.addColumn)}
      />
      <Tile
        label="Remove last column"
        icon={FoldHorizontal}
        disabled={!t.removeColumn}
        onClick={() => patch(t.removeColumn)}
      />
    </Section>
  );
}

/** A 44 px row that switches a mode on and off, as the Tools sheet's. */
function SwitchRow({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full min-h-11 items-center gap-3 rounded-lg px-2 text-left text-sm text-text hover:bg-surface-deep"
    >
      <span className="min-w-0 flex-1">
        {label}
        <span className="block text-xs text-sub">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border transition-colors",
          on ? "border-accent bg-accent/40" : "border-border bg-surface-deep"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-text transition-[left]",
            on ? "left-5" : "left-0.5"
          )}
        />
      </span>
    </button>
  );
}

/**
 * A compact board's More sheet, opened from the selection bar's More, a
 * long-press on an object, or a mouse's right-click on one: everything
 * else that can be done to the selection, in groups. Arrange, Clipboard
 * and Group always; Align (with Tidy up) with two objects or more, Sort
 * into groups for notes with a colour, a writer, a tag or votes to go by,
 * Distribute with three; a frame's bookmark, Move frame alone (a finger's
 * Alt-drag, once), Tidy contents, Select contents, Delete with contents and
 * the colour its new stickies take, a card's details, a
 * connector's Reconnect start and end, a mind-map node's Add child, Add
 * sibling and Promote, a timer's Pin to header (for the board's
 * facilitators), and a
 * table's rows, columns and column widths for one of those; Keep
 * proportions and Select more; a random sticky's pick, Send to… (for
 * stickies and cards) and the AI insights where they are offered. Each
 * tile runs the board's own handler (the
 * edit API, the Align menu's) and closes the sheet; the switches, and the
 * table's tiles (taken one after another), leave it open.
 */
export function MoreSheet({
  boardId,
  selection,
  objectsById,
  onAlign,
  onDistribute,
  onPickRandomSticky,
  onSendTo,
  onPinTimer,
  onDotVote,
  onComment,
  onExportPng,
  onOpenAi,
}: {
  boardId: string;
  /** The selected objects. */
  selection: readonly WhiteboardObject[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  onAlign: (op: AlignOp) => void;
  onDistribute: (op: DistributeOp) => void;
  /** Two stickies or more to pick from (the property bar's dice). */
  onPickRandomSticky?: () => void;
  /** Send to… for the selection's stickies and cards (its owner's board only). */
  onSendTo?: () => void;
  /** Pin to header for the one timer selected (the board's facilitators only). */
  onPinTimer?: () => void;
  /** Dot vote… on the selected stickies or frames (the board's facilitators only). */
  onDotVote?: () => void;
  /** Starts a comment pinned to the one object selected. */
  onComment?: () => void;
  /** Saves the selection as a picture. */
  onExportPng?: () => void;
  /** The AI insights (not on the guest board). */
  onOpenAi?: () => void;
}) {
  const open = useBoardChromeStore((s) => s.sheet === "more");
  // With Export as PNG among its tiles, the image library starts loading as
  // the sheet opens, so the tile's tap doesn't wait for it.
  const offersExport = Boolean(onExportPng);
  useEffect(() => {
    if (open && offersExport) preloadImageExport();
  }, [open, offersExport]);
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const keepChoice = useBoardChromeStore((s) => s.keepProportions);
  const setKeepProportions = useBoardChromeStore((s) => s.setKeepProportions);
  // Until it's switched, it shows what a resize by the pointer working
  // the board does (its last press; before one, the screen's): a finger
  // keeps a photo's or an embed's shape (lib/resize-proportions).
  const boardPointer = useBoardChromeStore((s) => s.boardPointer);
  const coarse = useMediaQuery("(pointer: coarse)");
  const touch = boardPointer ? boardPointer === "touch" : coarse;
  const keepProportions = keepProportionsShown(keepChoice, selection, touch);
  const selectMore = useBoardChromeStore((s) => s.selectMore);
  const setSelectMore = useBoardChromeStore((s) => s.setSelectMore);
  const bookmarks = useCanvasStore((s) => s.frameBookmarks?.[boardId]);
  const edit = useOpenCanvasActions();
  const allLocked = selection.length > 0 && selection.every((o) => o.locked);
  const actions = useSelectionActions(edit ?? NO_SELECTION_ACTIONS, {
    allLocked,
    ...selectionMenuOptions(selection),
  });
  const close = () => closeSheet("more");
  // Closed first, in the same update: the sheet gives focus back as it
  // goes, to the More slot, or to the board when the action took the
  // selection (and with it the bar) away.
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  const one = selection.length === 1 ? selection[0] : null;
  const frame = one?.type === "frame" ? one : null;
  // A frame that holds what's in it (not a story map's): its own rows.
  const holding = isHoldingFrame(frame);
  const card = one?.type === "card" ? one : null;
  const node = one?.type === "mindMapNode" ? one : null;
  const connector = one?.type === "connector" ? one : null;
  const table = one?.type === "table" ? one : null;
  const timer = one?.type === "timer" ? one : null;
  const votes = selection.filter((o): o is WhiteboardVoting => o.type === "voting");
  const hiddenVotes = votes.filter((v) => !v.revealed);
  // Reveal turns into New round under the thumb as a teammate's reveal
  // lands while this is open: a tap as it does is Reveal's, and clears
  // nobody's votes (it only closes the sheet, as Reveal would).
  const newRoundTooSoon = useNewRoundTooSoon(
    votes.length > 0 && hiddenVotes.length === 0,
    votes.map((v) => v.id)
  );
  const setReconnecting = useCanvasStore((s) => s.setReconnecting);
  const grouped = selection.some((o) => o.groupId);
  const bookmarked = !!frame && (bookmarks ?? []).includes(frame.id);
  // Paste style waits for a style copied first (Copy style).
  const styleCopied = useCanvasStore((s) => s.styleClip !== null);
  const facts = objectMenuFacts(selection, false);
  const sorts = useMemo(
    () => (open && selection.length > 0 ? (edit?.sorts() ?? []) : []),
    [open, selection, edit]
  );
  const hasLink = facts.hasLink;
  const voteable = facts.dotVote === true;

  return (
    <CanvasSheet
      open={open && edit !== null && selection.length > 0}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="half"
      title="More"
      label={selection.length === 1 ? "More actions" : `More actions, ${selection.length} selected`}
      closeLabel="Close more actions"
      data-testid="more-sheet"
      bodyClassName="px-3 pb-4"
    >
      {edit && (
        <>
          {facts.stamps && (
            <Section title="Stamp" bodyClassName="flex gap-1">
              {STAMP_ACTIONS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-label={actions[id].label}
                  aria-pressed={actions[id].pressed}
                  onClick={run(actions[id].run)}
                  className={cn(TILE, "flex-1 text-xl", actions[id].pressed && TILE_ON)}
                >
                  <Sticker emoji={actions[id].glyph ?? ""} className="h-7 w-7" />
                </button>
              ))}
            </Section>
          )}
          {/* Near the top: with no Shift key it's how a finger takes several. */}
          <Section title="Select">
            <Tile
              label="Select more"
              icon={CopyCheck}
              pressed={selectMore}
              onClick={run(() => setSelectMore(!selectMore))}
            />
            <Tile
              label="Select all"
              icon={SquareDashedMousePointer}
              onClick={run(edit.selectAll)}
            />
          </Section>
          <Section title="Arrange">
            {/* One step (past the next object it overlaps) or all the way. */}
            {[
              actions.duplicate,
              actions.forwardOne,
              actions.backOne,
              actions.bringToFront,
              actions.sendToBack,
              actions.toggleLock,
            ].map((a) => (
              <Tile key={a.id} label={a.label} icon={a.icon} onClick={run(a.run)} />
            ))}
          </Section>
          <Section title="Clipboard">
            <Tile label={actions.copy.label} icon={actions.copy.icon} onClick={run(edit.copy)} />
            <Tile label="Cut" icon={Scissors} onClick={run(edit.cut)} />
            <Tile label="Paste" icon={ClipboardPaste} onClick={run(() => edit.paste())} />
            <Tile
              label={actions.copyStyle.label}
              icon={actions.copyStyle.icon}
              onClick={run(actions.copyStyle.run)}
            />
            <Tile
              label={actions.pasteStyle.label}
              icon={actions.pasteStyle.icon}
              disabled={!styleCopied || allLocked}
              onClick={run(actions.pasteStyle.run)}
            />
          </Section>
          {facts.crop && (
            <Section title="Picture">
              <Tile
                label={actions.crop.label}
                icon={actions.crop.icon}
                onClick={run(actions.crop.run)}
              />
            </Section>
          )}
          <Section title="View">
            {hasLink && (
              <Tile
                label={actions.openLink.label}
                icon={actions.openLink.icon}
                onClick={run(actions.openLink.run)}
              />
            )}
            <Tile
              label={actions.zoomToSelection.label}
              icon={actions.zoomToSelection.icon}
              onClick={run(actions.zoomToSelection.run)}
            />
            {onExportPng && (
              <Tile
                label="Export as PNG"
                icon={actions.exportPng.icon}
                onClick={run(onExportPng)}
              />
            )}
            {onComment && facts.comment && (
              // Takes the board's one sheet slot from this one.
              <Tile label={actions.comment.label} icon={actions.comment.icon} onClick={onComment} />
            )}
          </Section>
          {(selection.length >= 2 || grouped) && (
            <Section title="Group">
              {selection.length >= 2 && (
                <Tile label="Group" icon={Group} onClick={run(edit.group)} />
              )}
              {grouped && <Tile label="Ungroup" icon={Ungroup} onClick={run(edit.ungroup)} />}
            </Section>
          )}
          {selection.length >= 2 && (
            <Section title="Align">
              {ALIGN_CHOICES.map((t) => (
                <Tile key={t.op} label={t.label} icon={t.icon} onClick={run(() => onAlign(t.op))} />
              ))}
              {/* A grid in reading order, a group as one: the Align menu's. */}
              <Tile label="Tidy up" icon={Grid2x2Check} onClick={run(edit.tidyUp)} />
            </Section>
          )}
          {sorts.length > 0 && (
            <Section title="Sort into groups">
              {SORT_CHOICES.filter((c) => sorts.includes(c.by)).map((c) => (
                <Tile
                  key={c.by}
                  label={c.label}
                  icon={c.icon}
                  onClick={run(() => edit.groupBy(c.by))}
                />
              ))}
            </Section>
          )}
          {selection.length >= 3 && (
            <Section title="Distribute">
              {DISTRIBUTE_CHOICES.map((t) => (
                <Tile
                  key={t.op}
                  label={t.label}
                  icon={t.icon}
                  onClick={run(() => onDistribute(t.op))}
                />
              ))}
            </Section>
          )}
          {frame && (
            <Section
              title="Frame"
              after={
                holding && (
                  // The colour its new stickies take: a choice, so the
                  // sheet stays open on it. A locked frame's is kept.
                  <div
                    role="group"
                    aria-label="New sticky colour"
                    className="flex flex-wrap items-center gap-1 px-1 pt-1"
                  >
                    <span className="w-full text-xs text-sub">New sticky colour</span>
                    {FRAME_STICKY_CHOICES.map(({ id, color }) => {
                      const a = actions[id];
                      return color ? (
                        <PeekSwatch
                          key={id}
                          color={color}
                          label={`New sticky colour: ${a.label}`}
                          on={!!a.checked}
                          onPick={a.run}
                          disabled={!!frame.locked}
                        />
                      ) : (
                        // The sticky tool's own colour, the one a frame
                        // has until it's given one: named in its tooltip,
                        // and ticked when it's the one, as a swatch is
                        // (the ring is a shadow, gone in high contrast).
                        <button
                          key={id}
                          type="button"
                          aria-label={`New sticky colour: ${a.label}`}
                          title={a.label}
                          aria-pressed={!!a.checked}
                          disabled={!!frame.locked}
                          onClick={a.run}
                          className={cn(
                            "relative flex h-11 w-11 items-center justify-center rounded-full text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent",
                            a.checked && "ring-2 ring-accent"
                          )}
                        >
                          <StickyNote className="h-5 w-5" aria-hidden="true" />
                          {a.checked && (
                            <Check
                              aria-hidden="true"
                              data-testid="sticky-tool-colour-check"
                              className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-accent text-bg"
                              strokeWidth={3.5}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )
              }
            >
              <Tile
                label="Bookmark"
                icon={Bookmark}
                pressed={bookmarked}
                onClick={run(() => edit.toggleFrameBookmark(frame.id))}
              />
              {holding && (
                <>
                  {/* A finger's Alt-drag: the next move leaves what it holds. On and off. */}
                  <Tile
                    label={actions.moveFrameAlone.label}
                    icon={actions.moveFrameAlone.icon}
                    pressed={actions.moveFrameAlone.pressed}
                    disabled={!actions.moveFrameAlone.available}
                    onClick={run(actions.moveFrameAlone.run)}
                  />
                  <Tile
                    label={actions.tidyContents.label}
                    icon={actions.tidyContents.icon}
                    onClick={run(edit.tidyContents)}
                  />
                  <Tile
                    label={actions.selectContents.label}
                    icon={actions.selectContents.icon}
                    onClick={run(edit.selectContents)}
                  />
                  {/* Last, and in the danger colour, away from the rows a thumb reaches for. */}
                  <Tile
                    label={actions.deleteWithContents.label}
                    icon={actions.deleteWithContents.icon}
                    destructive
                    disabled={!!frame.locked}
                    onClick={run(edit.deleteWithContents)}
                  />
                </>
              )}
            </Section>
          )}
          {card && (
            <Section title="Card">
              <Tile
                label="Card details"
                icon={CreditCard}
                onClick={run(() => edit.openCardDetail(card.id))}
              />
            </Section>
          )}
          {votes.length > 0 && (
            // The round's one action, as on the vote and the bar: Reveal
            // while any is hidden, then New round. A locked vote's too.
            <Section title="Vote">
              {hiddenVotes.length > 0 ? (
                <Tile
                  label="Reveal votes"
                  icon={Eye}
                  onClick={run(() =>
                    edit.patchStyles(
                      hiddenVotes.map((v) => ({ id: v.id, patch: { revealed: true } }))
                    )
                  )}
                />
              ) : (
                <Tile
                  label="New round"
                  icon={RotateCcw}
                  onClick={run(() => {
                    if (newRoundTooSoon()) return;
                    edit.patchStyles(votes.map((v) => ({ id: v.id, patch: newRoundPatch(v) })));
                  })}
                />
              )}
            </Section>
          )}
          {connector && (
            // Each waits for a tap on the object that end goes to.
            <Section title="Connector">
              <Tile
                label="Reconnect start"
                icon={ArrowLeftToLine}
                disabled={!!connector.locked}
                onClick={run(() => setReconnecting({ connectorId: connector.id, end: "from" }))}
              />
              <Tile
                label="Reconnect end"
                icon={ArrowRightToLine}
                disabled={!!connector.locked}
                onClick={run(() => setReconnecting({ connectorId: connector.id, end: "to" }))}
              />
            </Section>
          )}
          {node && (
            <Section title="Mind map">
              <Tile
                label="Add child"
                icon={GitBranchPlus}
                disabled={!!node.locked}
                onClick={run(() => edit.mindMapStructural(node.id, "child"))}
              />
              <Tile
                label="Add sibling"
                icon={ListPlus}
                disabled={!!node.locked || !mindMapActionChangesTree(node, "sibling", objectsById)}
                onClick={run(() => edit.mindMapStructural(node.id, "sibling"))}
              />
              <Tile
                label="Promote"
                icon={IndentDecrease}
                disabled={!!node.locked || !mindMapActionChangesTree(node, "promote", objectsById)}
                onClick={run(() => edit.mindMapStructural(node.id, "promote"))}
              />
            </Section>
          )}
          {table && (
            <TableSection
              table={table}
              patch={(patch) => {
                if (patch) edit.patchStyles([{ id: table.id, patch }]);
              }}
            />
          )}
          {timer && onPinTimer && (
            // The board's session timer takes its time and label, for
            // everyone; a locked timer's too (it changes nothing on it).
            <Section title="Timer">
              <Tile
                label={actions.pinTimer.label}
                icon={actions.pinTimer.icon}
                onClick={run(onPinTimer)}
              />
            </Section>
          )}
          {(onPickRandomSticky || (onDotVote && voteable)) && (
            <Section title="Stickies">
              {onPickRandomSticky && (
                <Tile label="Pick a random sticky" icon={Dices} onClick={run(onPickRandomSticky)} />
              )}
              {onDotVote && voteable && (
                // Takes the board's one sheet slot from this one.
                <Tile
                  label={actions.dotVote.label}
                  icon={actions.dotVote.icon}
                  onClick={onDotVote}
                />
              )}
            </Section>
          )}
          {onSendTo && selection.some(isSendable) && (
            <Section title="Send">
              {/* Takes the board's one sheet slot from this one: a half sheet. */}
              <Tile label="Send to…" icon={Send} onClick={onSendTo} />
            </Section>
          )}
          {onOpenAi && (
            <Section title="AI">
              {/* Takes the board's one sheet slot from this one. */}
              <Tile label="AI insights" icon={Sparkles} onClick={onOpenAi} />
            </Section>
          )}
          <div className="mt-4 space-y-1 border-t border-border pt-3">
            <SwitchRow
              label="Keep proportions"
              hint={
                touch && keepsShapeByDefault(selection)
                  ? "A corner handle keeps the shape. Photos and embeds keep theirs unless this is off."
                  : "A corner handle keeps the shape, as Shift does with a keyboard."
              }
              on={keepProportions}
              onChange={setKeepProportions}
            />
          </div>
        </>
      )}
    </CanvasSheet>
  );
}
