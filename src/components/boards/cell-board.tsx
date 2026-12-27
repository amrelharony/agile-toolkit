"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, MoveRight } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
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
import { cn } from "@/lib/utils";
import { BoardDnd, DragPreview, DraggableCard, DropColumn } from "./board-dnd";

/** A card's name when its text is empty. */
const UNTITLED = "Untitled card";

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

  const renderCell = (cell: BoardCell, heading: "h3" | "h4", lane?: BoardLane) => {
    const key = cellKey(cell);
    const list = byCell.get(key) ?? [];
    const max = cellMax(layout, cell);
    const full = max !== undefined && list.length >= max;
    const Heading = heading;
    const inTray = cell.col === null;
    const ranked = Boolean(layout.ranked) && !inTray;
    const List = ranked ? "ol" : "ul";
    const items = (
      <List className="min-h-[4.5rem] space-y-2">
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
            renderCard={renderCard}
            renderActions={renderActions}
          />
        ))}
      </List>
    );
    return (
      <div
        key={key}
        role="group"
        aria-label={cellName(layout, cell)}
        className={cn(
          "min-w-0 rounded-lg border p-2",
          inTray ? "border-dashed border-border bg-surface-deep" : "border-border bg-surface"
        )}
      >
        <div className="mb-1 flex min-w-0 items-start justify-between gap-2">
          <Heading className="min-w-0 break-words text-sm font-semibold text-text">
            {inTray ? cellName(layout, cell) : (lane?.label ?? cellName(layout, cell))}
          </Heading>
          <span className="shrink-0 font-data text-xs text-sub" aria-hidden="true">
            {max !== undefined ? `${list.length} / ${max}` : list.length}
          </span>
          {full && <span className="sr-only">(full)</span>}
        </div>
        {lane?.hint && <p className="mb-2 break-words text-xs text-sub">{lane.hint}</p>}
        {draggable ? (
          <DropColumn id={key} className="min-w-0">
            {items}
          </DropColumn>
        ) : (
          items
        )}
      </div>
    );
  };

  /**
   * The column tracks from `md`: equal shares, but never narrower than a
   * card's buttons need (three or four columns) or than 10rem (more). Past
   * that the board scrolls sideways.
   */
  const n = layout.columns.length;
  const tracks = `repeat(${n}, minmax(${n > 4 ? "10rem" : n > 2 ? "8.75rem" : "0"}, 1fr))`;

  /**
   * A row of cells: a swipe row on a phone. From `md` a board without rows
   * makes it a grid (wider lanes scroll inside it); on a board with rows it
   * lays its cells into the board's shared column tracks instead (a
   * subgrid), so every row lines up and they all scroll sideways together.
   */
  const lanes = (row: BoardLane | null, heading: "h3" | "h4") => (
    <div
      className={cn(
        "scroll-x-snap py-1 md:grid md:gap-3",
        row && "md:col-span-full md:grid-cols-subgrid md:overflow-visible"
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
          className="relative flex min-w-0 flex-col gap-3 md:grid md:overflow-x-auto"
          style={{ gridTemplateColumns: tracks }}
        >
          {rows.map((row) => {
            const rowHead = `${uid}-row-${row.id}`;
            return (
              <div
                key={row.id}
                role="group"
                aria-labelledby={rowHead}
                className="min-w-0 space-y-1 md:col-span-full md:grid md:grid-cols-subgrid"
              >
                {/* The row's name stays in view while the board scrolls sideways. */}
                <div className="min-w-0 space-y-1 md:sticky md:left-0 md:col-span-full md:w-fit md:max-w-prose">
                  <h3 id={rowHead} className="break-words text-sm font-semibold text-text">
                    {row.label}
                  </h3>
                  {row.hint && <p className="break-words text-xs text-sub">{row.hint}</p>}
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
        return <DragPreview title={card ? nameOf(card) : UNTITLED} />;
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
  renderCard?: (card: C) => ReactNode;
  renderActions?: (card: C) => ReactNode;
}) {
  const placed = cell.col !== null;
  const shift = layout.shift;
  const current = card.shift ?? 0;
  const actions = renderActions?.(card);

  const content = (grip: ReactNode) => (
    <>
      <div className="flex min-w-0 items-start gap-1">
        {grip}
        <p className="min-w-0 flex-1 break-words font-medium text-text">
          {card.text.trim() ? card.text : UNTITLED}
        </p>
      </div>
      {card.note && card.note.trim() && (
        <p className="mt-1 whitespace-pre-line break-words text-xs text-sub">{card.note}</p>
      )}
      {renderCard?.(card)}
      {refusal && <p className="mt-1 text-xs font-medium text-danger">{refusal}</p>}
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

  return (
    <li ref={liRef} data-card-id={card.id} tabIndex={-1} className="min-w-0 outline-none">
      {draggable ? (
        <DraggableCard id={card.id} className="rounded-md border border-border bg-bg p-2 text-sm">
          {content}
        </DraggableCard>
      ) : (
        <div className="rounded-md border border-border bg-bg p-2 text-sm">{content(null)}</div>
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
