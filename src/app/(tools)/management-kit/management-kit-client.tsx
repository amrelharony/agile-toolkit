"use client";

/**
 * The Management Kit: five practices as tabs (Delegation, Motivators,
 * Merit Money, Values, Celebration Grid). Each tab's body loads with
 * next/dynamic when it is first opened, so the first load holds the shell
 * and the open tab only.
 *
 * One live round at a time. The delegation round is hosted by the
 * page-level live slot under the tabs; the motivators' and the values'
 * rounds by their own slot inside their tab, which stays mounted (hidden)
 * once the tab has been opened. No slot ever unmounts with a tab while its
 * room is open, and each holds the round's subject from the moment the
 * room opens, so a picker, a deep link or Amr never change the open round.
 * While one practice's room is open, every other practice's "Run a live
 * round" is off with "End the live … round first.", and a bar leads back
 * to it from any other tab. Load example, Clear example, New board,
 * deleting the round's subject, or switching to another board or value set
 * ask first while a room is open, then end it with the signed end, so
 * phones hear "The host ended the room".
 *
 * Boards, sorts and value sets are workspace rows, read through
 * lib/management-kit's readers everywhere, `?doc=` included. `?doc=<id>`
 * opens the board, sort or value set with that id on its tab (example ids
 * included); one that isn't here says so. Merit Money's round lives in page
 * state here, above the tabs: changing tabs keeps it, a reload clears it,
 * and nothing of it is saved, so Load example never replaces a round of the
 * person's own (the other tabs' examples still load). The page foot says
 * once that the kit is independent of Management 3.0.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ExampleNotice, hasExampleItems, isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { PRACTICE_ART } from "@/lib/ink/drawings/options/management-kit";
import { MANAGEMENT30_INDEPENDENT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import { EMPTY_MERIT, type MeritState } from "@/lib/management-kit/merit-state";
import {
  readDelegationBoards,
  readMotivatorSorts,
  readTeamValueSets,
  readValuesSorts,
} from "@/lib/management-kit/rows";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  DelegationBoard,
  MotivatorSort,
  TeamValueSet,
  ValuesSort,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { MK_TAB } from "./fields";
import type { MkLiveRoom, MkLiveRoomRef, MkPractice } from "./live-slot";
import { cantLoad } from "@/lib/utils/cant-load";

const NONE: readonly unknown[] = [];
const NO_AREAS: readonly string[] = [];

export const MK_TABS = ["delegation", "motivators", "merit", "values", "grid"] as const;
export type MkTab = (typeof MK_TABS)[number];

/** A practice's picture on its tab, over the word. */
const PracticeArt = ({ tab }: { tab: MkTab }) => (
  <InkArt drawing={PRACTICE_ART[tab]} still className="h-8 w-8 shrink-0" />
);

const isTab = (v: string | null): v is MkTab => (MK_TABS as readonly unknown[]).includes(v);

/** A practice's name in "A live … round is open." and "End the live … round first.". */
export const LIVE_PRACTICE_NAME: Record<MkPractice, string> = {
  delegation: PRACTICE_NAMES.delegation,
  motivators: PRACTICE_NAMES.motivators,
  values: "values",
};

/** Why a practice's own live round is off while another's room is open. */
export const otherRoundOpen = (practice: MkPractice) =>
  `End the live ${LIVE_PRACTICE_NAME[practice]} round first.`;

/** The tab each practice's round lives on. */
const PRACTICE_TAB: Record<MkPractice, MkTab> = {
  delegation: "delegation",
  motivators: "motivators",
  values: "values",
};

/** A `?doc=` link a tab opens: the id, and a count so the same id opens again. */
export interface DocRequest {
  id: string;
  n: number;
}

const loadingLine = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading {what}…
      </p>
    );
  };

const DelegationTab = dynamic(
  part(() => import("./delegation-tab").then((m) => m.DelegationTab)),
  {
    ssr: false,
    loading: loadingLine("the delegation boards"),
  }
);
const MotivatorsTab = dynamic(
  part(() => import("./motivators-tab").then((m) => m.MotivatorsTab)),
  {
    ssr: false,
    loading: loadingLine("the motivators"),
  }
);
const ValuesTab = dynamic(
  part(() => import("./values-tab").then((m) => m.ValuesTab)),
  {
    ssr: false,
    loading: loadingLine("the values"),
  }
);
const MeritTab = dynamic(
  part(() => import("./merit-tab").then((m) => m.MeritTab)),
  {
    ssr: false,
    loading: loadingLine(PRACTICE_NAMES.merit),
  }
);
const GridTab = dynamic(
  part(() => import("./grid-tab").then((m) => m.GridTab)),
  {
    ssr: false,
    loading: loadingLine(`the ${PRACTICE_NAMES.grid}`),
  }
);
const LiveSlot = dynamic(
  part(() => import("./live-slot").then((m) => m.LiveSlot)),
  { ssr: false }
);
const FootCredit = dynamic(
  part(() => import("./foot-credit").then((m) => m.FootCredit), { quiet: true }),
  {
    ssr: false,
  }
);

const ws = () => useWorkspaceStore.getState();

/** What would end a live round, and what to do once it has. */
interface Pending {
  /** "Loading the example", "Deleting this board"… */
  what: string;
  go: () => void;
}

/** The example rows of every collection, to clear and put back. */
interface ExampleRows {
  boards: DelegationBoard[];
  motivators: MotivatorSort[];
  values: ValuesSort[];
  sets: TeamValueSet[];
}

export function ManagementKitClient() {
  const hydrated = useWorkspaceHydrated();
  const storedBoards = useWorkspaceStore((s) => s.delegationBoards) ?? NONE;
  const storedMotivators = useWorkspaceStore((s) => s.motivatorSorts) ?? NONE;
  const storedValues = useWorkspaceStore((s) => s.valuesSorts) ?? NONE;
  const storedSets = useWorkspaceStore((s) => s.teamValueSets) ?? NONE;
  const boards = useMemo(() => readDelegationBoards(storedBoards), [storedBoards]);
  const motivatorSorts = useMemo(() => readMotivatorSorts(storedMotivators), [storedMotivators]);
  const valuesSorts = useMemo(() => readValuesSorts(storedValues), [storedValues]);
  const valueSets = useMemo(() => readTeamValueSets(storedSets), [storedSets]);
  const today = useClientToday();
  const { log } = useHistoryLogger("management-kit");

  const [tab, setTabState] = useState<MkTab>("delegation");
  /** Tabs opened once: the motivators' and values' tabs stay mounted after, so their rooms do. */
  const [visited, setVisited] = useState<ReadonlySet<MkTab>>(() => new Set<MkTab>(["delegation"]));
  const [boardId, setBoardId] = useState<string | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  /** A `?doc=` link waiting for the workspace. */
  const [linked, setLinked] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [motivatorsDoc, setMotivatorsDoc] = useState<DocRequest | null>(null);
  const [valuesDoc, setValuesDoc] = useState<DocRequest | null>(null);
  const [live, setLive] = useState<MkLiveRoom | null>(null);
  const endRoomRef: MkLiveRoomRef = useRef<(() => Promise<void>) | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** A new key takes an ended room away (its "Room ended" screen) before the change goes on. */
  const [slotKey, setSlotKey] = useState(0);
  const slotRef = useRef<HTMLDivElement>(null);
  const motivatorsRef = useRef<HTMLDivElement>(null);
  const valuesRef = useRef<HTMLDivElement>(null);
  /** Merit Money's round: page state only, never saved. */
  const [merit, setMerit] = useState<MeritState>(EMPTY_MERIT);

  const setTab = useCallback((next: MkTab) => {
    setTabState(next);
    setVisited((v) => (v.has(next) ? v : new Set([...Array.from(v), next])));
  }, []);

  const liveBoardId = live?.practice === "delegation" ? live.boardId : null;
  const liveAreaIds = live?.practice === "delegation" ? live.areaIds : NO_AREAS;
  /** The board the Delegation tab shows: the live round's, else the chosen one, else the first. */
  const shownId =
    liveBoardId ?? (boards.some((b) => b.id === boardId) ? boardId : (boards[0]?.id ?? null));
  const shown: DelegationBoard | null = boards.find((b) => b.id === shownId) ?? null;
  /** The value set the Values tab shows: the live round's, else the chosen one, else the newest. */
  const liveSetId = live?.practice === "values" ? live.setId : null;
  const shownSetId =
    liveSetId ??
    (valueSets.some((s) => s.id === setId) ? setId : (newestSet(valueSets)?.id ?? null));
  const example =
    hasExampleItems(boards) ||
    hasExampleItems(motivatorSorts) ||
    hasExampleItems(valuesSorts) ||
    hasExampleItems(valueSets) ||
    merit.example;

  // Read at call time: a change that runs once the room has ended (after
  // the ask) must see it ended, not the room its click saw.
  const liveRef = useRef(live);
  liveRef.current = live;

  /** Run `go`, or ask first while a live round is open (it would end the round). */
  const guard = useCallback((what: string, go: () => void) => {
    if (liveRef.current) setPending({ what, go });
    else go();
  }, []);

  /** The same, asking only while that practice's own room is open (New board, New value set…). */
  const guards = useMemo(() => {
    const only =
      (practice: MkPractice) =>
      (what: string, go: () => void): void => {
        if (liveRef.current?.practice === practice) setPending({ what, go });
        else go();
      };
    return {
      delegation: only("delegation"),
      motivators: only("motivators"),
      values: only("values"),
    };
  }, []);

  const showBoard = useCallback(
    (id: string) => {
      setGone(false);
      const room = liveRef.current;
      if (room?.practice === "delegation" && room.boardId !== id) {
        guard("Showing another board", () => setBoardId(id));
      } else setBoardId(id);
    },
    [guard]
  );

  const showSet = useCallback(
    (id: string | null) => {
      setGone(false);
      const room = liveRef.current;
      if (room?.practice === "values" && room.setId !== id) {
        guard("Showing another value set", () => setSetId(id));
      } else setSetId(id);
    },
    [guard]
  );

  const fromUrl = useCallback((params: URLSearchParams) => {
    const doc = params.get("doc");
    if (doc === null) return;
    dropSearchParam("doc");
    setLinked(doc);
  }, []);

  // A `?doc=` link once the workspace has loaded: the board, sort or value
  // set on its tab, or "That item isn't here any more."
  useEffect(() => {
    if (!hydrated || linked === null) return;
    const id = linked;
    setLinked(null);
    const state = ws();
    if (readDelegationBoards(state.delegationBoards).some((b) => b.id === id)) {
      setTab("delegation");
      showBoard(id);
    } else if (readMotivatorSorts(state.motivatorSorts).some((s) => s.id === id)) {
      setGone(false);
      setTab("motivators");
      setMotivatorsDoc((d) => ({ id, n: (d?.n ?? 0) + 1 }));
    } else if (readTeamValueSets(state.teamValueSets).some((s) => s.id === id)) {
      setTab("values");
      showSet(id);
    } else if (readValuesSorts(state.valuesSorts).some((s) => s.id === id)) {
      setGone(false);
      setTab("values");
      setValuesDoc((d) => ({ id, n: (d?.n ?? 0) + 1 }));
    } else {
      setTab("delegation");
      setGone(true);
    }
  }, [hydrated, linked, showBoard, showSet, setTab]);

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard("Loading the example", () => {
      void import("./example").then(({ buildExample }) => {
        const ex = buildExample();
        for (const b of ex.delegationBoards) ws().upsertDelegationBoard(b);
        for (const s of ex.motivatorSorts) ws().upsertMotivatorSort(s);
        for (const s of ex.valuesSorts) ws().upsertValuesSort(s);
        for (const s of ex.teamValueSets) ws().upsertTeamValueSet(s);
        setGone(false);
        setBoardId(ex.delegationBoards[0]?.id ?? null);
        setSetId(ex.teamValueSets[0]?.id ?? null);
        // Merit Money's example is page state, counted with the vote kit's own functions,
        // which load on first use, never with the page. A real round being set up or
        // counted stays: nothing of it is saved, so replacing it would lose it for good.
        void import("@/lib/management-kit/merit").then(
          (m) => setMerit((cur) => (hasRealMerit(cur) ? cur : m.meritExampleState(ex.merit))),
          cantLoad("the Merit Money example")
        );
      }, cantLoad("the example"));
    });

  const clearExample = () =>
    guard("Clearing the example", () => {
      let removed: ExampleRows = { boards: [], motivators: [], values: [], sets: [] };
      let meritBefore: MeritState | null = null;
      undoable({
        id: `mk-clear-example-${Date.now()}`,
        label: "Cleared the example",
        apply: () => {
          const ex = <T extends { id: string }>(
            rows: readonly (T | null | undefined)[] | undefined
          ) => (rows ?? []).filter((r): r is T => Boolean(r && isExampleId(r.id)));
          removed = {
            boards: ex(ws().delegationBoards),
            motivators: ex(ws().motivatorSorts),
            values: ex(ws().valuesSorts),
            sets: ex(ws().teamValueSets),
          };
          for (const b of removed.boards) ws().removeDelegationBoard(b.id);
          for (const s of removed.motivators) ws().removeMotivatorSort(s.id);
          for (const s of removed.values) ws().removeValuesSort(s.id);
          for (const s of removed.sets) ws().removeTeamValueSet(s.id);
          setMerit((m) => {
            if (!m.example) return m;
            meritBefore = m;
            return EMPTY_MERIT;
          });
        },
        revert: () => {
          const has = (
            rows: readonly ({ id: string } | null | undefined)[] | undefined,
            id: string
          ) => (rows ?? []).some((r) => r?.id === id);
          for (const b of removed.boards) {
            if (!has(ws().delegationBoards, b.id)) ws().upsertDelegationBoard(b);
          }
          for (const s of removed.motivators) {
            if (!has(ws().motivatorSorts, s.id)) ws().upsertMotivatorSort(s);
          }
          for (const s of removed.values) {
            if (!has(ws().valuesSorts, s.id)) ws().upsertValuesSort(s);
          }
          for (const s of removed.sets) {
            if (!has(ws().teamValueSets, s.id)) ws().upsertTeamValueSet(s);
          }
          const before = meritBefore;
          if (before) setMerit((m) => (hasRealMerit(m) ? m : before));
        },
      });
      focusInOpenTab();
    });

  /** A slot's room opened, changed or closed: hold its subject while it's open. */
  const onLiveChange = useCallback((room: MkLiveRoom | null) => setLive(room), []);

  /** Why a practice's own round is off: another practice's room is open. */
  const blockedFor = (practice: MkPractice): string | null =>
    live && live.practice !== practice ? otherRoundOpen(live.practice) : null;

  const backToRound = () => {
    if (!live) return;
    const practice = live.practice;
    setTab(PRACTICE_TAB[practice]);
    setTimeout(() => {
      const root =
        practice === "delegation"
          ? slotRef.current
          : practice === "motivators"
            ? motivatorsRef.current?.querySelector<HTMLElement>("[data-live-slot]")
            : valuesRef.current?.querySelector<HTMLElement>("[data-live-slot]");
      const heading = root?.querySelector<HTMLElement>("h2");
      if (!heading) return;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus();
    }, 0);
  };

  const liveLabel = (practice: MkPractice, label: string) =>
    live?.practice === practice ? `${label} · live` : label;

  return (
    <ToolPageWrapper
      toolId="management-kit"
      title="Management Kit"
      description="Agree who decides what, see what drives each person, share out peer points and pick the values the team works by."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={fromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading the kit…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {gone && (
            <p role="status" className="text-sm text-sub">
              That item isn&apos;t here any more.
            </p>
          )}
          {live && tab !== PRACTICE_TAB[live.practice] && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-accent/10 px-3 py-2">
              <Radio className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <p className="min-w-0 flex-1 basis-48 text-sm text-text">
                A live {LIVE_PRACTICE_NAME[live.practice]} round is open.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={backToRound}>
                Back to the live round
              </Button>
            </div>
          )}

          <Tabs value={tab} onValueChange={(v) => isTab(v) && setTab(v)}>
            {/* Three columns on a phone (3 + 2, a long label wraps), five from sm; the
                selected tab is outlined in the accent and bold, which a high-contrast
                theme still shows. */}
            <TabsList className="grid h-auto w-full grid-cols-3 gap-1 border border-border bg-surface-deep sm:grid-cols-5">
              <TabsTrigger
                value="delegation"
                className={cn(MK_TAB, "flex-col justify-start self-stretch")}
              >
                <PracticeArt tab="delegation" />
                {liveLabel("delegation", "Delegation")}
              </TabsTrigger>
              <TabsTrigger
                value="motivators"
                className={cn(MK_TAB, "flex-col justify-start self-stretch")}
              >
                <PracticeArt tab="motivators" />
                {liveLabel("motivators", "Motivators")}
              </TabsTrigger>
              <TabsTrigger
                value="merit"
                className={cn(MK_TAB, "flex-col justify-start self-stretch")}
              >
                <PracticeArt tab="merit" />
                {PRACTICE_NAMES.merit}
              </TabsTrigger>
              <TabsTrigger
                value="values"
                className={cn(MK_TAB, "flex-col justify-start self-stretch")}
              >
                <PracticeArt tab="values" />
                {liveLabel("values", "Values")}
              </TabsTrigger>
              <TabsTrigger
                value="grid"
                className={cn(MK_TAB, "flex-col justify-start self-stretch")}
              >
                <PracticeArt tab="grid" />
                {PRACTICE_NAMES.grid}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="delegation" className="mt-4">
              <DelegationTab
                boards={boards}
                shown={shown}
                onShow={showBoard}
                liveBoardId={liveBoardId}
                liveAreaIds={liveAreaIds}
                guard={guards.delegation}
                onLoadExample={loadExample}
                today={today}
                onLog={log}
              />
            </TabsContent>
            {/* Mounted from the first visit on and only hidden after, so a room its
                slot hosts never unmounts with the tab. */}
            <TabsContent
              value="motivators"
              className="mt-4"
              forceMount={visited.has("motivators") ? true : undefined}
              hidden={tab !== "motivators"}
            >
              <div ref={motivatorsRef}>
                <MotivatorsTab
                  slotKey={slotKey}
                  sorts={motivatorSorts}
                  open={motivatorsDoc}
                  live={live?.practice === "motivators" ? live : null}
                  blockedReason={blockedFor("motivators")}
                  guard={guards.motivators}
                  onLoadExample={loadExample}
                  onLiveChange={onLiveChange}
                  endRoomRef={endRoomRef}
                  onLog={log}
                />
              </div>
            </TabsContent>
            <TabsContent
              value="merit"
              className="mt-4"
              forceMount={visited.has("merit") ? true : undefined}
              hidden={tab !== "merit"}
            >
              <MeritTab state={merit} onChange={setMerit} onLoadExample={loadExample} onLog={log} />
            </TabsContent>
            <TabsContent
              value="values"
              className="mt-4"
              forceMount={visited.has("values") ? true : undefined}
              hidden={tab !== "values"}
            >
              <div ref={valuesRef}>
                <ValuesTab
                  slotKey={slotKey}
                  sorts={valuesSorts}
                  sets={valueSets}
                  shownSetId={shownSetId}
                  onShowSet={showSet}
                  open={valuesDoc}
                  live={live?.practice === "values" ? live : null}
                  blockedReason={blockedFor("values")}
                  guard={guards.values}
                  onLoadExample={loadExample}
                  onLiveChange={onLiveChange}
                  endRoomRef={endRoomRef}
                  onLog={log}
                />
              </div>
            </TabsContent>
            <TabsContent value="grid" className="mt-4">
              <GridTab />
            </TabsContent>
          </Tabs>

          {/* The delegation round: mounted while there is a board to ask about or its
              room is open, hidden (never unmounted) on another tab. */}
          {(shown || live?.practice === "delegation") && (
            <div ref={slotRef} hidden={tab !== "delegation"}>
              <LiveSlot
                key={slotKey}
                board={shown}
                onLiveChange={onLiveChange}
                endRoomRef={endRoomRef}
                onLog={log}
                blockedReason={blockedFor("delegation")}
              />
            </div>
          )}

          <FootCredit tab={tab} />
          <p className="text-xs text-sub">{MANAGEMENT30_INDEPENDENT}</p>

          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title="End the live round?"
            description={
              pending
                ? `${pending.what} ends the live round on everyone's phones.${
                    live?.unsaved ? " The revealed round isn't saved yet." : ""
                  }`
                : undefined
            }
            confirmLabel="End the round"
            cancelLabel="Keep the round"
            tone="danger"
            onConfirm={() => {
              if (!pending) return;
              const { go } = pending;
              const end = endRoomRef.current;
              // Then the ended room goes, and the change goes on.
              const after = () => {
                liveRef.current = null;
                setLive(null);
                setSlotKey((k) => k + 1);
                go();
              };
              if (!end) {
                after();
                return;
              }
              // End the room first, so every phone hears "The host ended the
              // room"; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                after();
              };
              void end().then(once, once);
              window.setTimeout(once, 3000);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}

/**
 * After Clear example: the open tab's "Load an example" once it shows
 * again, else the page's heading. Only the open tab is searched: the tabs
 * kept mounted (hidden) have their own empty states.
 */
function focusInOpenTab() {
  setTimeout(() => {
    const panel = document.querySelector<HTMLElement>('[role="tabpanel"][data-state="active"]');
    const load = Array.from(panel?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      (b) => b.textContent?.trim() === "Load an example"
    );
    if (load) {
      load.focus();
      return;
    }
    const heading = document.querySelector<HTMLElement>("h1");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, 0);
}

/** A Merit Money round of the person's own, set up or being counted (not the example's). */
const hasRealMerit = (m: MeritState) => !m.example && (m.round !== null || m.recipients.length > 0);

/** The newest value set: the latest day, then the latest made. */
function newestSet(sets: readonly TeamValueSet[]): TeamValueSet | undefined {
  return [...sets].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  )[0];
}
