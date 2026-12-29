"use client";

/**
 * Decide order: the step that turns the methods' scores into the
 * backlog's one order.
 *
 * 1. What the methods say: each method's place for every item it scored
 *    (rankByMethod: tied items share the average place, shown as "tied
 *    2–3"), and the Borda consensus (bordaConsensus: the share of its
 *    comparisons an item wins, with how many of the methods scored it and
 *    whether they disagree). Only methods with 2 or more scored items take part; the
 *    rest are named with the reason. Items no method scored are listed
 *    apart, with links to score them.
 * 2. The team's order: "Use the consensus" fills it (suggestedOrder: the
 *    Musts first, the Won'ts left out); drag rows or move
 *    them with the keyboard (./order-list); "Save order" writes rank 1..N
 *    to the ordered items (and clears it on the rest) in one undoable.
 *    Until then the order is a draft, and the saved one stays in force.
 *    New items stay "Not ordered yet" until they are placed and saved.
 *
 * The draft and the picked methods live in the page (PrioritizerClient):
 * the tab's panel unmounts while another tab is open, and a look at the
 * WSJF tab mustn't throw away a hand-built order. Focus never drops to the
 * page: after a control that disappears (an item added or taken out, Save
 * order, Discard changes) it goes to the row, the list or the step's first
 * button.
 *
 * Every place and consensus comes from lib/prioritization/rank, the code
 * tool.prioritizer.decide_order and set_order run.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ListOrdered, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ink/meter";
import { AmrBeside } from "@/components/shared/amr-still";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { SectionCard } from "@/components/shared/section-card";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AMR_NEED_MORE } from "@/lib/mascot/pictures/need-more";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";
import { FRAMEWORKS, scoreWithHref } from "@/lib/prioritization/frameworks";
import { method, type MethodId } from "@/lib/prioritization/methods";
import { decidedOrder, isWont, suggestedOrder } from "@/lib/prioritization/rank";
import { cn } from "@/lib/utils";
import { NAME_MAX } from "../hub-form";
import { HUB_EDITED, countText, itemName, listText } from "../method-text";
import {
  consensusPlaces,
  consensusScore,
  moveTo,
  orderPlaces,
  placeText,
  placeWord,
  sameOrder,
  savedOrder,
  type ConsensusPlace,
} from "../order";
import { useTableName } from "../use-table-name";
import { DISAGREE_SPREAD, analyseOrder, orderVerdict } from "../verdict";
import { OrderList } from "./order-list";
import { PlacesKey, PlacesRuler } from "./places-ruler";

/** "Score with" links for an item no method scored: the methods the hub holds. */
const SCORE_WITH = FRAMEWORKS.filter((f) =>
  (HUB_EDITED as readonly string[]).includes(f.framework)
);

export function DecideOrder({
  items,
  rows,
  onSaveOrder,
  draft,
  onDraftChange: setDraft,
  picked,
  onPickedChange: setPicked,
  mustsFirst,
  onMustsFirstChange: setMustsFirst,
}: {
  items: readonly BacklogItem[];
  rows: readonly PrioritizationItem[];
  onSaveOrder: (ids: readonly string[], label: string) => void;
  /** The team's order while it isn't saved; null: the saved order. */
  draft: readonly string[] | null;
  onDraftChange: (draft: readonly string[] | null) => void;
  /** The methods picked for the consensus; null: every one that can take part. */
  picked: MethodId[] | null;
  onPickedChange: (picked: MethodId[] | null) => void;
  /** Put the Musts before everything else in the suggested order. */
  mustsFirst: boolean;
  onMustsFirstChange: (on: boolean) => void;
}) {
  const announce = useAnnounce();
  // Where focus goes once the control that had it has gone.
  const [focusGrip, setFocusGrip] = useState<string | null>(null);
  const gripFocused = useCallback(() => setFocusGrip(null), []);
  const focusAfter = useRef<"consensus" | "not-ordered" | null>(null);
  const consensusButton = useRef<HTMLButtonElement>(null);
  const notOrderedHeading = useRef<HTMLHeadingElement>(null);
  const stepBox = useRef<HTMLDivElement>(null);
  const tableBox = useRef<HTMLDivElement>(null);
  useTableName(tableBox, "Each item's place in every method, and the consensus");
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    // "Use the consensus" is disabled while nothing is scored: then the
    // list of items not ordered yet, or the step itself.
    const button = consensusButton.current;
    const el =
      target === "consensus" && button && !button.disabled
        ? button
        : (notOrderedHeading.current ?? stepBox.current);
    el?.focus();
  });

  const all = useMemo(() => analyseOrder(items, rows), [items, rows]);
  const analysis = useMemo(
    () => (picked ? analyseOrder(items, rows, picked) : all),
    [items, rows, picked, all]
  );
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  // Whole in the lists: two stories that share their first words ("As a
  // customer I want to…") read the same once cut. Short in a sentence.
  const nameOf = (id: string) => itemName(byId.get(id)?.name, NAME_MAX);
  const shortNameOf = (id: string) => itemName(byId.get(id)?.name);
  const places = useMemo(() => consensusPlaces(analysis.consensus), [analysis]);
  const placeOf = new Map(places.map((p) => [p.row.itemId, p]));

  const saved = useMemo(() => savedOrder(items), [items]);
  const savedPlaces = useMemo(() => orderPlaces(items), [items]);
  // The draft keeps only items that still exist.
  const order = (draft ?? saved).filter((id) => byId.has(id));
  const dirty = draft !== null && !sameOrder(order, saved);
  const inOrder = new Set(order);
  const notOrdered = decidedOrder(items).filter((i) => !inOrder.has(i.id));
  // Off once the team takes MoSCoW out of the consensus.
  const moscow = !picked || picked.includes("moscow");
  const suggestion = suggestedOrder(analysis.consensus, items, rows, { mustsFirst, moscow });
  const suggested = suggestion.ids;
  // A Won't can be in the list below all the same: placed on purpose, or marked after the order was saved.
  const wontsIn = suggestion.wonts.filter((id) => order.includes(id));
  const wontsOut = suggestion.wonts.filter((id) => !order.includes(id));
  const musts = moscow ? suggestedOrder(analysis.consensus, items, rows).musts.length : 0;

  const verdict = orderVerdict(analysis, shortNameOf, { picked: picked !== null });

  const toggle = (id: MethodId) => {
    const cur = picked ?? all.used.map((r) => r.method);
    const next = cur.includes(id) ? cur.filter((m) => m !== id) : [...cur, id];
    // Hub order, whatever order they were picked in.
    setPicked(all.used.map((r) => r.method).filter((m) => next.includes(m)));
  };
  const fillFromConsensus = () => {
    if (sameOrder(suggested, saved)) {
      setDraft(null);
      announce("The saved order already matches the consensus: nothing to save.");
      return;
    }
    setDraft(suggested);
    const left = suggestion.wonts.length;
    announce(
      `Filled the order from the consensus: ${countText(suggested.length, "item")}${left > 0 ? `, ${countText(left, "Won't")} left out` : ""}. Save order to keep it.`
    );
  };
  const save = () => {
    onSaveOrder(order, `Saved the order of ${countText(order.length, "item")}`);
    setDraft(null);
    focusAfter.current = "consensus";
  };
  const discard = () => {
    setDraft(null);
    focusAfter.current = "consensus";
    announce("Dropped the changes: the saved order stays.");
  };
  const append = (id: string) => {
    setDraft([...order, id]);
    setFocusGrip(id);
    announce(`Added “${shortNameOf(id)}” to the order at ${order.length + 1}.`);
  };
  const takeOut = (id: string) => {
    const at = order.indexOf(id);
    const next = order.filter((x) => x !== id);
    setDraft(next);
    // The row that takes its place, or the one above it at the end.
    if (next.length > 0) setFocusGrip(next[Math.min(at, next.length - 1)]);
    else focusAfter.current = "not-ordered";
    announce(`Took “${shortNameOf(id)}” out of the order.`);
  };

  const columns: DataTableColumn<ConsensusPlace>[] = [
    {
      key: "place",
      header: "#",
      width: "4rem",
      cell: (p) =>
        p.place === null ? (
          "—"
        ) : (
          <span className="font-data">
            {p.place}
            {p.tied && <span className="ml-1 font-sans text-xs text-sub">tie</span>}
          </span>
        ),
      sortValue: (p) => (p.place === null ? null : -p.place),
      sortLabel: "Consensus place",
    },
    {
      key: "item",
      header: "Item",
      primary: true,
      cell: (p) => (
        <>
          <span className="block min-w-40 [overflow-wrap:anywhere]">{nameOf(p.row.itemId)}</span>
          {/* On the lines Agreement counts with: 1 minus the share of the list it is ahead of. */}
          <PlacesRuler
            className="-mx-2 @[40rem]:max-w-60"
            places={analysis.used.flatMap((r) => {
              const ahead = r.normalized.get(p.row.itemId);
              return ahead === undefined ? [] : [1 - ahead];
            })}
          />
        </>
      ),
      sortValue: (p) => nameOf(p.row.itemId).toLowerCase(),
    },
    ...analysis.used.map(
      (r): DataTableColumn<ConsensusPlace> => ({
        key: r.method,
        header: method(r.method).label,
        align: "center",
        cell: (p) => placeText(r, p.row.itemId) ?? <span className="text-sub">—</span>,
        sortValue: (p) => r.normalized.get(p.row.itemId) ?? null,
      })
    ),
    {
      key: "consensus",
      header: "Consensus",
      align: "center",
      cell: (p) => {
        const s = consensusScore(p.row.borda);
        return s === null ? (
          <span className="text-sub">—</span>
        ) : (
          <div className="inline-flex w-12 flex-col items-stretch gap-1">
            <span className="font-data">{s}</span>
            <Meter small value={s} />
          </div>
        );
      },
      sortValue: (p) => p.row.borda,
    },
    {
      key: "coverage",
      header: "Scored in",
      cell: (p) => {
        const n = analysis.used.length;
        // Fewer than half the methods: its consensus rests on little.
        const thin = p.row.coverage > 0 && p.row.coverage * 2 < n;
        return (
          <span className={cn(thin && "text-warning")}>
            {p.row.coverage} of {n}
            {thin && <span className="ml-1 text-xs">(few methods)</span>}
          </span>
        );
      },
      sortValue: (p) => p.row.coverage,
    },
    {
      key: "agree",
      header: "Agreement",
      // The spread: how far apart its best and worst places are, as a share
      // of the list. Over half, the methods disagree on it.
      cell: (p) => {
        const spread = p.row.spread;
        if (spread === null) return <span className="text-xs text-sub">One method</span>;
        const apart = (
          <span className="ml-1 text-xs text-sub">{Math.round(spread * 100)}% apart</span>
        );
        return spread > DISAGREE_SPREAD ? (
          <span>
            <span className="inline-flex rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-text">
              Methods disagree
            </span>
            {apart}
          </span>
        ) : (
          <span>
            <span className="text-xs text-text">Agree</span>
            {apart}
          </span>
        );
      },
      sortValue: (p) => p.row.spread,
    },
    {
      key: "saved",
      header: "Saved order",
      align: "center",
      cell: (p) => {
        const place = savedPlaces.get(p.row.itemId);
        return place === undefined ? (
          <span className="text-xs text-sub">Not ordered yet</span>
        ) : (
          place
        );
      },
      sortValue: (p) => {
        const place = savedPlaces.get(p.row.itemId);
        return place === undefined ? null : -place;
      },
    },
  ];

  const scoredPlaces = places.filter((p) => p.place !== null);
  const skippedText = all.skipped.map(
    (s) => `${method(s.method).label} (${s.n === 0 ? "no item scored" : "only 1 item scored"})`
  );

  return (
    <div className="space-y-4">
      {/* The page's verdict covers every method; this one says what the picked ones say. */}
      {picked && (
        <p className="text-sm font-medium text-text">
          With {listText(analysis.used.map((r) => method(r.method).label)) || "no method"}:{" "}
          {verdict[0].toLowerCase()}
          {verdict.slice(1)}
        </p>
      )}

      <SectionCard title="1. What the methods say" icon={Scale}>
        {all.used.length === 0 ? (
          <AmrBeside picture={AMR_NEED_MORE}>
            <p className="text-sm text-sub">
              No method has 2 or more items scored yet. Score items in the table above, or with a
              method&apos;s tool, and each method&apos;s order shows here.
            </p>
          </AmrBeside>
        ) : (
          <>
            <div
              className="mb-3 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Methods in the consensus"
            >
              {all.used.map((r) => {
                const on = analysis.used.some((u) => u.method === r.method);
                return (
                  <Button
                    key={r.method}
                    type="button"
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    onClick={() => toggle(r.method)}
                  >
                    {method(r.method).label}
                    <span className="ml-1 font-mono text-xs opacity-80">{r.n}</span>
                  </Button>
                );
              })}
            </div>
            <p className="mb-3 text-xs text-sub">
              Each method&apos;s place for the items it scored (tied items share the places they
              span), and the consensus: how many of its comparisons with the other items it wins,
              100 when it is first in every method. An item scored in fewer methods sits nearer the
              middle, and a method with more items scored counts for more. Agreement is how far
              apart its best and worst places are, as a share of the list: over{" "}
              {Math.round(DISAGREE_SPREAD * 100)}% apart, the methods disagree. One method means
              only one scored it, so there is nothing to compare yet.
              {skippedText.length > 0 && ` Left out: ${listText(skippedText)}.`}
            </p>
            {scoredPlaces.length > 0 && <PlacesKey />}
            {analysis.used.length === 0 ? (
              <p className="text-sm text-sub">Pick at least one method to see a consensus.</p>
            ) : scoredPlaces.length > 0 ? (
              <div ref={tableBox}>
                <DataTable columns={columns} rows={scoredPlaces} rowKey={(p) => p.row.itemId} />
              </div>
            ) : null}
          </>
        )}
        {analysis.used.length > 0 && analysis.unscored.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-medium uppercase tracking-wider text-sub">
              Not scored by any method in the consensus ({analysis.unscored.length})
            </h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {analysis.unscored.map((id) => (
                <li key={id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 text-text">{nameOf(id)}</span>
                  <span className="text-xs text-sub">Score with</span>
                  {SCORE_WITH.map((f) => (
                    <Link
                      key={f.id}
                      href={scoreWithHref(f, id)}
                      className="text-xs text-accent underline-offset-2 hover:underline"
                    >
                      {f.label}
                      <span className="sr-only">: {nameOf(id)}</span>
                    </Link>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="2. Your order"
        icon={ListOrdered}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              ref={consensusButton}
              type="button"
              size="sm"
              variant="outline"
              onClick={fillFromConsensus}
              disabled={suggested.length === 0}
            >
              Use the consensus
            </Button>
            {dirty && (
              <>
                <Button type="button" size="sm" onClick={save}>
                  Save order
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={discard}>
                  Discard changes
                </Button>
              </>
            )}
          </div>
        }
      >
        {/* Focusable only from code: the last place focus can go when its control goes. */}
        <div ref={stepBox} tabIndex={-1} className="rounded focus:outline-none">
          <p className="mb-3 text-xs text-sub">
            The order the team agrees, which Sprint Planning imports in. Drag a row by its grip, or
            focus the grip and press the arrow keys.
            {dirty && " Not saved yet: the saved order stays until you save."}
          </p>
          {(musts > 0 || suggestion.wonts.length > 0) && (
            <div className="mb-3 space-y-1 text-xs text-sub">
              {musts > 0 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2 pointer-fine:min-h-0">
                  <input
                    type="checkbox"
                    checked={mustsFirst}
                    onChange={(e) => setMustsFirst(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                  <span>
                    The consensus puts {musts === 1 ? "the Must" : `the ${musts} Musts`} first: the
                    release fails without {musts === 1 ? "it" : "them"}, whatever the scores say.
                  </span>
                </label>
              )}
              {wontsOut.length > 0 && (
                <p>
                  It leaves out {countText(wontsOut.length, "Won't")}, agreed out for now:{" "}
                  {listText(wontsOut.map((id) => `“${nameOf(id)}”`))}. Add one below to bring it
                  back.
                </p>
              )}
              {wontsIn.length > 0 && (
                <p>
                  Your order has {countText(wontsIn.length, "Won't")}, agreed out for now in MoSCoW:{" "}
                  {listText(wontsIn.map((id) => `“${nameOf(id)}”`))}. Take{" "}
                  {wontsIn.length === 1 ? "it" : "them"} out, unless the team wants{" "}
                  {wontsIn.length === 1 ? "it" : "them"} after all.
                </p>
              )}
            </div>
          )}
          {order.length === 0 ? (
            <p className="text-sm text-sub">
              Nothing is ordered yet. Use the consensus to start, or add items one by one below.
            </p>
          ) : (
            <OrderList
              ids={order}
              label="Your order"
              nameOf={nameOf}
              meta={(id) => {
                const p = placeOf.get(id);
                if (!p || p.place === null) return "No method scored it";
                const r = p.row;
                const methods = analysis.used.filter((u) => u.normalized.has(id));
                const words = methods.map(
                  (u) => `${placeWord(u, id)} in ${method(u.method).label}`
                );
                return `Consensus ${p.place}${p.tied ? " (tie)" : ""}: ${listText(words)}${r.spread !== null && r.spread > DISAGREE_SPREAD ? ". Methods disagree" : ""}`;
              }}
              onMove={(id, to) => setDraft(moveTo(order, id, to))}
              onRemove={takeOut}
              focusId={focusGrip}
              onFocused={gripFocused}
            />
          )}
          {notOrdered.length > 0 && (
            <div className="mt-4">
              <h3
                ref={notOrderedHeading}
                tabIndex={-1}
                className="rounded text-xs font-medium uppercase tracking-wider text-sub focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Not ordered yet ({notOrdered.length})
              </h3>
              <ul className="mt-2 space-y-1.5" aria-label="Not ordered yet">
                {notOrdered.map((i) => (
                  <li
                    key={i.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <span className="min-w-0 break-words text-text">
                      {nameOf(i.id)}
                      {isWont(i, rows) && (
                        <span className="ml-2 text-xs text-sub">Won&apos;t have (this time)</span>
                      )}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => append(i.id)}
                      aria-label={`Add “${nameOf(i.id)}” to the order`}
                    >
                      Add to the order
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
