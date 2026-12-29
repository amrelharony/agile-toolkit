"use client";

import { useCallback, useRef, type CSSProperties, type ReactNode } from "react";
import { MoveRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { notePaper } from "@/components/boards/board-art";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { ANCHOR, TWO_BALLOONS } from "@/lib/ink/drawings/options/relative-sizing";
import { BoardDnd, DragPreview, DraggableCard, DropColumn } from "@/app/(tools)/kanban/board-dnd";
import { useCardReferences } from "@/app/(tools)/planning-poker/use-card-references";
import {
  TALK_LANE,
  UNPLACED_LANE,
  guideScaleOf,
  itemsIn,
  laneId,
  laneOf,
  readLane,
  roomLine,
  type Lane,
} from "@/lib/relative-sizing/model";
import type { SizingBoard, SizingItem } from "@/lib/relative-sizing/state";
import { cn } from "@/lib/utils";
import { SizeBox, boxRoom } from "./size-box";

interface LaneInfo {
  id: string;
  lane: Lane;
  label: string;
  hint?: string;
}

/** The lanes in board order: not placed, each bucket, then Talk about it. */
export function lanesOf(board: SizingBoard): LaneInfo[] {
  return [
    { id: UNPLACED_LANE, lane: { kind: "unplaced" }, label: "Not placed" },
    ...board.buckets.map((b) => ({
      id: b.id,
      lane: { kind: "bucket", bucketId: b.id } as Lane,
      label: b.label,
      hint:
        b.points !== undefined
          ? `${b.points} ${b.points === 1 ? "point" : "points"}`
          : "No points yet",
    })),
    { id: TALK_LANE, lane: { kind: "talk" }, label: "Talk about it" },
  ];
}

/**
 * The board: a card per story in "Not placed", a column per bucket, and
 * "Talk about it" for the cards moved too often or put far apart. A card
 * moves by its grip (mouse, pen or finger) or its "Move to…" menu
 * (keyboard, screen reader, phone), which can also take it off the board
 * (a mistyped title, or a story split into smaller ones). The Estimation
 * Guide's reference stories show as dashed cards in their bucket, on this
 * screen only. On a phone the buckets stack, so the page never scrolls
 * sideways.
 */
export function SizingBoardView({
  board,
  onMove,
  onRemove,
  talk,
}: {
  board: SizingBoard;
  /** A card was moved to a lane (by drag or menu). */
  onMove: (itemId: string, lane: Lane, focus: () => void) => void;
  /** A card was taken off the board (from its menu, with Undo). */
  onRemove?: (itemId: string) => void;
  /** What shows under Talk about it's cards: the panel with its questions and sends. */
  talk?: (item: SizingItem) => ReactNode;
}) {
  const lanes = lanesOf(board);
  const references = useCardReferences(
    guideScaleOf(board.bucketSet),
    board.buckets.map((b) => b.label)
  );
  const triggers = useRef(new Map<string, HTMLElement | null>());
  const focusCard = (id: string) => () =>
    requestAnimationFrame(() => triggers.current.get(id)?.focus());
  const titleOf = useCallback(
    (id: string) => board.items.find((i) => i.id === id)?.title ?? "",
    [board.items]
  );

  const card = (item: SizingItem) => (
    <DraggableCard key={item.id} id={item.id} className="min-w-0">
      {(grip) => (
        <div
          className="ink-note relative flex min-w-0 flex-col gap-1 p-2"
          style={notePaper(item.contested ? "warning" : undefined)}
          data-card-id={item.id}
        >
          {item.contested && <RedCorner />}
          {/* The grip has a column of its own, so every line starts under the title. Its
              tap area on touch reaches into the card's margin and under the words. */}
          <div className="flex min-w-0 items-start gap-1.5">
            <div className="shrink-0 pointer-coarse:-mx-2.5 pointer-coarse:-my-3">{grip}</div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="break-words text-sm text-text">
                {item.id === board.anchorItemId && (
                  <span className="mr-1 inline-flex items-center gap-1 align-middle text-xs font-semibold text-accent">
                    <InkArt drawing={ANCHOR} still className="h-5 w-5" />
                    Anchor:
                  </span>
                )}
                {item.title}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-sub">
                {item.dealtTo && <PersonBadge name={item.dealtTo} className="h-7 w-7" />}
                {[
                  item.dealtTo ? `${item.dealtTo} places it` : "",
                  item.moves > 0
                    ? `moved ${item.moves} ${item.moves === 1 ? "time" : "times"}`
                    : "",
                  item.contested && item.bucketId
                    ? `last in ${board.buckets.find((b) => b.id === item.bucketId)?.label ?? ""}`
                    : "",
                  item.room ? `the room: ${roomLine(board, item.room.counts)}` : "",
                  item.storyId ? "" : "not in the backlog",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <MoveMenu
                item={item}
                lanes={lanes}
                triggerRef={(el) => triggers.current.set(item.id, el)}
                onMove={(lane) => onMove(item.id, lane, focusCard(item.id))}
                onRemove={onRemove ? () => onRemove(item.id) : undefined}
              />
            </div>
          </div>
          {item.contested && talk?.(item)}
        </div>
      )}
    </DraggableCard>
  );

  const column = (info: LaneInfo, at: number) => {
    const list = itemsIn(board, info.lane);
    const bucket = info.lane.kind === "bucket";
    const ref = info.lane.kind === "bucket" ? references(info.label) : null;
    return (
      <DropColumn
        key={info.id}
        id={info.id}
        className={cn(
          "flex min-w-0 flex-col gap-2 p-2 print:break-inside-avoid",
          info.lane.kind === "talk"
            ? "border-[1.5px] border-text/70 bg-warning/10"
            : info.lane.kind === "unplaced"
              ? "border-2 border-dashed border-sub bg-surface"
              : "border-[1.5px] border-text/70 bg-surface"
        )}
      >
        <section aria-label={bucket ? `Bucket ${info.label}` : info.label}>
          <h3
            className={cn(
              "flex justify-between gap-2 text-sm font-semibold text-text",
              bucket
                ? "items-end border-b-[1.5px] border-text/70 px-1 sm:min-h-[var(--shelf)]"
                : "items-center"
            )}
            style={bucket ? shelfRoom(at, board.buckets.length) : undefined}
          >
            {bucket ? (
              <SizeBox label={info.label} rank={at - 1} of={board.buckets.length} />
            ) : (
              <span className="inline-flex items-center gap-2">
                {info.lane.kind === "talk" && (
                  <InkArt drawing={TWO_BALLOONS} still rich className="h-9 w-9" />
                )}
                {info.label}
              </span>
            )}
            <span className={cn("text-xs font-normal text-sub", bucket && "pb-1.5 text-right")}>
              {list.length}
              {info.hint ? ` · ${info.hint}` : ""}
            </span>
          </h3>
          {ref && ref.stories.length > 0 && (
            <ul className="mt-2 space-y-1" aria-label={`Reference stories for ${info.label}`}>
              {ref.stories.slice(0, 2).map((s) => (
                <li
                  key={s.id}
                  className="rounded-[3px] border-[1.5px] border-dashed border-sub px-2 py-1 text-xs text-sub"
                >
                  Reference: {s.title}
                </li>
              ))}
            </ul>
          )}
          {list.length === 0 ? (
            <p className="mt-2 text-xs text-sub">
              {info.lane.kind === "talk"
                ? "Cards moved too often, or put far apart, wait here."
                : info.lane.kind === "unplaced"
                  ? "Every card is placed."
                  : "Empty."}
            </p>
          ) : (
            <div className="mt-2 flex flex-col gap-2.5">{list.map(card)}</div>
          )}
        </section>
      </DropColumn>
    );
  };

  return (
    <BoardDnd
      titleOf={titleOf}
      renderOverlay={(id) => <DragPreview title={titleOf(id)} />}
      onMove={(itemId, columnId) => {
        const lane = readLane(board, columnId);
        const item = board.items.find((i) => i.id === itemId);
        if (!lane || !item || laneId(laneOf(item)) === columnId) return;
        onMove(itemId, lane, focusCard(itemId));
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {lanes.filter((l) => l.lane.kind !== "talk").map(column)}
      </div>
      <div className="mt-3">{column(lanes[lanes.length - 1], lanes.length - 1)}</div>
    </BoardDnd>
  );
}

/**
 * Boxes side by side stand on one shelf, however tall each is: it keeps room for the
 * tallest of the four lanes in a wide row, two of which make up a narrower one.
 */
function shelfRoom(at: number, buckets: number): CSSProperties {
  const last = Math.min(Math.floor(at / 4) * 4 + 3, buckets);
  return { "--shelf": boxRoom(last - 1, buckets) } as CSSProperties;
}

/** The red pencil on the corner of a card people don't agree about. */
function RedCorner() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="pointer-events-none absolute right-0 top-0 h-6 w-6"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-danger"
        d="M3.4 3.2Q12 4.4 20.6 3.4Q19.8 12 20.8 21"
        strokeWidth={2.6}
      />
      <path
        className="ink-rule ink-tone-danger"
        d="M10 7.8Q14 7.2 16.4 7.8Q16 11 16.4 15"
        strokeWidth={1.8}
      />
    </svg>
  );
}

/** "Move to…": every other lane, from the keyboard as well as the mouse, and off the board. */
function MoveMenu({
  item,
  lanes,
  triggerRef,
  onMove,
  onRemove,
}: {
  item: SizingItem;
  lanes: LaneInfo[];
  triggerRef: (el: HTMLElement | null) => void;
  onMove: (lane: Lane) => void;
  onRemove?: () => void;
}) {
  const here = laneId(laneOf(item));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="sm"
          className="min-touch-coarse h-7 gap-1 self-start px-2 text-xs"
        >
          <MoveRight aria-hidden="true" />
          Move to…
          <span className="sr-only">: {item.title}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-medium text-sub">Move to</DropdownMenuLabel>
        {lanes.map((l) => (
          <DropdownMenuItem
            key={l.id}
            disabled={l.id === here}
            aria-label={l.id === here ? `${l.label} (here now)` : l.label}
            onSelect={() => onMove(l.lane)}
          >
            {l.label}
            {l.id === here && <span className="ml-auto text-xs text-sub">here</span>}
          </DropdownMenuItem>
        ))}
        {onRemove && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onRemove}>
              <Trash2 aria-hidden="true" />
              Remove from the board
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
