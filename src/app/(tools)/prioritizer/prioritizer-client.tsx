"use client";

/**
 * The Backlog Prioritizer: the shared backlog every prioritization method
 * scores, and where the team decides its one order.
 *
 * - Add an item: a name and a description; every method starts Not scored.
 * - The items table: MoSCoW, WSJF, RICE and Value/Effort edited in place
 *   through the method registry's inputs (the item owns them, so the
 *   method tools' linked rows show each edit at once).
 * - All methods: every method's result side by side, ICE, Kano and Cost of
 *   Delay from the rows linked in their tools.
 * - Decide order: each method's places, the Borda consensus, then the
 *   team's order (drag or keyboard), saved as BacklogItem.rank, which
 *   Sprint Planning imports in.
 * - MoSCoW (reorderable buckets), WSJF, RICE and the Value vs Effort chart.
 *
 * Every score, quadrant, place and consensus comes from lib/prioritization
 * (the methods registry and rank.ts), the code tool.prioritizer.* runs.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowUpDown, Plus } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { generatePrioritizerPrompts } from "@/lib/ai-prompts/prioritizer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PrioritizationItem, Workspace } from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { PRIORITIZER_ACTIONS } from "@/lib/history/event-actions";
import { AMR_BRICK_TOWER } from "@/lib/mascot/pictures/brick-tower";
import {
  evaluateItem,
  evaluateItemIn,
  method,
  type MethodId,
  type Values,
} from "@/lib/prioritization/methods";
import { decidedOrder } from "@/lib/prioritization/rank";
import { usePrioritizerStore } from "./use-prioritizer-store";
import { isExampleBacklogId } from "./example";
import type { HubMethodId, NewItemValues } from "./hub-form";
import { toMarkdown } from "./markdown";
import { HUB_METHODS, itemName, methodPlaces, methodText } from "./method-text";
import { orderPlaces, sameOrder, savedOrder } from "./order";
import { analyseOrder, orderVerdict } from "./verdict";
import { AddItemForm } from "./components/add-item-form";
import { ItemsTable } from "./components/items-table";
import { ScoresTab } from "./components/scores-tab";
import { WhichMethod } from "./components/which-method";
import { DecideOrder } from "./components/decide-order";
import { MoSCoWTab } from "./components/moscow-tab";
import { WSJFTab } from "./components/wsjf-tab";
import { RICETab } from "./components/rice-tab";
import { MatrixTab } from "./components/matrix-tab";

const NO_ROWS: PrioritizationItem[] = [];

/** The Decide order step's anchor: a link to /prioritizer#decide-order opens it on load. */
export const DECIDE_ORDER_HASH = "#decide-order";
/**
 * `?open=decide-order` opens it too, and also from a link on this page (a
 * next step): a hash-only link changes nothing the page can listen to.
 */
export const OPEN_PARAM = "open";
export const DECIDE_ORDER_OPEN = "decide-order";

const TABS = [
  { value: "all", label: "All methods" },
  { value: "decide", label: "Decide order" },
  { value: "moscow", label: "MoSCoW" },
  { value: "wsjf", label: "WSJF" },
  { value: "rice", label: "RICE" },
  { value: "matrix", label: "Value vs Effort" },
] as const;

export function PrioritizerClient() {
  const store = usePrioritizerStore();
  const { items, loadExample, clearExample } = store;
  const rows = useWorkspaceStore((s) => s.prioritizations) ?? NO_ROWS;
  const { log } = useHistoryLogger("prioritizer");
  const announce = useAnnounce();
  const exportRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<string>("all");
  // The item just added: its first score button takes focus once it's on screen.
  const [focusId, setFocusId] = useState<string | null>(null);
  const focused = useCallback(() => setFocusId(null), []);
  // Decide order's draft and picked methods: held here, because a tab's
  // panel unmounts while another tab is open, and checking the WSJF tab
  // mustn't throw away an order the team is building.
  const [orderDraft, setOrderDraft] = useState<readonly string[] | null>(null);
  const [orderPicks, setOrderPicks] = useState<MethodId[] | null>(null);
  const [mustsFirst, setMustsFirst] = useState(true);
  const decideTrigger = useRef<HTMLButtonElement>(null);
  const openDecideOrder = () => {
    setTab("decide");
    // The button that asked is in the panel that just closed.
    decideTrigger.current?.focus();
  };

  // A next step's "Decide order" link opens that tab: ?open=decide-order
  // (dropped once handled, so the same link works again) or, on load only,
  // the hash.
  const loaded = useRef(false);
  const openFromUrl = useCallback((search: URLSearchParams) => {
    const onLoad = !loaded.current;
    loaded.current = true;
    const asked = search.get(OPEN_PARAM) === DECIDE_ORDER_OPEN;
    if (!asked && !(onLoad && window.location.hash === DECIDE_ORDER_HASH)) return;
    setTab("decide");
    if (asked) dropSearchParam(OPEN_PARAM);
    window.requestAnimationFrame(() =>
      document.getElementById(DECIDE_ORDER_HASH.slice(1))?.scrollIntoView({ block: "start" })
    );
  }, []);

  const nameOf = useCallback(
    (id: string) => itemName(items.find((i) => i.id === id)?.name),
    [items]
  );
  const analysis = useMemo(() => analyseOrder(items, rows), [items, rows]);
  const verdict = orderVerdict(analysis, nameOf);
  const hasExample = items.some((i) => isExampleBacklogId(i.id));
  // Decide order's test for an unsaved draft (its items that still exist), for the tab's mark.
  const orderUnsaved = useMemo(() => {
    if (orderDraft === null) return false;
    const ids = new Set(items.map((i) => i.id));
    return !sameOrder(
      orderDraft.filter((id) => ids.has(id)),
      savedOrder(items)
    );
  }, [orderDraft, items]);

  /* ── Changes ──────────────────────────────────────────────────────── */

  const add = (values: NewItemValues) => {
    const item = store.addItem(values.name, values.description);
    log(PRIORITIZER_ACTIONS.ITEM_ADDED, { itemId: item.id, name: item.name });
    announce(`Added “${itemName(item.name)}”: not scored in any method, and not ordered yet.`);
    setFocusId(item.id);
  };

  const saveScores = (id: string, methodId: HubMethodId, values: Values) => {
    // Only what the save changed: Save on an editor left as it was logs nothing.
    const fields = Object.keys(store.saveScores(id, methodId, values));
    if (fields.length > 0) {
      log(PRIORITIZER_ACTIONS.SCORE_UPDATED, { itemId: id, method: methodId, fields });
    }
    const after = useWorkspaceStore.getState();
    const saved = (after.backlogItems ?? []).find((i) => i.id === id);
    if (saved) {
      // As the cell reads it: a link made before Phase 7 still counts.
      const text = methodText(
        methodId,
        evaluateItemIn(saved, after.prioritizations ?? [], methodId)
      );
      const what = `${method(methodId).label} for “${itemName(saved.name)}”`;
      announce(fields.length > 0 ? `${what}: ${text}.` : `No change: ${what} stays ${text}.`);
    }
  };

  const remove = (id: string) => {
    const item = items.find((x) => x.id === id);
    store.removeItem(id);
    log(PRIORITIZER_ACTIONS.ITEM_REMOVED, { itemId: id, name: item?.name });
  };

  // The Undo toast says what was saved; a second announcement would repeat it.
  const saveOrder = (ids: readonly string[], label: string) => {
    store.saveOrder(ids, label);
    log(PRIORITIZER_ACTIONS.ORDER_SAVED, { ranked: ids.length });
  };

  /* ── Export and prompts ───────────────────────────────────────────── */

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "Backlog Prioritizer",
      // Scored by the method registry, with "Not scored" where a method has
      // no inputs, in the decided order: the prompt quotes the screen.
      prompts: generatePrioritizerPrompts({ items, rows, verdict }, workspace),
    }),
    [items, rows, verdict, workspace]
  );
  const markdown = useMemo(
    () => toMarkdown({ items, rows, analysis, verdict }),
    [items, rows, analysis, verdict]
  );
  // The CSV reads as the screen: the decided order, each method's result
  // in words ("Not scored" where it hasn't scored the item).
  const csvData = useMemo(() => {
    const ordered = decidedOrder(items).map((i) => ({ i, all: evaluateItem(i, rows) }));
    const order = orderPlaces(items);
    // Each method's scores read with the places the All methods tab gives them.
    const places = methodPlaces(ordered.map((o) => o.all));
    return {
      headers: ["Order", "Name", "Description", ...HUB_METHODS.map((id) => method(id).label)],
      rows: ordered.map(({ i, all }) => [
        order.get(i.id) ?? "",
        i.name,
        i.description ?? "",
        ...HUB_METHODS.map((id) => methodText(id, all[id], places.get(id))),
      ]),
    };
  }, [items, rows]);

  return (
    <ToolPageWrapper
      toolId="prioritizer"
      title="Backlog Prioritizer"
      description="Your shared backlog: score it with MoSCoW, WSJF, RICE and Value vs Effort here (ICE, Kano and Cost of Delay in their tools), compare every method side by side, and decide the order Sprint Planning imports in."
      category="Sprint Planning & Estimation"
      nextStep={{ preview: hasExample }}
    >
      <OnSearchParams onChange={openFromUrl} />
      <div ref={exportRef} className="space-y-6">
        {hasExample && <ExampleNotice onClear={clearExample} />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {items.length > 0 ? (
            <p className="min-w-0 flex-1 basis-64 text-sm font-medium text-text">{verdict}</p>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename="backlog-prioritizer"
              markdown={markdown}
              csvData={csvData}
              jsonData={items}
              targetRef={exportRef}
            />
          </div>
        </div>

        <SectionCard title="Add an item" icon={Plus}>
          <AddItemForm items={items} onAdd={add} />
        </SectionCard>

        <SectionCard title={`Backlog items (${items.length})`} icon={ArrowUpDown}>
          <ItemsTable
            items={items}
            rows={rows}
            onRename={(id, name) => store.updateItem(id, { name })}
            onDescribe={(id, description) => store.updateItem(id, { description })}
            onSaveScores={saveScores}
            onRemove={remove}
            focusId={focusId}
            onFocused={focused}
            emptyState={
              <EmptyState
                picture={AMR_BRICK_TOWER}
                icon={ArrowUpDown}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                Your backlog is empty. Add an item above, or load an example to see how the methods
                compare and decide an order.
              </EmptyState>
            }
          />
          {items.length > 0 && (
            <p className="mt-3 text-xs text-sub">
              Value (Fibonacci 1, 2, 3, 5, 8, 13, 20) is WSJF&apos;s business value and the
              matrix&apos;s value axis (8 or more is high). Effort (1–10) is the matrix&apos;s (6 or
              more is high). Every WSJF part runs 1–20. RICE effort is in person-months, 0.5 at
              least.
            </p>
          )}
        </SectionCard>

        {items.length > 0 && (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="h-auto flex-wrap gap-1 border border-border bg-surface-deep p-1">
              {TABS.map((t) => (
                <TabsTrigger
                  key={t.value}
                  ref={t.value === "decide" ? decideTrigger : undefined}
                  value={t.value}
                  className="text-sub data-[state=active]:bg-card data-[state=active]:text-text data-[state=active]:shadow-none data-[state=active]:ring-1 data-[state=active]:ring-accent/60"
                >
                  {t.label}
                  {t.value === "decide" && orderUnsaved && (
                    <>
                      <span
                        className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-warning"
                        aria-hidden="true"
                      />
                      <span className="sr-only">, order not saved</span>
                    </>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="all" className="mt-4 space-y-4">
              <ScoresTab items={items} rows={rows} />
              <WhichMethod />
            </TabsContent>

            <TabsContent value="decide" className="mt-4">
              {/* The anchor is inside: an id on the panel would replace the one its tab's aria-controls names. */}
              <div id={DECIDE_ORDER_HASH.slice(1)}>
                <DecideOrder
                  items={items}
                  rows={rows}
                  onSaveOrder={saveOrder}
                  draft={orderDraft}
                  onDraftChange={setOrderDraft}
                  picked={orderPicks}
                  onPickedChange={setOrderPicks}
                  mustsFirst={mustsFirst}
                  onMustsFirstChange={setMustsFirst}
                />
              </div>
            </TabsContent>

            <TabsContent value="moscow" className="mt-4">
              <MoSCoWTab
                items={items}
                rows={rows}
                onReorder={saveOrder}
                onDecideOrder={openDecideOrder}
              />
            </TabsContent>

            <TabsContent value="wsjf" className="mt-4">
              <WSJFTab items={items} rows={rows} />
            </TabsContent>

            <TabsContent value="rice" className="mt-4">
              <RICETab items={items} rows={rows} />
            </TabsContent>

            <TabsContent value="matrix" className="mt-4">
              <MatrixTab items={items} rows={rows} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </ToolPageWrapper>
  );
}
