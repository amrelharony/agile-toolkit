"use client";

/**
 * Quiz: practise Scrum with ready-made questions or your own, write and
 * check your own quizzes (by hand, copied from a built-in set, or drafted
 * by Amr or without AI), and see your results with the topics to practise
 * again. Three tabs: "Practise", "My quizzes" and "Results".
 *
 * Quizzes are the quiz engine's `QuizBank` rows with `toolId: "quiz"` and
 * results are `QuizRun` rows, both in the workspace, so Amr's verbs and the
 * next steps read the same records through the same readers. Drafts arrive
 * unchecked, and nothing unchecked ever plays.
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

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { OnSearchParams, dropSearchParams, replaceUrl } from "@/components/shared/on-search-params";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { ExampleNotice, isExampleId } from "@/components/tool-frame/example-data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { generateQuizPrompts } from "@/lib/ai-prompts/quiz";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { readQuizBanks } from "@/lib/quiz/bank";
import { isExampleRun, readQuizRuns } from "@/lib/quiz-tool/runs";
import { QUIZ_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank, QuizRun } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { buildQuizExample } from "./example";
import { PractiseTab, type PracticeAsk } from "./practise-tab";
import { QuizzesTab } from "./quizzes-tab";
import { ResultsTab } from "./results-tab";

const TOOL_ID = "quiz";
const NONE: readonly unknown[] = [];
const ws = () => useWorkspaceStore.getState();

export const QUIZ_TABS = ["practise", "quizzes", "results"] as const;
export type QuizTab = (typeof QUIZ_TABS)[number];
export const QUIZ_TAB_LABEL: Readonly<Record<QuizTab, string>> = {
  practise: "Practise",
  quizzes: "My quizzes",
  results: "Results",
};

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
  return text ? <p className="text-xs text-sub">{text}</p> : null;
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

  const askPractice = useCallback((source: string | null, topic: string | null) => {
    setAsk((prev) => ({
      source: source ?? prev?.source ?? null,
      topic: topic ?? (source ? null : (prev?.topic ?? null)),
      n: (prev?.n ?? 0) + 1,
    }));
    setTab("practise");
  }, []);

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

  const loadExample = () => {
    const { banks, runs: exampleRuns } = buildQuizExample(new Date());
    for (const b of banks) ws().upsertQuizBank(b);
    for (const r of exampleRuns) ws().upsertQuizRun(r);
    setQuizId(banks[0]?.id ?? null);
    announce("Loaded the example.");
  };

  const clearExample = () => {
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

  return (
    <ToolPageWrapper
      toolId="quiz"
      title="Quiz"
      description="Practise Scrum with ready-made questions or your own, and see what to practise again."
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
              />
            </TabsContent>
            <TabsContent value="results" className="mt-4">
              <ResultsTab
                runs={runs}
                open={openRun && openRun.n > runOpened ? openRun : null}
                onOpened={setRunOpened}
                today={today}
                onPractise={(source, topic) => askPractice(source, topic)}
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
        </div>
      )}
    </ToolPageWrapper>
  );
}
