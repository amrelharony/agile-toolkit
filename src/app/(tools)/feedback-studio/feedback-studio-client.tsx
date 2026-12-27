"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { usePresentation } from "@/components/presentation/presentation-mode";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParams } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ExampleNotice, isExampleId } from "@/components/tool-frame/example-data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_TOO_BIG,
  normalizeFeedbackStudioState,
  prependWithin,
  type FeedbackStudioState,
} from "@/lib/feedback-studio/state";
import {
  feedbackStudioReady,
  feedbackStudioState,
  hydrateFeedbackStudio,
  updateFeedbackStudio,
  useFeedbackStudio,
} from "@/lib/feedback-studio/store";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import type { AskBusy, AskGuard } from "./ask-tab";
import { EXAMPLE_ASK_UPWARD, exampleLeftOutLine } from "./example-ids";
import { feedbackNotesMarkdown } from "./markdown";
import { WriteTab } from "./write-tab";
import { cantLoad } from "@/lib/utils/cant-load";

export const TOOL_ID = "feedback-studio";

/** The Ask tab, with the assessment engine, loaded the first time it shows. */
const AskTab = dynamic(
  part(() => import("./ask-tab").then((m) => m.AskTab)),
  {
    loading: () => <WorkspaceLoading>Loading the rounds…</WorkspaceLoading>,
  }
);

type Tab = "write" | "ask";

/** The Undo toast's id for clearing the example. */
export const CLEAR_EXAMPLE_TOAST_ID = "feedback-example-cleared";

/** What asks first while a round is live, and the words of its question. */
type Ender = AskGuard | "example";
const ENDER_TEXT: Record<Ender, string> = {
  switch: "Showing another round",
  delete: "Deleting the round",
  example: "Loading the example",
};
const ENDER_CONFIRM: Record<Ender, string> = {
  switch: "End it and switch",
  delete: "End it and delete",
  example: "End it and load",
};

const TAB_CLASS =
  "min-w-0 flex-1 px-3 sm:flex-none data-[state=active]:bg-card data-[state=active]:text-text data-[state=active]:ring-1 data-[state=active]:ring-accent/60 text-sub";

/**
 * Feedback Studio: write feedback people can use (Situation, behaviour,
 * impact; COIN; a Feedback Wrap), with checks under the boxes and Ask Amr
 * to reword it, and ask for feedback in an upward or 360 round that saves
 * only totals, from five answers. Notes and who a round is about stay in
 * the tool's own store; rounds are the assessment engine's rows.
 */
export function FeedbackStudioClient({ crypto }: { crypto?: VoteCrypto | null } = {}) {
  const workspaceReady = useWorkspaceHydrated();
  const [storeReady, setStoreReady] = useState(feedbackStudioReady);
  useEffect(() => {
    let live = true;
    void hydrateFeedbackStudio().finally(() => {
      if (live) setStoreReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const rawNotes = useFeedbackStudio((s) => s.notes);
  const rawAsks = useFeedbackStudio((s) => s.asks);
  const state: FeedbackStudioState = useMemo(
    () => normalizeFeedbackStudioState({ notes: rawNotes, asks: rawAsks }),
    [rawNotes, rawAsks]
  );
  const rounds = useWorkspaceStore((s) => s.assessmentRounds);
  const roster = useTeamRoster();
  const today = useClientToday();
  const presenting = usePresentation((s) => s.presenting);
  const { log: logEvent } = useHistoryLogger(TOOL_ID);
  const log = useCallback(
    (action: string, payload: Record<string, unknown>, rowId: string) => {
      // Example rows are never counted.
      if (!isExampleId(rowId)) logEvent(action, payload);
    },
    [logEvent]
  );

  const [tab, setTab] = useState<Tab>("write");
  const [askVisited, setAskVisited] = useState(false);
  const [shownAskId, setShownAskId] = useState<string | null>(null);
  const [requestedNoteId, setRequestedNoteId] = useState<string | null>(null);
  const [pendingQuery, setPendingQuery] = useState<URLSearchParams | null>(null);
  const showTab = (t: Tab) => {
    setTab(t);
    if (t === "ask") setAskVisited(true);
  };

  /* ── A live round: what asks first, and ends it ─────────────────────── */

  const busyRef = useRef<AskBusy | null>(null);
  const endRoomRef: EndLiveRoomRef = useRef(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const [pending, setPending] = useState<{ ends: Ender; go: () => void; unsaved: boolean } | null>(
    null
  );
  const guard = useCallback((ends: Ender, go: () => void) => {
    const b = busyRef.current;
    if (!b) go();
    else setPending({ ends, go, unsaved: b.unsaved });
  }, []);

  /* ── Links: ?tab=ask, ?ask=<id>, ?note=<id> ─────────────────────────── */

  const onQuery = useCallback((params: URLSearchParams) => {
    if (params.has("tab") || params.has("ask") || params.has("note")) setPendingQuery(params);
  }, []);
  const ready = workspaceReady && storeReady;
  useEffect(() => {
    if (!ready || !pendingQuery) return;
    setPendingQuery(null);
    const ask = pendingQuery.get("ask");
    const note = pendingQuery.get("note");
    if (pendingQuery.get("tab") === "ask" || ask) showTab("ask");
    if (ask && feedbackStudioState().asks.some((a) => a.id === ask)) {
      guard("switch", () => {
        releaseRef.current?.();
        setShownAskId(ask);
      });
    }
    if (note) {
      showTab("write");
      setRequestedNoteId(note);
    }
    dropSearchParams(["tab", "ask", "note"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per query
  }, [ready, pendingQuery]);

  /* ── The example ────────────────────────────────────────────────────── */

  // Said when the example's notes or rounds were left out (the lists' caps).
  const [exampleNote, setExampleNote] = useState<string | null>(null);

  const loadExample = () =>
    guard("example", () => {
      releaseRef.current?.();
      // The example loads on click, so no visit downloads it otherwise.
      void import("./example").then(({ buildExample }) => {
        const ex = buildExample(new Date());
        // Each list takes the example only while it fits: someone's own
        // notes and rounds are never pushed out by the newest-first cut.
        const left = { notes: false, asks: false };
        const w = updateFeedbackStudio((s) => {
          const notes = prependWithin(
            s.notes.filter((n) => !isExampleId(n.id)),
            ex.notes,
            FEEDBACK_LIMITS.notes
          );
          const asks = prependWithin(
            s.asks.filter((a) => !isExampleId(a.id)),
            ex.asks,
            FEEDBACK_LIMITS.asks
          );
          left.notes = notes === null;
          left.asks = asks === null;
          if (!notes && !asks) return null;
          return { notes: notes ?? s.notes, asks: asks ?? s.asks };
        });
        setExampleNote(
          !w.ok && w.reason === "too_large" ? FEEDBACK_TOO_BIG : exampleLeftOutLine(left, "added")
        );
        if (!w.ok || left.asks) return;
        // The rounds are shared with the other assessment tools: only this
        // tool's example rounds go.
        const ws = useWorkspaceStore.getState();
        for (const r of ws.assessmentRounds ?? []) {
          if (r.toolId === TOOL_ID && isExampleId(r.id)) ws.removeAssessmentRound(r.id);
        }
        for (const r of ex.rounds) ws.upsertAssessmentRound(r);
        setShownAskId(EXAMPLE_ASK_UPWARD);
      }, cantLoad("the example"));
    });

  const clearExample = () => {
    let before: FeedbackStudioState | null = null;
    let gone: AssessmentRound[] = [];
    setExampleNote(null);
    undoable({
      label: "Cleared the example",
      id: CLEAR_EXAMPLE_TOAST_ID,
      apply: () => {
        before = feedbackStudioState();
        updateFeedbackStudio((s) => ({
          notes: s.notes.filter((n) => !isExampleId(n.id)),
          asks: s.asks.filter((a) => !isExampleId(a.id)),
        }));
        const w = useWorkspaceStore.getState();
        gone = (w.assessmentRounds ?? []).filter((r) => r.toolId === TOOL_ID && isExampleId(r.id));
        for (const r of gone) w.removeAssessmentRound(r.id);
        setShownAskId((id) => (id && isExampleId(id) ? null : id));
      },
      revert: () => {
        const prev = before;
        // What was added since the clear stays: a list the example no
        // longer fits in doesn't get it back, and that is said.
        const left = { notes: false, asks: false };
        if (prev) {
          updateFeedbackStudio((s) => {
            const notes = prependWithin(
              s.notes,
              prev.notes.filter((n) => isExampleId(n.id)),
              FEEDBACK_LIMITS.notes
            );
            const asks = prependWithin(
              s.asks,
              prev.asks.filter((a) => isExampleId(a.id)),
              FEEDBACK_LIMITS.asks
            );
            left.notes = notes === null;
            left.asks = asks === null;
            if (!notes && !asks) return null;
            return { notes: notes ?? s.notes, asks: asks ?? s.asks };
          });
        }
        setExampleNote(exampleLeftOutLine(left, "brought back"));
        // The example's rounds come back only with its asks.
        if (left.asks) return;
        const w = useWorkspaceStore.getState();
        const have = new Set((w.assessmentRounds ?? []).map((r) => r.id));
        for (const r of gone) if (!have.has(r.id)) w.upsertAssessmentRound(r);
      },
    });
  };

  /* ── Rendering ─────────────────────────────────────────────────────── */

  const hasExample =
    state.notes.some((n) => isExampleId(n.id)) ||
    state.asks.some((a) => isExampleId(a.id)) ||
    (rounds ?? []).some((r) => r.toolId === TOOL_ID && isExampleId(r.id));
  const wrapper = (children: ReactNode) => (
    <ToolPageWrapper
      toolId="feedback-studio"
      title="Feedback Studio"
      description="Write feedback people can use, then ask for it in an upward or 360 round that saves only totals."
      category="Performance & Career"
      nextStep={{ preview: ready && hasExample }}
    >
      {children}
    </ToolPageWrapper>
  );

  const notesMarkdown = useMemo(() => feedbackNotesMarkdown(state.notes), [state.notes]);

  if (!ready) return wrapper(<WorkspaceLoading>Loading your feedback…</WorkspaceLoading>);

  return wrapper(
    <div className="space-y-4">
      <OnSearchParams onChange={onQuery} />
      {hasExample && <ExampleNotice onClear={clearExample} />}
      <p role="status" className={exampleNote ? "text-sm text-text" : "sr-only"}>
        {exampleNote ?? ""}
      </p>

      <Tabs value={tab} onValueChange={(v) => showTab(v as Tab)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList className="h-auto gap-1 border border-border bg-surface-deep p-1">
            <TabsTrigger value="write" className={TAB_CLASS}>
              Write
            </TabsTrigger>
            <TabsTrigger value="ask" className={TAB_CLASS}>
              Ask
            </TabsTrigger>
          </TabsList>
          {tab === "write" && !presenting && state.notes.length > 0 && (
            <ExportButton
              filename="feedback-studio-notes"
              markdown={notesMarkdown}
              clipboardText={notesMarkdown}
              context="the notes"
            />
          )}
        </div>

        {/* Kept mounted: the note being written survives a look at the Ask tab. */}
        <TabsContent value="write" forceMount hidden={tab !== "write"}>
          <WriteTab
            notes={state.notes}
            roster={roster}
            today={today}
            log={log}
            presenting={presenting}
            requestedNoteId={requestedNoteId}
            onRequestDone={() => setRequestedNoteId(null)}
            onLoadExample={loadExample}
          />
        </TabsContent>
        {/* Kept mounted once shown: hiding the tab must never end a live round. */}
        <TabsContent
          value="ask"
          forceMount={askVisited || undefined}
          hidden={askVisited ? tab !== "ask" : undefined}
        >
          {askVisited && (
            <AskTab
              asks={state.asks}
              rounds={rounds ?? []}
              roster={roster}
              today={today}
              log={log}
              shownAskId={shownAskId}
              onShow={setShownAskId}
              guard={(kind, _askId, go) => guard(kind, go)}
              onBusyChange={(b) => {
                busyRef.current = b;
              }}
              endRoomRef={endRoomRef}
              releaseRef={releaseRef}
              onLoadExample={loadExample}
              crypto={crypto}
            />
          )}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="End the live round first?"
        description={`A feedback round is still running on this page. ${
          ENDER_TEXT[pending?.ends ?? "switch"]
        } ends it for every phone in it${pending?.unsaved ? ", and results not saved yet are lost" : ""}.`}
        confirmLabel={ENDER_CONFIRM[pending?.ends ?? "switch"]}
        cancelLabel="Keep the round"
        onConfirm={() => {
          const go = pending?.go;
          setPending(null);
          if (!go) return;
          const end = busyRef.current?.kind === "room" ? endRoomRef.current : null;
          if (!end) {
            go();
            return;
          }
          // End the room first, so every phone hears "The host ended the
          // room" now; then go on (after 3 s whatever happens).
          let done = false;
          const once = () => {
            if (done) return;
            done = true;
            go();
          };
          void end().then(once, once);
          window.setTimeout(once, 3000);
        }}
      />
    </div>
  );
}
