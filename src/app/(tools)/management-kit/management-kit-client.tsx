"use client";

/**
 * The Management Kit: five practices as tabs (Delegation, Motivators,
 * Merit Money, Values, Celebration Grid). Each tab's body loads with
 * next/dynamic when it is first opened, so the first load holds the shell
 * and the open tab only.
 *
 * One live round at a time, hosted by the page-level live slot under the
 * tabs: it never unmounts with a tab (it is only hidden on another tab,
 * with a bar back to it), and it holds the round's subject from the moment
 * the room opens, so the board picker, a deep link or Amr never change the
 * open round. Load example, Clear example, New board, deleting the round's
 * board or an area it asks about, or switching to another board ask first
 * while a room is open, then end it with the signed end, so phones hear
 * "The host ended the room".
 *
 * Boards are workspace.delegationBoards, read through
 * `readDelegationBoards` everywhere, `?doc=` included. `?doc=<id>` opens
 * the board, sort or value set with that id on its tab (example ids
 * included); one that isn't here says so. The page foot says once that the
 * kit is independent of Management 3.0.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Award, Gem, Grid2X2, Radio, Scale, Users } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { ExampleNotice, hasExampleItems, isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { MANAGEMENT30_INDEPENDENT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import {
  readDelegationBoards,
  readMotivatorSorts,
  readTeamValueSets,
  readValuesSorts,
} from "@/lib/management-kit/rows";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DelegationBoard } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { buildExample } from "./example";
import { MK_TAB } from "./fields";
import type { MkLiveRoom, MkLiveRoomRef } from "./live-slot";

const NONE: readonly unknown[] = [];
const NO_AREAS: readonly string[] = [];

export const MK_TABS = ["delegation", "motivators", "merit", "values", "grid"] as const;
export type MkTab = (typeof MK_TABS)[number];

const isTab = (v: string | null): v is MkTab => (MK_TABS as readonly unknown[]).includes(v);

const loadingLine = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading {what}…
      </p>
    );
  };

const DelegationTab = dynamic(() => import("./delegation-tab").then((m) => m.DelegationTab), {
  ssr: false,
  loading: loadingLine("the delegation boards"),
});
const ComingTab = dynamic(() => import("./coming-tab").then((m) => m.ComingTab), {
  ssr: false,
});
const LiveSlot = dynamic(() => import("./live-slot").then((m) => m.LiveSlot), { ssr: false });
const FootCredit = dynamic(() => import("./foot-credit").then((m) => m.FootCredit), {
  ssr: false,
});

const ws = () => useWorkspaceStore.getState();

/** What would end a live round, and what to do once it has. */
interface Pending {
  /** "Loading the example", "Deleting this board"… */
  what: string;
  go: () => void;
}

export function ManagementKitClient() {
  const hydrated = useWorkspaceHydrated();
  const storedBoards = useWorkspaceStore((s) => s.delegationBoards) ?? NONE;
  const boards = useMemo(() => readDelegationBoards(storedBoards), [storedBoards]);
  const today = useClientToday();
  const { log } = useHistoryLogger("management-kit");

  const [tab, setTab] = useState<MkTab>("delegation");
  const [boardId, setBoardId] = useState<string | null>(null);
  /** A `?doc=` link waiting for the workspace. */
  const [linked, setLinked] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [live, setLive] = useState<MkLiveRoom | null>(null);
  const endRoomRef: MkLiveRoomRef = useRef<(() => Promise<void>) | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** A new key takes an ended room away (its "Room ended" screen) before the change goes on. */
  const [slotKey, setSlotKey] = useState(0);
  const slotRef = useRef<HTMLDivElement>(null);

  /** The board the Delegation tab shows: the live round's, else the chosen one, else the first. */
  const shownId =
    live?.boardId ?? (boards.some((b) => b.id === boardId) ? boardId : (boards[0]?.id ?? null));
  const shown: DelegationBoard | null = boards.find((b) => b.id === shownId) ?? null;
  const example = hasExampleItems(boards);

  // Read at call time: a change that runs once the room has ended (after
  // the ask) must see it ended, not the room its click saw.
  const liveRef = useRef(live);
  liveRef.current = live;

  /** Run `go`, or ask first while a live round is open (it would end the round). */
  const guard = useCallback((what: string, go: () => void) => {
    if (liveRef.current) setPending({ what, go });
    else go();
  }, []);

  const showBoard = useCallback(
    (id: string) => {
      setGone(false);
      const room = liveRef.current;
      if (room && room.boardId !== id) guard("Showing another board", () => setBoardId(id));
      else setBoardId(id);
    },
    [guard]
  );

  const fromUrl = useCallback((params: URLSearchParams) => {
    const doc = params.get("doc");
    if (doc === null) return;
    dropSearchParam("doc");
    setLinked(doc);
  }, []);

  // A `?doc=` link once the workspace has loaded: the board (or sort, or
  // value set) on its tab, or "That item isn't here any more."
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
    } else if (
      readValuesSorts(state.valuesSorts).some((s) => s.id === id) ||
      readTeamValueSets(state.teamValueSets).some((s) => s.id === id)
    ) {
      setGone(false);
      setTab("values");
    } else {
      setTab("delegation");
      setGone(true);
    }
  }, [hydrated, linked, showBoard]);

  const loadExample = () =>
    guard("Loading the example", () => {
      const ex = buildExample();
      for (const b of ex.delegationBoards) ws().upsertDelegationBoard(b);
      setGone(false);
      setBoardId(ex.delegationBoards[0]?.id ?? null);
      setTab("delegation");
    });

  const clearExample = () =>
    guard("Clearing the example", () => {
      let removed: DelegationBoard[] = [];
      undoable({
        id: `mk-clear-example-${Date.now()}`,
        label: "Cleared the example",
        apply: () => {
          removed = (ws().delegationBoards ?? []).filter((b) => b && isExampleId(b.id));
          for (const b of removed) ws().removeDelegationBoard(b.id);
        },
        revert: () => {
          const kept = ws().delegationBoards ?? [];
          for (const b of removed) {
            if (!kept.some((k) => k?.id === b.id)) ws().upsertDelegationBoard(b);
          }
        },
      });
      focusAfterClearingExample();
    });

  /** The slot's room opened, changed or closed: hold its subject while it's open. */
  const onLiveChange = useCallback((room: MkLiveRoom | null) => setLive(room), []);

  const backToRound = () => {
    setTab("delegation");
    setTimeout(() => {
      const heading = slotRef.current?.querySelector<HTMLElement>("h2");
      if (!heading) return;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus();
    }, 0);
  };

  return (
    <ToolPageWrapper
      toolId="management-kit"
      title="Management Kit"
      description="Agree who decides what, see what drives each person, share out peer points and pick the values the team works by."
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
          {live && tab !== "delegation" && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-accent/10 px-3 py-2">
              <Radio className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <p className="min-w-0 flex-1 basis-48 text-sm text-text">
                A live {PRACTICE_NAMES.delegation} round is open.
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
              <TabsTrigger value="delegation" className={MK_TAB}>
                <Scale className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {live ? "Delegation · live" : "Delegation"}
              </TabsTrigger>
              <TabsTrigger value="motivators" className={MK_TAB}>
                <Users className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                Motivators
              </TabsTrigger>
              <TabsTrigger value="merit" className={MK_TAB}>
                <Award className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {PRACTICE_NAMES.merit}
              </TabsTrigger>
              <TabsTrigger value="values" className={MK_TAB}>
                <Gem className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                Values
              </TabsTrigger>
              <TabsTrigger value="grid" className={MK_TAB}>
                <Grid2X2 className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {PRACTICE_NAMES.grid}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="delegation" className="mt-4">
              <DelegationTab
                boards={boards}
                shown={shown}
                onShow={showBoard}
                liveBoardId={live?.boardId ?? null}
                liveAreaIds={live?.areaIds ?? NO_AREAS}
                guard={guard}
                onLoadExample={loadExample}
                today={today}
                onLog={log}
              />
            </TabsContent>
            <TabsContent value="motivators" className="mt-4">
              <ComingTab />
            </TabsContent>
            <TabsContent value="merit" className="mt-4">
              <ComingTab />
            </TabsContent>
            <TabsContent value="values" className="mt-4">
              <ComingTab />
            </TabsContent>
            <TabsContent value="grid" className="mt-4">
              <ComingTab />
            </TabsContent>
          </Tabs>

          {/* The one live round: mounted while there is a board to ask about or a
              room is open, hidden (never unmounted) on another tab. */}
          {(shown || live) && (
            <div ref={slotRef} hidden={tab !== "delegation"}>
              <LiveSlot
                key={slotKey}
                board={shown}
                onLiveChange={onLiveChange}
                endRoomRef={endRoomRef}
                onLog={log}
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
