"use client";

/**
 * Quiz: practise Scrum with ready-made questions or your own, write and
 * check your own quizzes (by hand, copied from a built-in set, or drafted
 * by Amr or without AI), run one live on the team's phones or play it on
 * one screen, and see your results with the topics to practise again.
 * Four tabs: "Practise", "My quizzes", "Live quiz" and "Results".
 *
 * Quizzes are the quiz engine's `QuizBank` rows with `toolId: "quiz"` and
 * results are `QuizRun` rows, both in the workspace, so Amr's verbs and the
 * next steps read the same records through the same readers. Drafts arrive
 * unchecked, and nothing unchecked ever plays.
 *
 * The live quiz room lives in the Live quiz tab, which stays mounted once a
 * room has opened (or a game on one screen has started), so changing tabs
 * never ends it. One room at a time. While a room plays a quiz, deleting
 * that quiz, or clearing the example it plays, asks first and then ends the
 * room with the signed end, so phones hear "The host ended the room".
 *
 * Links: `?quiz=<id>` opens a quiz, `?run=<id>` a result, and
 * `?practice=<set or quiz id>` the practice picker; a topic (typed text)
 * travels after the "#" (`#topic=…`) and is read on load and on
 * `hashchange`, then cleared (beside `?practice=`, the query listener
 * reads it). Each link applies once: a tab that remounts later (Radix
 * unmounts a hidden tab) doesn't apply it again. Example rows carry
 * example ids: "Clear example" removes them with Undo, and changes to
 * them aren't logged.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { OnSearchParams, dropSearchParams, replaceUrl } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { ExampleNotice, isExampleId } from "@/components/tool-frame/example-data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { generateQuizPrompts } from "@/lib/ai-prompts/quiz";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { readQuizBanks } from "@/lib/quiz/bank";
import { isBuiltInSetId } from "@/lib/quiz/banks";
import { liveQuiz } from "@/lib/quiz/live";
import { isExampleRun, readQuizRuns } from "@/lib/quiz-tool/runs";
import { QUIZ_LIVE_NAMES_LINE, QUIZ_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank, QuizRun } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import type { LiveQuizInfo } from "./live-tab";
import { PractiseTab, type PracticeAsk } from "./practise-tab";
import { QuizzesTab } from "./quizzes-tab";
import { ResultsTab } from "./results-tab";
import { cantLoad } from "@/lib/utils/cant-load";

// The Live quiz tab (its picker, team scores and the room's entry point)
// loads the first time the tab opens.
const LiveTab = dynamic(
  part(() => import("./live-tab").then((m) => m.LiveTab)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the live quiz…
      </p>
    ),
  }
);

const TOOL_ID = "quiz";
const NONE: readonly unknown[] = [];
const ws = () => useWorkspaceStore.getState();

export const QUIZ_TABS = ["practise", "quizzes", "live", "results"] as const;
export type QuizTab = (typeof QUIZ_TABS)[number];
export const QUIZ_TAB_LABEL: Readonly<Record<QuizTab, string>> = {
  practise: "Practise",
  quizzes: "My quizzes",
  live: "Live quiz",
  results: "Results",
};

/** How long a page waits for a room to end before it goes on anyway. */
const END_ROOM_WAIT_MS = 3000;

/** What waits for "End it and …": deleting the quiz a room plays, or clearing the example it plays. */
interface PendingEnd {
  deletes: boolean;
  go: () => void;
}

const shortTitle = (s: string, max = 40) =>
  s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;

/** The topic a `#topic=…` hash carries, or null. */
export function topicFromHash(hash: string): string | null {
  const m = /^#topic=(.*)$/.exec(hash);
  if (!m) return null;
  try {
    const topic = decodeURIComponent(m[1]).replace(/\s+/g, " ").trim();
    return topic ? topic.slice(0, 60) : null;
  } catch {
    return null;
  }
}

/** Drops the hash from the address bar, so the same link works again. */
function dropHash() {
  try {
    const url = new URL(window.location.href);
    url.hash = "";
    replaceUrl(url);
  } catch {
    /* no history API: the hash stays, which is harmless */
  }
}

/** The owner-aware saving line, or nothing until auth has settled. */
function SavedLine() {
  const { settled, isOwner, visitor } = useOwnerState();
  if (!settled) return null;
  const text = isOwner ? QUIZ_SAVED_LINE.owner : visitor ? QUIZ_SAVED_LINE.visitor : null;
  return text ? (
    <>
      <p className="text-xs text-sub">{text}</p>
      <p className="text-xs text-sub">{QUIZ_LIVE_NAMES_LINE}</p>
    </>
  ) : null;
}

export function QuizClient() {
  const hydrated = useWorkspaceHydrated();
  const storedBanks = useWorkspaceStore((s) => s.quizBanks) ?? NONE;
  const storedRuns = useWorkspaceStore((s) => s.quizRuns) ?? NONE;
  const quizzes = useMemo(
    () =>
      readQuizBanks(storedBanks, "quiz").sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)
      ),
    [storedBanks]
  );
  const runs = useMemo(() => readQuizRuns(storedRuns), [storedRuns]);
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const today = useClientToday();

  const [tab, setTab] = useState<QuizTab>("practise");
  const [quizId, setQuizId] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState<{ id: string; n: number } | null>(null);
  const [ask, setAsk] = useState<PracticeAsk | null>(null);
  // The newest link a tab has applied (`n` only grows), so a remount doesn't apply it again.
  const [askApplied, setAskApplied] = useState(0);
  const [runOpened, setRunOpened] = useState(0);
  const [keepPractice, setKeepPractice] = useState(false);
  const [keepLive, setKeepLive] = useState(false);
  /** The live quiz room's subject while it's open (until the host closes it). */
  const [live, setLive] = useState<LiveQuizInfo | null>(null);
  const liveRef = useRef<LiveQuizInfo | null>(null);
  liveRef.current = live;
  const endRoomRef: EndLiveRoomRef = useRef(null);
  const [pending, setPending] = useState<PendingEnd | null>(null);

  const example = quizzes.some((b) => isExampleId(b.id)) || runs.some((r) => isExampleId(r.id));

  /** Log a change unless it's to the example. */
  const logFor = useCallback(
    (rowId: string) => (action: string, payload: Record<string, unknown>) => {
      if (!isExampleId(rowId)) log(action, payload);
    },
    [log]
  );
  const logPractice = useCallback(
    (action: string, payload: Record<string, unknown>) => log(action, payload),
    [log]
  );

  const askPractice = useCallback(
    (source: string | null, topic: string | null, prompts?: readonly string[]) => {
      setAsk((prev) => ({
        source: source ?? prev?.source ?? null,
        topic: topic ?? (source ? null : (prev?.topic ?? null)),
        ...(prompts?.length ? { prompts } : {}),
        n: (prev?.n ?? 0) + 1,
      }));
      setTab("practise");
    },
    []
  );
  const practiseMissed = useCallback(
    (source: string, prompts: string[]) => askPractice(source, null, prompts),
    [askPractice]
  );
  const keepLiveTab = useCallback(() => setKeepLive(true), []);

  const onParams = useCallback(
    (params: URLSearchParams) => {
      const quiz = params.get("quiz");
      const run = params.get("run");
      const practice = params.get("practice");
      if (!quiz && !run && !practice) return;
      dropSearchParams(["quiz", "run", "practice"]);
      if (quiz) {
        setQuizId(quiz);
        setTab("quizzes");
      } else if (run) {
        setOpenRun((prev) => ({ id: run, n: (prev?.n ?? 0) + 1 }));
        setTab("results");
      } else if (practice) {
        const topic = topicFromHash(window.location.hash);
        if (topic) dropHash();
        askPractice(practice, topic);
      }
    },
    [askPractice]
  );

  // A topic after the "#", on load and when the hash changes. With a
  // `?practice=` in the address, onParams owns the hash: on a full load the
  // query listener renders a commit after this effect (its Suspense
  // boundary skips prerendering), and reading the hash here first would
  // leave it nothing, so the set would open on "All topics".
  useEffect(() => {
    const read = () => {
      if (new URLSearchParams(window.location.search).has("practice")) return;
      const topic = topicFromHash(window.location.hash);
      if (!topic) return;
      dropHash();
      setAsk((prev) => ({ source: prev?.source ?? null, topic, n: (prev?.n ?? 0) + 1 }));
      setTab("practise");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void import("./example").then(({ buildQuizExample }) => {
      const { banks, runs: exampleRuns } = buildQuizExample(new Date());
      for (const b of banks) ws().upsertQuizBank(b);
      for (const r of exampleRuns) ws().upsertQuizRun(r);
      setQuizId(banks[0]?.id ?? null);
      announce("Loaded the example.");
    }, cantLoad("the example"));

  /**
   * Run `go`, first asking (and ending the room) while an open live quiz
   * plays this quiz. A room that has already ended (its results still on
   * the Live quiz tab) has nobody to tell, so it goes at once.
   */
  const unlessLive = (quizId: string, deletes: boolean, go: () => void) => {
    if (liveRef.current?.sourceId === quizId && liveQuiz()?.kind === TOOL_ID) {
      setPending({ deletes, go });
    } else go();
  };

  /** "End it and …": end the room with the signed end, then go on (after 3 s whatever happens). */
  const endThenGo = (go: () => void) => {
    const end = endRoomRef.current;
    if (!end) {
      go();
      return;
    }
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      go();
    };
    void end().then(once, once);
    window.setTimeout(once, END_ROOM_WAIT_MS);
  };

  const clearExample = () => {
    const playing = liveRef.current?.sourceId;
    if (playing && isExampleId(playing)) unlessLive(playing, false, clearExampleNow);
    else clearExampleNow();
  };

  const clearExampleNow = () => {
    let banks: QuizBank[] = [];
    let gone: QuizRun[] = [];
    undoable({
      label: "Cleared the example",
      id: "quiz-example-cleared",
      apply: () => {
        banks = (ws().quizBanks ?? []).filter((b) => isExampleId(b.id));
        gone = (ws().quizRuns ?? []).filter((r) => isExampleId(r.id));
        for (const b of banks) ws().removeQuizBank(b.id);
        for (const r of gone) ws().removeQuizRun(r.id);
      },
      revert: () => {
        const keptBanks = ws().quizBanks ?? [];
        const keptRuns = ws().quizRuns ?? [];
        for (const b of banks) if (!keptBanks.some((x) => x.id === b.id)) ws().upsertQuizBank(b);
        for (const r of gone) if (!keptRuns.some((x) => x.id === r.id)) ws().upsertQuizRun(r);
      },
    });
    focusAfterClearingExample();
  };

  const promptConfig = useMemo(() => ({ toolName: "Quiz", prompts: generateQuizPrompts() }), []);

  // "End the live quiz?" words, kept as they last were while it was open: `pending`
  // clears as the dialog starts to close, and it fades out with the same words.
  const endWordsRef = useRef({ description: "", confirmLabel: "" });
  if (pending) {
    endWordsRef.current = {
      description: [
        `The live quiz on “${shortTitle(live?.title ?? "") || "this quiz"}” is still open.`,
        `${pending.deletes ? "Deleting the quiz" : "Clearing the example"} ends it for everyone in it.`,
        live?.unsaved
          ? "Its results aren't saved yet: they stay on the Live quiz tab until you save or close them."
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: pending.deletes ? "End it and delete" : "End it and clear",
    };
  }
  const endWords = endWordsRef.current;

  return (
    <ToolPageWrapper
      toolId="quiz"
      title="Quiz"
      description="Practise Scrum with ready-made questions or your own, run a live quiz on the team's phones or play on one screen, and see what to practise again."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={onParams} />
      {!hydrated ? (
        <WorkspaceLoading>Loading your quizzes…</WorkspaceLoading>
      ) : (
        <div className="min-w-0 space-y-4">
          {example && <ExampleNotice onClear={clearExample} />}
          <Tabs value={tab} onValueChange={(v) => setTab(v as QuizTab)}>
            <TabsList aria-label="Quiz">
              {QUIZ_TABS.map((t) => (
                <TabsTrigger key={t} value={t}>
                  {QUIZ_TAB_LABEL[t]}
                </TabsTrigger>
              ))}
            </TabsList>
            <div className="mt-2">
              <SavedLine />
            </div>
            {/* Kept mounted once a practice started: switching tabs would lose the game. */}
            <TabsContent
              value="practise"
              forceMount={keepPractice || undefined}
              hidden={keepPractice ? tab !== "practise" : undefined}
              className="mt-4"
            >
              <PractiseTab
                quizzes={quizzes}
                ask={ask && ask.n > askApplied ? ask : null}
                onAskApplied={setAskApplied}
                log={logPractice}
                onStarted={() => setKeepPractice(true)}
              />
            </TabsContent>
            <TabsContent value="quizzes" className="mt-4">
              <QuizzesTab
                quizzes={quizzes}
                selectedId={quizId}
                onSelect={setQuizId}
                onLoadExample={loadExample}
                logFor={logFor}
                confirmRemove={(id, go) => unlessLive(id, true, go)}
              />
            </TabsContent>
            {/* Kept mounted once a room opened or a game on one screen started: switching tabs would end it. */}
            <TabsContent
              value="live"
              forceMount={keepLive || undefined}
              hidden={keepLive ? tab !== "live" : undefined}
              className="mt-4"
            >
              <LiveTab
                quizzes={quizzes}
                runs={runs}
                endRoomRef={endRoomRef}
                onLiveChange={setLive}
                onKeep={keepLiveTab}
                log={logPractice}
                onPractiseMissed={practiseMissed}
              />
            </TabsContent>
            <TabsContent value="results" className="mt-4">
              <ResultsTab
                runs={runs}
                open={openRun && openRun.n > runOpened ? openRun : null}
                onOpened={setRunOpened}
                today={today}
                onPractise={(source, topic) => askPractice(source, topic)}
                onPractiseMissed={practiseMissed}
                canPractise={(source) =>
                  isBuiltInSetId(source) || quizzes.some((b) => b.id === source)
                }
                log={(runId) => {
                  const run = runs.find((r) => r.id === runId);
                  return run && isExampleRun(run) ? () => {} : log;
                }}
              />
            </TabsContent>
          </Tabs>
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <AiPromptGenerator config={promptConfig} />
          </div>
          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title="End the live quiz?"
            description={endWords.description}
            confirmLabel={endWords.confirmLabel}
            cancelLabel="Keep the room"
            onConfirm={() => {
              const go = pending?.go;
              if (go) endThenGo(go);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}
