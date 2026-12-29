"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, MoveRight } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { RankMark } from "@/components/ink/ink-circle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useReturnFocus } from "@/hooks/use-return-focus";
import {
  TRAY_CELL,
  boardCells,
  cardCell,
  cardsByCell,
  cellKey,
  cellMax,
  cellName,
  hasTray,
  moveCard,
  setShift,
  shiftLabel,
  shiftValues,
  stepCard,
  type BoardCard,
  type BoardCell,
  type BoardLane,
  type BoardLayout,
  type BoardMove,
} from "@/lib/boards/model";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { LaneHeadArt, TrayRim, notePaper } from "./board-art";
import { BoardDnd, DragPreview, DraggableCard, DropColumn } from "./board-dnd";

/** A card's name when its text is empty. */
const UNTITLED = "Untitled card";

/** A card is a slip of paper lying in its cell. */
const CARD = "ink-note p-2 text-sm";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * A layer a card's own buttons can open over the page (a confirm dialog, a
 * menu, a popover or a select's list). Radix portals each one to the end of
 * the body, outside the board's section.
 */
const LAYER =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]';

/** Whether `el` is in a layer outside the board (a board drawn inside a dialog doesn't count that dialog). */
const inLayerOutside = (el: Element, root: HTMLElement | null) => {
  const layer = el.closest(LAYER);
  return layer !== null && !(root && layer.contains(root));
};

/**
 * What a board's lanes and cards carry in drawings. All of it is decoration,
 * hidden from assistive tech: the words beside it say the same.
 */
export interface BoardArt<C extends BoardCard = BoardCard> {
  /** A picture beside a card's whole body, for cards that differ in kind. */
  card?: (card: C) => ReactNode;
  /** A small one before a card's text: a person's badge. */
  lead?: (card: C) => ReactNode;
  /** The paint of a card's paper. Plain paper without one. */
  cardTone?: (card: C) => InkTone | undefined;
  /** A picture before a lane's name. */
  lane?: (lane: BoardLane, row: BoardLane | null) => ReactNode;
  /** The paint of a lane's head (`lanePaint` tells teams and rooms apart). */
  laneTone?: (lane: BoardLane) => InkTone | undefined;
  /** A picture before a row's name. */
  row?: (row: BoardLane) => ReactNode;
}

export interface CellBoardProps<C extends BoardCard = BoardCard> {
  /** The board's lanes, tray and rules (`layoutProblems` passes for it). */
  layout: BoardLayout;
  /** The cards, read through `cleanBoardCards` (the tool's reader). The board never drops one. */
  cards: readonly C[];
  /**
   * A card moved, or its shift changed: `next` is the whole list (only the
   * cards that changed are new objects) and `moved` that card's id. A
   * refused move never calls it: the board says why under the card and
   * announces it once.
   */
  onChange: (next: C[], info: { moved: string }) => void;
  /** More on a card, under its text and note (chips, a band, counts). */
  renderCard?: (card: C) => ReactNode;
  /** The card's own buttons (Edit, Delete, Send to), after the board's Move controls. */
  renderActions?: (card: C) => ReactNode;
  /** Pictures and paint for the lanes and cards. */
  art?: BoardArt<C>;
  /** The card's name in control names and announcements ("Move Mastery up"); default its text. */
  cardLabel?: (card: C) => string;
  /** The board's name, for its region. */
  label: string;
  /** Read-only: no drag, no Move controls, the shift shown but fixed. */
  disabled?: boolean;
  /** Drag with a mouse, pen or finger as well as the Move controls (default true). */
  drag?: boolean;
  className?: string;
}

/**
 * Cards in a grid of cells: columns, rows on a board with them, and a tray
 * for cards not placed yet (P3.0 §3.1).
 *
 * - Drag is optional. Every card has a "Move to…" menu listing every cell,
 *   and Move up and Move down in a ranked board's cells, so keyboard and
 *   screen-reader users have a full path.
 * - The shift (a ranked board's "how the change moves it") is a group of
 *   radios on each placed card.
 * - A refused move ("This cell is full.") shows under its card, never as a
 *   toast, and is announced once; a move is announced once too: "Moved
 *   Mastery to Most important at the top, 2 of 10."
 * - On a phone the columns are a swipe row (`scroll-x-snap`) and each row of
 *   a board with rows is its own stacked section. From `md` the board is one
 *   CSS grid: a board with rows shares its column tracks across the rows (a
 *   subgrid in one sideways scroller), so the rows line up and scroll
 *   together when many columns need more room. The tray comes first.
 * - Focus stays on the control that moved a card (its "Move to…" button, or
 *   its Move up or Move down), and goes to the next card when the page
 *   removes the one that had focus, also when the page asked first in a
 *   confirm dialog or put Delete in a menu (focus moves once that closes).
 */
export function CellBoard<C extends BoardCard = BoardCard>({
  layout,
  cards,
  onChange,
  renderCard,
  renderActions,
  art,
  cardLabel,
  label,
  disabled = false,
  drag = true,
  className,
}: CellBoardProps<C>) {
  const announce = useAnnounce();
  const { refFor, returnTo } = useReturnFocus();
  const uid = useId();
  const rootRef = useRef<HTMLElement>(null);
  const [refusal, setRefusal] = useState<{ id: string; text: string } | null>(null);

  const nameOf = useCallback(
    (card: C) => oneLine(cardLabel ? cardLabel(card) : card.text) || UNTITLED,
    [cardLabel]
  );

  const rows = layout.rows && layout.rows.length > 0 ? layout.rows : null;
  const cells = useMemo(() => boardCells(layout), [layout]);
  const byCell = useMemo(() => cardsByCell(cards, layout), [cards, layout]);
  const trayKey = cellKey(TRAY_CELL);
  const trayCards = byCell.get(trayKey) ?? [];
  // A tray shows when the board has one, or (never with clean cards) when a card is on a lane it doesn't have.
  const showTray = hasTray(layout) || trayCards.length > 0;
  const cellByKey = useMemo(() => {
    const map = new Map<string, BoardCell>([[trayKey, TRAY_CELL]]);
    for (const cell of cells) map.set(cellKey(cell), cell);
    return map;
  }, [cells, trayKey]);

  /** Every card's id in reading order: the tray, then each cell. */
  const readingOrder = useMemo(() => {
    const keys = [trayKey, ...cells.filter((c) => c.col !== null).map(cellKey)];
    return keys.flatMap((key) => (byCell.get(key) ?? []).map((c) => c.id));
  }, [byCell, cells, trayKey]);

  /* ── Moves ─────────────────────────────────────────────────────── */

  /** Where a card is in its cell after a change: "2 of 5". */
  const placeOf = (next: C[], id: string) => {
    const card = next.find((c) => c.id === id);
    const cell = card ? cardCell(card, layout) : TRAY_CELL;
    const list = cardsByCell(next, layout).get(cellKey(cell)) ?? [];
    return { cell, at: list.findIndex((c) => c.id === id) + 1, of: list.length };
  };

  const commit = (card: C, result: BoardMove<C>, say: (next: C[]) => string, focusKey?: string) => {
    if (result.refused) {
      setRefusal({ id: card.id, text: result.refused });
      announce(result.refused);
      return;
    }
    if (result.cards === cards) return;
    setRefusal(null);
    onChange(result.cards, { moved: card.id });
    announce(say(result.cards));
    if (focusKey) returnTo(focusKey);
  };

  /** Move to a cell: from the menu (focus follows the card) or a drop (focus stays where the pointer left it). */
  const moveTo = (card: C, cell: BoardCell, { refocus }: { refocus: boolean }) =>
    commit(
      card,
      moveCard(cards, card.id, cell, layout),
      (next) => {
        const p = placeOf(next, card.id);
        return `Moved ${nameOf(card)} to ${cellName(layout, p.cell)}, ${p.at} of ${p.of}.`;
      },
      refocus ? `move:${card.id}` : undefined
    );

  const step = (card: C, dir: "up" | "down") =>
    commit(
      card,
      stepCard(cards, card.id, dir, layout),
      (next) => {
        const p = placeOf(next, card.id);
        return `Moved ${nameOf(card)} ${dir}, ${p.at} of ${p.of}.`;
      },
      `${dir}:${card.id}`
    );

  const shiftTo = (card: C, value: number) => {
    if (!layout.shift) return;
    const next = setShift(cards, card.id, value, layout);
    if (next === cards) return;
    setRefusal(null);
    onChange(next, { moved: card.id });
    announce(`${nameOf(card)}: ${shiftLabel(layout.shift, value)}.`);
  };

  /* ── Focus after a card leaves ─────────────────────────────────── */

  const draggable = drag && !disabled;

  const focused = useRef<string | null>(null);
  const shownOrder = useRef<string[]>(readingOrder);
  const cardEls = useRef(new Map<string, HTMLLIElement>());
  /** Set while a removed card's dialog or menu still holds focus: stops waiting for it to close. */
  const stopWaiting = useRef<(() => void) | null>(null);

  /** Focus the first card after `lost` in `before` that is still shown, else the one before it, else the board. */
  const focusAfter = useCallback((before: readonly string[], lost: string) => {
    const now = shownOrder.current;
    const at = before.indexOf(lost);
    const next =
      before.slice(at + 1).find((id) => now.includes(id)) ??
      before
        .slice(0, Math.max(at, 0))
        .reverse()
        .find((id) => now.includes(id));
    const el = next ? cardEls.current.get(next) : null;
    if (el) (el.querySelector<HTMLElement>("[data-board-focus]") ?? el).focus();
    else rootRef.current?.focus();
  }, []);

  /**
   * The card went while focus was in a layer it opened (Delete behind a
   * confirm dialog or in a menu). The layer is still closing, and focus
   * drops to the page body once it has gone (its opener went with the card),
   * so wait for that: every layer leaves the DOM when it closes. Focus that
   * moves anywhere else first (the page placed it) ends the wait.
   */
  const waitForLayer = useCallback(
    (before: readonly string[], lost: string) => {
      stopWaiting.current?.();
      const observer = new MutationObserver(() => {
        const root = rootRef.current;
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) {
          if (!root?.contains(active) && inLayerOutside(active, root)) return;
          stop();
          return;
        }
        stop();
        focusAfter(before, lost);
      });
      const stop = () => {
        observer.disconnect();
        if (stopWaiting.current === stop) stopWaiting.current = null;
      };
      observer.observe(document.body, { childList: true, subtree: true });
      stopWaiting.current = stop;
    },
    [focusAfter]
  );

  useEffect(() => {
    const before = shownOrder.current;
    shownOrder.current = readingOrder;
    const lost = focused.current;
    if (!lost || readingOrder.includes(lost)) return;
    focused.current = null;
    // Only when the card took focus with it, or a layer it opened still holds
    // focus while closing: a page that placed focus itself keeps it.
    const root = rootRef.current;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) {
      if (!root?.contains(active) && inLayerOutside(active, root)) waitForLayer(before, lost);
      return;
    }
    focusAfter(before, lost);
  }, [readingOrder, focusAfter, waitForLayer]);

  // Which card holds focus. Focus that goes somewhere else on the page
  // forgets it. Focus that goes into a layer outside the board (a dialog or
  // menu the card opened, portalled to the body) keeps it, and so does focus
  // lost with a removed card (no next element), for the effect above.
  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const root = rootRef.current;
      const target = e.target;
      if (!root || !(target instanceof Element)) return;
      if (root.contains(target)) {
        stopWaiting.current?.();
        focused.current = target.closest("[data-card-id]")?.getAttribute("data-card-id") ?? null;
      } else if (!inLayerOutside(target, root)) {
        stopWaiting.current?.();
        focused.current = null;
      }
    };
    // On the document: a portalled layer's focus events never reach the board's section.
    document.addEventListener("focusin", onIn);
    return () => {
      document.removeEventListener("focusin", onIn);
      stopWaiting.current?.();
    };
  }, []);

  /* ── Drawing ───────────────────────────────────────────────────── */

  const n = layout.columns.length;

  const renderCell = (cell: BoardCell, heading: "h3" | "h4", lane?: BoardLane) => {
    const key = cellKey(cell);
    const list = byCell.get(key) ?? [];
    const max = cellMax(layout, cell);
    const full = max !== undefined && list.length >= max;
    const Heading = heading;
    const inTray = cell.col === null;
    const ranked = Boolean(layout.ranked) && !inTray;
    const List = ranked ? "ol" : "ul";
    const at = lane ? layout.columns.indexOf(lane) : 0;
    const items = (
      <List
        className={cn(
          "min-h-[4.5rem]",
          // The tray is as wide as the board: its cards lie side by side.
          inTray
            ? "grid content-start items-start gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]"
            : "space-y-2"
        )}
      >
        {list.map((card) => (
          <CardItem
            key={card.id}
            card={card}
            layout={layout}
            name={nameOf(card)}
            cell={cell}
            index={list.indexOf(card)}
            count={list.length}
            ranked={ranked}
            disabled={disabled}
            draggable={draggable}
            refusal={refusal?.id === card.id ? refusal.text : null}
            radioName={`${uid}-shift-${card.id}`}
            cellByKey={cellByKey}
            byCell={byCell}
            showTray={hasTray(layout)}
            rows={rows}
            liRef={(el) => {
              if (el) cardEls.current.set(card.id, el);
              else cardEls.current.delete(card.id);
            }}
            moveRef={refFor(`move:${card.id}`)}
            upRef={refFor(`up:${card.id}`)}
            downRef={refFor(`down:${card.id}`)}
            onMoveTo={(to) => moveTo(card, to, { refocus: true })}
            onStep={(dir) => step(card, dir)}
            onShift={(value) => shiftTo(card, value)}
            wide={!inTray && n === 1}
            art={art}
            renderCard={renderCard}
            renderActions={renderActions}
          />
        ))}
      </List>
    );
    const picture = lane && art?.lane?.(lane, rows?.find((r) => r.id === cell.row) ?? null);
    const head = (
      <>
        <div
          className={cn(
            "flex min-w-0 justify-between gap-2",
            picture ? "items-center" : "items-start"
          )}
        >
          {picture && (
            // A narrow lane keeps its head for the name; its paint still tells it apart.
            <span className="hidden shrink-0 @[10rem]:block" aria-hidden="true">
              {picture}
            </span>
          )}
          <Heading className="min-w-0 flex-1 break-words text-sm font-semibold text-text">
            {inTray ? cellName(layout, cell) : (lane?.label ?? cellName(layout, cell))}
          </Heading>
          <span
            className="shrink-0 rounded-[4px_6px_5px_3px] border border-border bg-card px-1.5 font-data text-xs leading-5 text-sub"
            aria-hidden="true"
          >
            {max !== undefined ? `${list.length} / ${max}` : list.length}
          </span>
          {full && <span className="sr-only">(full)</span>}
        </div>
        {lane?.hint && <p className="mt-0.5 break-words text-xs text-sub">{lane.hint}</p>}
      </>
    );
    // What is still free: the places left in a ranked cell, or the one slip an empty cell waits for.
    const free = inTray ? 0 : ranked && max !== undefined ? max - list.length : list.length ? 0 : 1;
    const cards = (
      <div className="relative">
        {items}
        {free > 0 && (
          <FreePlaces count={free} from={ranked ? list.length + 1 : null} below={list.length > 0} />
        )}
      </div>
    );
    const drop = draggable ? (
      <DropColumn id={key} className="min-w-0">
        {cards}
      </DropColumn>
    ) : (
      cards
    );
    return (
      <div
        key={key}
        role="group"
        aria-label={cellName(layout, cell)}
        className={cn(
          "relative isolate min-w-0 p-2",
          // A tray no longer than half a sheet stays in one piece on paper.
          inTray && list.length <= 9 && "print:break-inside-avoid",
          inTray
            ? "rounded-[8px_6px_9px_7px] border-[1.75px] border-text bg-card"
            : "rounded-[10px_7px_12px_8px] border border-border bg-surface"
        )}
      >
        {inTray ? (
          <>
            <TrayRim />
            <div className="min-w-0 rounded-[4px_3px_5px_4px] border border-text bg-surface-deep p-2">
              <div className="mb-2">{head}</div>
              {drop}
            </div>
          </>
        ) : (
          <>
            <div className="relative isolate -mx-2 -mt-2 mb-2.5 px-2 pb-2.5 pt-2 @container">
              <LaneHeadArt tone={lane && art?.laneTone?.(lane)} seed={at} />
              {head}
            </div>
            {drop}
          </>
        )}
      </div>
    );
  };

  /**
   * The column tracks from `md`: equal shares, but never narrower than a
   * card's buttons need (three or four columns) or than 10rem (more). Past
   * that the board scrolls sideways.
   */
  const tracks = `repeat(${n}, minmax(${n > 4 ? "10rem" : n > 2 ? "9.25rem" : "0"}, 1fr))`;

  /**
   * A row of cells: a swipe row on a phone. From `md` a board without rows
   * makes it a grid (wider lanes scroll inside it); on a board with rows it
   * lays its cells into the board's shared column tracks instead (a
   * subgrid), so every row lines up and they all scroll sideways together.
   * On paper each row is a grid of its own with the same tracks: a subgrid that
   * comes to the end of a sheet has its cards under the next row's.
   */
  const lanes = (row: BoardLane | null, heading: "h3" | "h4") => (
    <div
      className={cn(
        "scroll-x-snap py-1 md:grid md:gap-3 print:grid print:gap-3",
        row &&
          "md:col-span-full md:grid-cols-subgrid md:overflow-visible print:grid-cols-[var(--tracks)]"
      )}
      style={row ? undefined : { gridTemplateColumns: tracks }}
    >
      {layout.columns.map((col) => (
        <div
          key={col.id}
          className={cn(
            "min-w-0 md:basis-auto",
            n === 1 ? "basis-full" : "basis-[80%] xs:basis-[70%] sm:basis-[45%]"
          )}
        >
          {renderCell({ col: col.id, row: row?.id ?? null }, heading, col)}
        </div>
      ))}
    </div>
  );

  const body = (
    <section
      ref={rootRef}
      aria-label={label}
      tabIndex={-1}
      className={cn("min-w-0 space-y-3 outline-none", className)}
    >
      {showTray && renderCell(TRAY_CELL, "h3")}
      {rows ? (
        // Stacked rows on a phone; from `md` one grid in one sideways scroller,
        // so a slot read across many spaces stays lined up.
        <div
          className="relative flex min-w-0 flex-col gap-3 md:grid md:overflow-x-auto print:block print:space-y-3"
          style={{ gridTemplateColumns: tracks, "--tracks": tracks } as CSSProperties}
        >
          {rows.map((row) => {
            const rowHead = `${uid}-row-${row.id}`;
            return (
              <div
                key={row.id}
                role="group"
                aria-labelledby={rowHead}
                className="min-w-0 space-y-1 md:col-span-full md:grid md:grid-cols-subgrid print:block print:break-inside-avoid"
              >
                {/* The row's name stays in view while the board scrolls sideways. */}
                <div className="flex min-w-0 items-center gap-2 md:sticky md:left-0 md:col-span-full md:w-fit md:max-w-prose">
                  {art?.row && (
                    <span className="shrink-0" aria-hidden="true">
                      {art.row(row)}
                    </span>
                  )}
                  <div className="min-w-0 space-y-1">
                    <h3 id={rowHead} className="break-words text-sm font-semibold text-text">
                      {row.label}
                    </h3>
                    {row.hint && <p className="break-words text-xs text-sub">{row.hint}</p>}
                  </div>
                </div>
                {lanes(row, "h4")}
              </div>
            );
          })}
        </div>
      ) : (
        lanes(null, "h3")
      )}
    </section>
  );

  if (!draggable) return body;
  const byId = (id: string) => cards.find((c) => c.id === id);
  return (
    <BoardDnd
      titleOf={(id) => {
        const card = byId(id);
        return card ? nameOf(card) : UNTITLED;
      }}
      renderOverlay={(id) => {
        const card = byId(id);
        return (
          <DragPreview
            title={card ? nameOf(card) : UNTITLED}
            art={card && (art?.lead ?? art?.card)?.(card)}
            tone={card && art?.cardTone?.(card)}
          />
        );
      }}
      onMove={(id, key) => {
        const card = byId(id);
        const cell = cellByKey.get(key);
        if (card && cell) moveTo(card, cell, { refocus: false });
      }}
    >
      {body}
    </BoardDnd>
  );
}

/**
 * The places of a cell nobody has taken yet, as dashed outlines: numbered ones
 * after a ranked cell's cards, or one slip lying in an empty cell. The count at
 * the cell's head says it.
 */
function FreePlaces({
  count,
  from,
  below,
}: {
  count: number;
  /** The first free place's number, or null when places have none. */
  from: number | null;
  /** Under the cards already there; an empty cell's places take the list's own room. */
  below: boolean;
}) {
  if (from === null) {
    return (
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-16 rounded-[3px_5px_4px_6px] border border-dashed border-border"
        aria-hidden="true"
      />
    );
  }
  return (
    <div
      className={cn("pointer-events-none space-y-2", below ? "mt-2" : "-mt-[4.5rem]")}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-2">
          <RankMark rank={from + i} />
          <span className="h-11 min-w-0 flex-1 rounded-[3px_5px_4px_6px] border border-dashed border-border" />
        </div>
      ))}
    </div>
  );
}

/** One card: its text, note and extras, then its Move controls, shift and actions. */
function CardItem<C extends BoardCard>({
  card,
  layout,
  name,
  cell,
  index,
  count,
  ranked,
  disabled,
  draggable,
  refusal,
  radioName,
  cellByKey,
  byCell,
  showTray,
  rows,
  liRef,
  moveRef,
  upRef,
  downRef,
  onMoveTo,
  onStep,
  onShift,
  wide,
  art,
  renderCard,
  renderActions,
}: {
  card: C;
  layout: BoardLayout;
  name: string;
  cell: BoardCell;
  index: number;
  count: number;
  ranked: boolean;
  disabled: boolean;
  draggable: boolean;
  refusal: string | null;
  radioName: string;
  cellByKey: ReadonlyMap<string, BoardCell>;
  byCell: ReadonlyMap<string, readonly C[]>;
  showTray: boolean;
  rows: readonly BoardLane[] | null;
  liRef: (el: HTMLLIElement | null) => void;
  moveRef: (el: HTMLElement | null) => void;
  upRef: (el: HTMLElement | null) => void;
  downRef: (el: HTMLElement | null) => void;
  onMoveTo: (cell: BoardCell) => void;
  onStep: (dir: "up" | "down") => void;
  onShift: (value: number) => void;
  /** In a lane as wide as the board: the controls stand beside the words, not under them. */
  wide: boolean;
  art?: BoardArt<C>;
  renderCard?: (card: C) => ReactNode;
  renderActions?: (card: C) => ReactNode;
}) {
  const placed = cell.col !== null;
  const shift = layout.shift;
  const current = card.shift ?? 0;
  const actions = renderActions?.(card);
  const picture = art?.card?.(card);
  const lead = art?.lead?.(card);

  const words = (grip: ReactNode) => (
    <>
      <div className="flex min-w-0 items-start gap-1 pointer-coarse:items-center">
        {grip}
        {lead && (
          <span className="-mt-1 mr-1 shrink-0" aria-hidden="true">
            {lead}
          </span>
        )}
        <p className="min-w-0 flex-1 break-words font-medium text-text">
          {card.text.trim() ? card.text : UNTITLED}
        </p>
      </div>
      {card.note && card.note.trim() && (
        <p className="mt-1 whitespace-pre-line break-words text-xs text-sub">{card.note}</p>
      )}
      {renderCard?.(card)}
      {refusal && <p className="mt-1 text-xs font-medium text-danger">{refusal}</p>}
    </>
  );
  const controls = (
    <>
      {shift && placed && (
        <fieldset className="mt-2 min-w-0" disabled={disabled}>
          <legend className="text-xs text-sub">
            {shift.label}
            <span className="sr-only">: {name}</span>
          </legend>
          <div className="mt-1 flex min-w-0 flex-wrap gap-1">
            {shiftValues(shift).map((value) => (
              <label
                key={value}
                className={cn(
                  "inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs text-text pointer-coarse:min-h-11",
                  current === value ? "border-accent font-semibold" : "border-border"
                )}
              >
                <input
                  type="radio"
                  name={radioName}
                  className="h-3.5 w-3.5 shrink-0"
                  checked={current === value}
                  onChange={() => onShift(value)}
                />
                {shiftLabel(shift, value)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {(!disabled || actions) && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1">
          {!disabled && (
            <MoveMenu
              name={name}
              cell={cell}
              layout={layout}
              cellByKey={cellByKey}
              byCell={byCell}
              showTray={showTray}
              rows={rows}
              triggerRef={moveRef}
              onMoveTo={onMoveTo}
            />
          )}
          {!disabled && ranked && (
            <>
              <IconButton
                ref={upRef}
                label={`Move ${name} up`}
                icon={<ArrowUp aria-hidden="true" />}
                aria-disabled={index === 0}
                className="aria-disabled:opacity-50"
                onClick={() => onStep("up")}
              />
              <IconButton
                ref={downRef}
                label={`Move ${name} down`}
                icon={<ArrowDown aria-hidden="true" />}
                aria-disabled={index === count - 1}
                className="aria-disabled:opacity-50"
                onClick={() => onStep("down")}
              />
            </>
          )}
          {actions}
        </div>
      )}
    </>
  );
  const content = (grip: ReactNode) => {
    const drawn = picture ? (
      <span className="shrink-0" aria-hidden="true">
        {picture}
      </span>
    ) : null;
    if (wide)
      return (
        <div className="@container">
          <div
            className={cn(
              "grid min-w-0 items-start gap-x-3 @lg:gap-x-4",
              drawn
                ? "grid-cols-[auto_minmax(0,1fr)] @lg:grid-cols-[auto_minmax(0,1fr)_auto]"
                : "@lg:grid-cols-[minmax(0,1fr)_auto]"
            )}
          >
            {drawn}
            <div className="min-w-0">{words(grip)}</div>
            {/* Under both where the card is narrow, so the buttons keep one row. */}
            <div className={cn("min-w-0 @lg:-mt-2", drawn && "col-span-2 @lg:col-span-1")}>
              {controls}
            </div>
          </div>
        </div>
      );
    if (!drawn)
      return (
        <>
          {words(grip)}
          {controls}
        </>
      );
    return (
      <div className="flex min-w-0 items-start gap-3">
        {drawn}
        <div className="min-w-0 flex-1">
          {words(grip)}
          {controls}
        </div>
      </div>
    );
  };

  const paper = notePaper(art?.cardTone?.(card));
  const box = draggable ? (
    <DraggableCard id={card.id} className={CARD} style={paper}>
      {content}
    </DraggableCard>
  ) : (
    <div className={CARD} style={paper}>
      {content(null)}
    </div>
  );
  return (
    <li
      ref={liRef}
      data-card-id={card.id}
      tabIndex={-1}
      className={cn("min-w-0 outline-none", ranked && "flex items-start gap-2")}
    >
      {ranked ? (
        <>
          <RankMark rank={index + 1} decorative className="mt-2" />
          <div className="min-w-0 flex-1">{box}</div>
        </>
      ) : (
        box
      )}
    </li>
  );
}

/** "Move to…": every cell, grouped by row on a board with rows; the card's own cell is disabled. */
function MoveMenu<C extends BoardCard>({
  name,
  cell,
  layout,
  cellByKey,
  byCell,
  showTray,
  rows,
  triggerRef,
  onMoveTo,
}: {
  name: string;
  cell: BoardCell;
  layout: BoardLayout;
  cellByKey: ReadonlyMap<string, BoardCell>;
  byCell: ReadonlyMap<string, readonly C[]>;
  showTray: boolean;
  rows: readonly BoardLane[] | null;
  triggerRef: (el: HTMLElement | null) => void;
  onMoveTo: (cell: BoardCell) => void;
}) {
  const here = cellKey(cell);
  const item = (to: BoardCell, text: string) => {
    const key = cellKey(to);
    const isHere = key === here;
    const max = cellMax(layout, to);
    const full = !isHere && max !== undefined && (byCell.get(key)?.length ?? 0) >= max;
    const named = cellName(layout, to);
    return (
      <DropdownMenuItem
        key={key}
        disabled={isHere}
        aria-label={isHere ? `${named} (here now)` : full ? `${named} (full)` : named}
        onSelect={() => onMoveTo(to)}
      >
        <span className="min-w-0 break-words">{text}</span>
        {isHere && <span className="ml-auto shrink-0 text-xs text-sub">here</span>}
        {full && <span className="ml-auto shrink-0 text-xs text-sub">full</span>}
      </DropdownMenuItem>
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="sm"
          data-board-focus=""
          className="min-touch-coarse h-7 gap-1 px-2 text-xs"
        >
          <MoveRight aria-hidden="true" />
          Move to…
          <span className="sr-only">: {name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-medium text-sub">Move to</DropdownMenuLabel>
        {showTray && item(TRAY_CELL, cellName(layout, TRAY_CELL))}
        {rows
          ? rows.map((row) => (
              <DropdownMenuGroup key={row.id}>
                <DropdownMenuLabel className="text-xs font-medium text-sub">
                  {row.label}
                </DropdownMenuLabel>
                {layout.columns.map((col) => {
                  const to = cellByKey.get(cellKey({ col: col.id, row: row.id }));
                  return to ? item(to, col.label) : null;
                })}
              </DropdownMenuGroup>
            ))
          : layout.columns.map((col) => {
              const to = cellByKey.get(cellKey({ col: col.id, row: null }));
              return to ? item(to, col.label) : null;
            })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
