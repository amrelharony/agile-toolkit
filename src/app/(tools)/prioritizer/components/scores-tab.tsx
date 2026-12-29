"use client";

/**
 * Tab "All methods": every backlog item scored by every method, side by
 * side, with a one-sentence verdict. A DataTable: sortable by any method,
 * one card per item on a phone.
 *
 * MoSCoW, WSJF, RICE and Value/Effort come from each item's own inputs
 * (the table above). ICE, Kano and Cost of Delay come from the latest row
 * in those tools linked to the item; when an item has no score in a method
 * the cell links to the method's tool with the item preselected.
 */

import { useRef } from "react";
import Link from "@/components/motion/transition-link";
import { LayoutGrid } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { BUCKET_ART } from "@/components/prioritization/moscow-art";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { SectionCard } from "@/components/shared/section-card";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import {
  FRAMEWORKS,
  scoreWithHref,
  type PrioritizationFramework,
} from "@/lib/prioritization/frameworks";
import {
  evaluateItem,
  method,
  type MethodId,
  type MethodScore,
} from "@/lib/prioritization/methods";
import { isMoscowBucket } from "@/lib/prioritization/methods/moscow";
import { isValueEffortQuadrant } from "@/lib/prioritization/methods/value-effort";
import type { InkDrawing } from "@/lib/ink/types";
import { decidedOrder, rankByMethod } from "@/lib/prioritization/rank";
import { NAME_MAX } from "../hub-form";
import { QUADRANT_ART } from "../quadrant-art";
import { itemName, methodPlaces, methodText } from "../method-text";
import { useTableName } from "../use-table-name";
import { methodsVerdict } from "../verdict";
import { shareOfTop } from "./cells";

/** Methods whose result is a number, set in the data font. */
const NUMERIC = new Set<string>(["wsjf", "rice", "ice", "cost-of-delay"]);

/** The picture of a MoSCoW bucket or a Value/Effort quadrant. */
function pictureOf(bucket: string | null): InkDrawing | undefined {
  if (isMoscowBucket(bucket)) return BUCKET_ART[bucket];
  return isValueEffortQuadrant(bucket) ? QUADRANT_ART[bucket] : undefined;
}

interface Row {
  item: BacklogItem;
  results: Record<MethodId, MethodScore>;
}

export function ScoresTab({
  items,
  rows,
}: {
  items: readonly BacklogItem[];
  rows: readonly PrioritizationItem[];
}) {
  const box = useRef<HTMLDivElement>(null);
  useTableName(box, "Each backlog item's score in every method");
  const tableRows: Row[] = decidedOrder(items).map((item) => ({
    item,
    results: evaluateItem(item, rows),
  }));
  // Each method's normalised place sorts its column: Cost of Delay's lanes
  // and the quadrants order by more than one number.
  const rankings = new Map(
    FRAMEWORKS.map((f) => [f.framework, rankByMethod(items, rows, f.framework as MethodId)])
  );
  // The places each column's scores read with, over the items that method
  // ranks, so different scores in one column never read the same.
  const places = methodPlaces(tableRows.map((r) => r.results));

  // Each numeric column's scores: a tube is as full as its score is of the best one there.
  const tops = new Map(
    FRAMEWORKS.map((f) => [
      f.framework,
      tableRows.map((r) => r.results[f.framework as MethodId].score),
    ])
  );

  const cell = (f: PrioritizationFramework, r: Row) => {
    const id = f.framework as MethodId;
    const s = r.results[id];
    const name = itemName(r.item.name);
    if (s.sortKey === null) {
      return (
        <Link
          href={scoreWithHref(f, r.item.id)}
          className="text-xs text-accent underline-offset-2 hover:underline"
        >
          Score with {f.label}
          <span className="sr-only">: {name}</span>
        </Link>
      );
    }
    const words = methodText(id, s, places.get(id));
    if (NUMERIC.has(id)) {
      const share = shareOfTop(s.score, tops.get(id) ?? []);
      return (
        <div className="inline-flex min-w-14 flex-col items-stretch gap-1.5">
          <span className="font-data">{words}</span>
          {share !== undefined && <Meter small value={share} max={1} />}
        </div>
      );
    }
    const art = pictureOf(s.bucket);
    return art ? (
      // Beside the words on a phone's card, over them in the table: no column gets wider.
      <div className="flex items-center justify-end gap-2 @[40rem]:flex-col @[40rem]:items-start @[40rem]:gap-0.5">
        <InkArt drawing={art} still rich className="-my-1 h-8 w-8 shrink-0 @[40rem]:my-0" />
        {/* A card's long words keep near their picture: two short lines. */}
        <span className={cn(id === "value-effort" && "max-w-32 @[40rem]:max-w-none")}>{words}</span>
      </div>
    ) : (
      <span>{words}</span>
    );
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: "item",
      header: "Item",
      primary: true,
      cell: (r) => (
        <span className="block min-w-40 [overflow-wrap:anywhere] print:min-w-36">
          {itemName(r.item.name, NAME_MAX)}
        </span>
      ),
      sortValue: (r) => r.item.name.trim().toLowerCase(),
    },
    ...FRAMEWORKS.map(
      (f): DataTableColumn<Row> => ({
        key: f.framework,
        header: f.label,
        sortLabel: f.label,
        cell: (r) => cell(f, r),
        sortValue: (r) => {
          const ranking = rankings.get(f.framework);
          if (ranking) return ranking.normalized.get(r.item.id) ?? null;
          return r.results[f.framework as MethodId].sortKey;
        },
      })
    ),
  ];

  return (
    <SectionCard title="All methods" icon={LayoutGrid}>
      <p className="mb-2 text-sm font-medium text-text">{methodsVerdict(items, rows)}</p>
      <p className="mb-3 text-xs text-sub">
        MoSCoW, WSJF, RICE and Value/Effort use each item&apos;s inputs above. ICE, Kano and Cost of
        Delay show the latest score linked from {method("ice").label}, {method("kano").label} and{" "}
        {method("cost-of-delay").label} tools.
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-sub">Add backlog items to compare every method side by side.</p>
      ) : (
        // Closer columns on paper: eight of them are wider than the sheet's panel.
        <div ref={box} className="print:[&_:is(td,th)]:px-1.5">
          <DataTable columns={columns} rows={tableRows} rowKey={(r) => r.item.id} />
        </div>
      )}
    </SectionCard>
  );
}
