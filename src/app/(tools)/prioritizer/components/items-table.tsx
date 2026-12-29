"use client";

/**
 * The backlog, edited in place: a DataTable (sortable headers, one card
 * per item on a phone, so nothing scrolls sideways at 375 px) in the
 * decided order, ranked items first.
 *
 * Each embedded method (MoSCoW, WSJF, RICE, Value/Effort) has a cell that
 * shows the engine's result and opens the method's own inputs in place
 * (./score-editor). The item owns those inputs: a save writes the item, and
 * every method tool's row linked to it reads the change through. A method
 * nobody scored reads "Not scored" (or "Not sorted yet", "Not placed yet"),
 * never 0. A link made before Phase 7 reads as the tools read it: the
 * workspace's method `rows` fill what the item's old defaults hide
 * (methods withLegacyLinks), in the cell and in its editor, so the editor
 * opens on what a save would keep. Sorted by a column, the rows hold still
 * while they are edited (useFrozenSort + ResortChip, shown only while a
 * column is sorted and that column's values changed). Delete has Undo, and
 * focus moves to the next row's Delete, so the keyboard stays in the table.
 */

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import {
  DataTable,
  type DataTableColumn,
  type DataTableSort,
} from "@/components/shared/data-table";
import { RankMark } from "@/components/ink/ink-circle";
import { ResortChip } from "@/components/shared/resort-chip";
import { IconButton } from "@/components/ui/icon-button";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import {
  evaluateItemIn,
  method,
  type MethodScore,
  type Values,
} from "@/lib/prioritization/methods";
import { decidedOrder } from "@/lib/prioritization/rank";
import { rememberedPeriod, type HubMethodId } from "../hub-form";
import { HUB_EDITED, itemName } from "../method-text";
import { orderPlaces, rankOf } from "../order";
import { useFrozenSort, type SortValues } from "../use-frozen-sort";
import { MethodCell } from "./score-editor";
import { NameCell } from "./name-cell";

type View = "table" | "card";

/** What the ResortChip says changed, by the sorted column. */
const changedText = (column: string | undefined) =>
  column === "rank" ? "Ranks" : column === "name" ? "Names" : "Scores";

interface Row {
  item: BacklogItem;
  results: Record<HubMethodId, MethodScore>;
}

const sortValuesOf = (r: Row): SortValues => {
  const rank = rankOf(r.item);
  const out: SortValues = {
    // Negated, so "high to low" (the first click) puts rank 1 first.
    rank: rank === undefined ? null : -rank,
    name: r.item.name.trim().toLowerCase(),
  };
  for (const id of HUB_EDITED) out[id] = r.results[id].sortKey;
  return out;
};

export function ItemsTable({
  items,
  rows: methodRows,
  onRename,
  onDescribe,
  onSaveScores,
  onRemove,
  focusId,
  onFocused,
  emptyState,
}: {
  items: readonly BacklogItem[];
  /** The workspace's method rows: links made before Phase 7 read through them. */
  rows: readonly PrioritizationItem[];
  onRename: (id: string, name: string) => void;
  onDescribe: (id: string, description: string | undefined) => void;
  onSaveScores: (id: string, methodId: HubMethodId, values: Values) => void;
  onRemove: (id: string) => void;
  /** An item just added: its first score button takes focus once it's on screen. */
  focusId?: string | null;
  onFocused?: () => void;
  /** Shown instead of the table while the backlog is empty. */
  emptyState: ReactNode;
}) {
  const rows = useMemo<Row[]>(
    () =>
      decidedOrder(items).map((item) => ({
        item,
        results: Object.fromEntries(
          HUB_EDITED.map((id) => [id, evaluateItemIn(item, methodRows, id)])
        ) as Record<HubMethodId, MethodScore>,
      })),
    [items, methodRows]
  );
  const period = useMemo(() => rememberedPeriod(items), [items]);
  const places = useMemo(() => orderPlaces(items), [items]);
  // The table's sort, held here (a header or "Sort by" on a phone), so the
  // values hold still only while it's sorted.
  const [sort, setSort] = useState<DataTableSort | null>(null);
  const frozen = useFrozenSort(rows, (r) => r.item.id, sortValuesOf, sort);

  // After a delete: the next row's Delete (or the one above), as the rows
  // read on screen; with none left, the table's own box.
  const box = useRef<HTMLDivElement>(null);
  const focusAfterDelete = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = focusAfterDelete.current;
    if (!el) return;
    focusAfterDelete.current = null;
    (el.isConnected ? el : box.current)?.focus();
  });
  const remove = (e: MouseEvent<HTMLButtonElement>, id: string) => {
    const row = e.currentTarget.closest("tr, li");
    const next = row?.nextElementSibling ?? row?.previousElementSibling;
    focusAfterDelete.current =
      next?.querySelector<HTMLElement>("[data-delete-item]") ?? box.current;
    onRemove(id);
  };

  // The score buttons by view and item: the desktop table and the phone
  // cards are both in the DOM, and focus goes to the one on screen.
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const triggerRef = (view: View, id: string) => (el: HTMLButtonElement | null) => {
    const key = `${view}:${id}`;
    if (el) triggers.current.set(key, el);
    else triggers.current.delete(key);
  };
  useEffect(() => {
    if (!focusId) return;
    const candidates = (["table", "card"] as View[])
      .map((v) => triggers.current.get(`${v}:${focusId}`))
      .filter((el): el is HTMLButtonElement => !!el);
    if (candidates.length === 0) return;
    const shown = candidates.find((el) => el.getClientRects().length > 0) ?? candidates[0];
    shown.focus();
    onFocused?.();
  }, [focusId, rows, onFocused]);

  const cellFor = (r: Row, id: HubMethodId, view: View) => (
    <MethodCell
      item={r.item}
      rows={methodRows}
      methodId={id}
      result={r.results[id]}
      period={period}
      atEnd={view === "card"}
      onSave={(values) => onSaveScores(r.item.id, id, values)}
      triggerRef={id === HUB_EDITED[0] ? triggerRef(view, r.item.id) : undefined}
    />
  );

  const removeButton = (r: Row) => (
    <IconButton
      label={`Delete ${itemName(r.item.name)}`}
      icon={<Trash2 className="h-4 w-4" />}
      className="text-sub hover:text-danger"
      data-delete-item=""
      onClick={(e) => remove(e, r.item.id)}
    />
  );

  const nameCell = (r: Row) => (
    <NameCell
      name={r.item.name}
      description={r.item.description}
      onRename={(name) => onRename(r.item.id, name)}
      onDescribe={(d) => onDescribe(r.item.id, d)}
    />
  );

  const orderText = (r: Row) => {
    const place = places.get(r.item.id);
    return place === undefined ? (
      <span className="text-xs text-sub">Not ordered yet</span>
    ) : (
      <span>
        <span className="sr-only">Rank </span>
        <RankMark rank={place} />
      </span>
    );
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: "rank",
      header: "Order",
      width: "6rem",
      cell: orderText,
      sortValue: (r) => frozen.valueOf(r.item.id, "rank"),
    },
    {
      key: "name",
      header: "Item",
      primary: true,
      cell: nameCell,
      sortValue: (r) => frozen.valueOf(r.item.id, "name"),
    },
    ...HUB_EDITED.map(
      (id): DataTableColumn<Row> => ({
        key: id,
        header: method(id).label,
        cell: (r) => cellFor(r, id, "table"),
        sortValue: (r) => frozen.valueOf(r.item.id, id),
      })
    ),
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      sortLabel: "Actions",
      width: "3rem",
      cell: removeButton,
    },
  ];

  return (
    // Focusable only from code: where a delete leaves focus when no row is left.
    // On paper the column of the bins is left out: it prints empty, and the names need its room.
    <div
      ref={box}
      tabIndex={-1}
      className="rounded focus:outline-none print:[&_:is(td,th)]:px-2 print:[&_:is(td,th):last-child]:hidden"
    >
      {rows.length === 0 ? (
        emptyState
      ) : (
        <>
          <ResortChip
            isStale={frozen.isStale}
            onResort={frozen.resort}
            what={changedText(sort?.key)}
          />
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.item.id}
            sort={sort}
            onSortChange={setSort}
            caption="Backlog items"
            renderCard={(r) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  {orderText(r)}
                  {removeButton(r)}
                </div>
                {nameCell(r)}
                <dl className="grid grid-cols-1 gap-1">
                  {HUB_EDITED.map((id) => (
                    <div key={id} className="flex items-center justify-between gap-2">
                      <dt className="text-xs text-sub">{method(id).label}</dt>
                      <dd className="min-w-0 text-right">{cellFor(r, id, "card")}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          />
        </>
      )}
    </div>
  );
}
