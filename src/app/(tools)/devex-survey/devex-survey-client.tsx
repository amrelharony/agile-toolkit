"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { ChartCard } from "@/components/shared/chart-card";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScalePicker, type ScaleStep } from "@/components/shared/scale-picker";
import { useClientToday } from "@/hooks/use-client-today";
import { useDraftDay } from "@/hooks/use-today";
import { Plus, Trash2, Activity, MessageSquare, Brain } from "lucide-react";
import { focusBeside } from "@/lib/utils/focus-soon";
import { focusFirstInvalid, unreadableMessage, type FormErrors } from "@/lib/utils/form";
import { generateDevexPrompts } from "@/lib/ai-prompts/devex-survey";
import {
  devexChangeText,
  HIGHER_IS_BETTER,
  readDevexSurvey,
  type DevexDimension,
} from "@/lib/devex/rounds";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { DEVEX_ACTIONS } from "@/lib/history/event-actions";
import { FEEDBACK_ART, FLOW_ART, LOAD_ART } from "@/lib/ink/drawings/options/devex-survey";
import type { InkDrawing } from "@/lib/ink/types";
import { formatDate, todayLocalISO } from "@/lib/utils/formatters";
import { useShallow } from "zustand/react/shallow";
import { cn } from "@/lib/utils";
import { removeWithUndo } from "@/lib/utils/undoable";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace, DevexResponse } from "@/lib/stores/workspace-types";
import { AverageTrack } from "./average-track";

// Recharts loads with the chart, not the page. ChartCard reserves the
// chart's height while the chunk loads.
const DevexScoreDistributionChart = dynamic(
  part(() => import("./charts").then((m) => m.DevexScoreDistributionChart)),
  { ssr: false }
);

interface DevexState {
  responses: DevexResponse[];
}

const DEFAULT_STATE: DevexState = { responses: [] };

const DX_ID = "devexSurvey:current"; // MUST match DX_ID in devex-survey.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// response writes round-trip into the UI. Drop-in [state, setState].
function useDevexSurvey(): [DevexState, (u: DevexState | ((p: DevexState) => DevexState)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.devexSurveys ?? []).find((d) => d.id === DX_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertDevexSurvey);
  const state: DevexState = doc ? { responses: doc.responses } : DEFAULT_STATE;
  const setState = (u: DevexState | ((p: DevexState) => DevexState)) => {
    const cur = (useWorkspaceStore.getState().devexSurveys ?? []).find((d) => d.id === DX_ID);
    const curState: DevexState = cur ? { responses: cur.responses } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: DX_ID, responses: next.responses });
  };
  return [state, setState];
}

type Question = "flowState" | "feedbackLoops" | "cognitiveLoad";

interface DraftState {
  respondent: string;
  date: string;
  /** null until the respondent answers; never a default 3 (audit T055). */
  flowState: number | null;
  feedbackLoops: number | null;
  cognitiveLoad: number | null;
  comments: string;
}

function makeDraft(): DraftState {
  return {
    respondent: "",
    date: todayLocalISO(),
    flowState: null,
    feedbackLoops: null,
    cognitiveLoad: null,
    comments: "",
  };
}

const SCORE_ART: Record<Question, InkDrawing[]> = {
  flowState: FLOW_ART,
  feedbackLoops: FEEDBACK_ART,
  cognitiveLoad: LOAD_ART,
};
const pictured = (art: InkDrawing[]): ScaleStep[] => art.map((a, i) => ({ value: i + 1, art: a }));
const SCORE_STEPS: Record<Question, ScaleStep[]> = {
  flowState: pictured(FLOW_ART),
  feedbackLoops: pictured(FEEDBACK_ART),
  cognitiveLoad: pictured(LOAD_ART),
};

const QUESTIONS: { id: Question; label: string; hint: string }[] = [
  {
    id: "flowState",
    label: "Flow state",
    hint: "1 = constantly interrupted, 5 = uninterrupted deep work",
  },
  { id: "feedbackLoops", label: "Feedback loops", hint: "1 = slow / stale, 5 = fast and trusted" },
  { id: "cognitiveLoad", label: "Cognitive load", hint: "1 = low (good), 5 = overwhelming (bad)" },
];

const isScore = (v: number | null): v is number =>
  v !== null && Number.isInteger(v) && v >= 1 && v <= 5;

/** A message for each question not answered yet. */
function unansweredErrors(d: DraftState): FormErrors<Question> {
  const errors: FormErrors<Question> = {};
  for (const q of QUESTIONS) if (!isScore(d[q.id])) errors[q.id] = `Answer ${q.label}.`;
  return errors;
}

/** Why the day in the box can't be the answers' day; null when it can, or was cleared (that is today). */
function dayProblem(el: HTMLInputElement | null, day: string): string | null {
  if (el?.validity?.badInput) return unreadableMessage(el);
  // A later day would stay the latest round, and its averages the cards', until that day came.
  if (day > todayLocalISO()) return "Pick today or an earlier day.";
  // A half-typed year ("0026-12-25") is a real day too.
  return day && day < "2000-01-01" ? "Check the year." : null;
}

export function DevexSurveyClient() {
  const [state, setState] = useDevexSurvey();
  const [draft, setDraft] = useState<DraftState>(makeDraft);
  // "" in the first HTML, built on another day: the date box's latest day
  // would stay stuck on it, and a phone's calendar would refuse today.
  const today = useClientToday();
  useDraftDay({ draft, update: (patch) => setDraft((d) => ({ ...d, ...patch })) }, "date", today);
  const { log } = useHistoryLogger("devex-survey");
  // Messages show after the first Submit that couldn't save, then stay live.
  const [attempt, setAttempt] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [dayError, setDayError] = useState<string | null>(null);
  const errors = attempt > 0 ? unansweredErrors(draft) : {};
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(formRef.current);
  }, [attempt]);

  const addResponse = () => {
    // Every question must be answered: an untouched form used to submit
    // 3/3/3, indistinguishable from three deliberate midpoint answers.
    const { flowState, feedbackLoops, cognitiveLoad } = draft;
    const wrongDay = dayProblem(dayRef.current, draft.date);
    setDayError(wrongDay);
    if (wrongDay || !isScore(flowState) || !isScore(feedbackLoops) || !isScore(cognitiveLoad)) {
      setAttempt((n) => n + 1);
      return;
    }
    // Fall back to today if the date field was wiped (the type="date" input
    // accepts an empty string when the user clears it).  Without this the
    // entry sorts to the very top of the list and the date column shows
    // blank, which is misleading.
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : todayLocalISO();
    const response: DevexResponse = {
      id: crypto.randomUUID(),
      respondent: draft.respondent.trim().slice(0, 120),
      date: safeDate,
      flowState,
      feedbackLoops,
      cognitiveLoad,
      comments: draft.comments.trim().slice(0, 4000) || undefined,
    };
    setState((s) => ({ responses: [...s.responses, response] }));
    log(DEVEX_ACTIONS.RESPONSE_LOGGED, {
      responseId: response.id,
      respondent: response.respondent || "anonymous",
      date: response.date,
      flowState: response.flowState,
      feedbackLoops: response.feedbackLoops,
      cognitiveLoad: response.cognitiveLoad,
      comments: response.comments,
    });
    // The next response starts unanswered again.
    setDraft(makeDraft());
    setAttempt(0);
  };

  const removeResponse = (id: string) => {
    const response = state.responses.find((r) => r.id === id);
    removeWithUndo<DevexResponse>({
      label: `Deleted the response from ${response?.respondent || response?.date || "the list"}`,
      update: (fn) => setState((s) => ({ responses: fn(s.responses) })),
      match: (x) => x.id === id,
    });
    log(DEVEX_ACTIONS.RESPONSE_REMOVED, {
      responseId: id,
      respondent: response?.respondent || "anonymous",
      date: response?.date,
    });
  };

  const sorted = useMemo(
    () => [...state.responses].sort((a, b) => a.date.localeCompare(b.date)),
    [state.responses]
  );

  // The latest round, not every answer ever given: see lib/devex/rounds.
  const reading = useMemo(() => readDevexSurvey(state.responses), [state.responses]);
  const latest = reading?.latest;
  const avgFlow = latest?.averages.flowState ?? 0;
  const avgFeedback = latest?.averages.feedbackLoops ?? 0;
  const avgCognitive = latest?.averages.cognitiveLoad ?? 0;
  const roundResponses = useMemo(
    () => (latest ? sorted.filter((r) => r.date >= latest.from && r.date <= latest.to) : []),
    [sorted, latest]
  );

  // Distribution: per-dimension count at each score 1-5.
  // Out-of-range values are dropped (not clamped into the 1 / 5 buckets) so
  // a stray `flowState: 7` doesn't show up as an extra response with a 5.
  const distribution = useMemo(() => {
    const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5;
    const count = (pred: (r: DevexResponse) => boolean): number =>
      roundResponses.filter(pred).length;
    return [1, 2, 3, 4, 5].map((score) => ({
      score: `${score}`,
      flow: count((r) => inRange(r.flowState) && r.flowState === score),
      feedback: count((r) => inRange(r.feedbackLoops) && r.feedbackLoops === score),
      cognitive: count((r) => inRange(r.cognitiveLoad) && r.cognitiveLoad === score),
    }));
  }, [roundResponses]);

  const hint = (d: DevexDimension, sense: string) =>
    reading?.previous ? devexChangeText(reading, d) : sense;
  /** The picture of the score nearest the average. */
  const pictureOf = (d: DevexDimension) =>
    latest ? SCORE_ART[d][Math.round(latest.averages[d]) - 1] : undefined;
  const average = (d: DevexDimension) => (
    <>
      {latest ? latest.averages[d].toFixed(2) : "—"}
      <AverageTrack
        now={latest?.averages[d] ?? null}
        before={reading?.previous?.averages[d] ?? null}
        higherIsBetter={HIGHER_IS_BETTER[d]}
      />
    </>
  );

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
      toolName: "DevEx Survey",
      prompts: generateDevexPrompts(
        {
          responses: sorted,
          avgFlow,
          avgFeedback,
          avgCognitive,
          reading,
        },
        workspace
      ),
    }),
    [sorted, avgFlow, avgFeedback, avgCognitive, reading, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="devex-survey"
      title="DevEx Survey"
      description="Lightweight developer-experience pulse covering flow state, feedback loops, and cognitive load."
      category="Engineering Excellence"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="devex-survey"
          csvData={{
            headers: ["Date", "Respondent", "Flow", "Feedback Loops", "Cognitive Load", "Comments"],
            rows: sorted.map((r) => [
              r.date,
              r.respondent || "anonymous",
              r.flowState,
              r.feedbackLoops,
              r.cognitiveLoad,
              r.comments ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      {latest && (
        <p className="mb-3 text-sm text-sub" data-field="devex-round">
          {latest.from === latest.to
            ? `Latest round: ${formatDate(latest.to)}`
            : `Latest round: ${formatDate(latest.from)} to ${formatDate(latest.to)}`}
          , {latest.answers} {latest.answers === 1 ? "answer" : "answers"}.
          {reading.rounds.length > 1 && ` ${reading.rounds.length} rounds so far.`}
        </p>
      )}
      <KpiGrid cols={3} gap="lg">
        <StatCard
          variant="compact"
          icon={Activity}
          art={pictureOf("flowState")}
          label="Flow state (avg)"
          value={average("flowState")}
          hint={hint("flowState", "Higher is better")}
          tone={avgFlow >= 4 ? "success" : avgFlow > 0 && avgFlow <= 2 ? "danger" : "default"}
        />
        <StatCard
          variant="compact"
          icon={MessageSquare}
          art={pictureOf("feedbackLoops")}
          label="Feedback loops (avg)"
          value={average("feedbackLoops")}
          hint={hint("feedbackLoops", "Higher is better")}
          tone={
            avgFeedback >= 4
              ? "success"
              : avgFeedback > 0 && avgFeedback <= 2
                ? "danger"
                : "default"
          }
        />
        <StatCard
          variant="compact"
          icon={Brain}
          art={pictureOf("cognitiveLoad")}
          label="Cognitive load (avg)"
          value={average("cognitiveLoad")}
          hint={hint("cognitiveLoad", "Lower is better")}
          tone={
            avgCognitive > 0 && avgCognitive <= 2
              ? "success"
              : avgCognitive >= 4
                ? "danger"
                : "default"
          }
        />
      </KpiGrid>

      {/* The form has the whole row until there is a chart to stand beside it. */}
      <div className={cn("grid grid-cols-1 gap-6", latest && "xl:grid-cols-2")}>
        <SectionCard title="Log a response" icon={Plus} titleSize="lg" gateUntilHydrated>
          <div ref={formRef} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="devex-respondent" className="text-xs text-sub">
                  Respondent (optional)
                </Label>
                <Input
                  id="devex-respondent"
                  value={draft.respondent}
                  onChange={(e) => setDraft((d) => ({ ...d, respondent: e.target.value }))}
                  placeholder="anon"
                  className="bg-surface border-border"
                />
              </div>
              <div>
                <Label htmlFor="devex-date" className="text-xs text-sub">
                  Date
                </Label>
                <Input
                  ref={dayRef}
                  id="devex-date"
                  type="date"
                  max={today || undefined}
                  value={draft.date}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, date: e.target.value }));
                    setDayError(null);
                  }}
                  aria-invalid={dayError ? true : undefined}
                  aria-describedby={dayError ? "devex-date-error" : undefined}
                  className="bg-surface border-border"
                />
                {dayError && (
                  <p id="devex-date-error" role="alert" className="mt-1 text-xs text-danger">
                    {dayError}
                  </p>
                )}
              </div>
            </div>
            {/* Not answered until picked; Clear takes an answer back. */}
            <div className="@container">
              <div className="grid gap-4 @4xl:grid-cols-3">
                {QUESTIONS.map((q) => (
                  <ScalePicker
                    key={q.id}
                    label={q.label}
                    steps={SCORE_STEPS[q.id]}
                    optionsClassName="grid max-w-md grid-cols-5 [&>button]:min-w-0 [&>button]:px-1"
                    value={draft[q.id]}
                    onValueChange={(v) => setDraft((d) => ({ ...d, [q.id]: v }))}
                    onClear={() => setDraft((d) => ({ ...d, [q.id]: null }))}
                    hint={q.hint}
                    error={errors[q.id]}
                  />
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="devex-comments" className="text-xs text-sub">
                Comments (optional)
              </Label>
              <Textarea
                id="devex-comments"
                value={draft.comments}
                onChange={(e) => setDraft((d) => ({ ...d, comments: e.target.value }))}
                placeholder="What's blocking you? What's working well?"
                rows={3}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
            <Button
              ref={addRef}
              onClick={addResponse}
              className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Submit response
            </Button>
          </div>
        </SectionCard>

        {/* It waits for the first answer: until then it would be a pair of empty axes. */}
        {latest && (
          <ChartCard title="Score distribution, latest round" height={320}>
            <DevexScoreDistributionChart data={distribution} />
          </ChartCard>
        )}
      </div>

      {sorted.length > 0 && (
        <SectionCard title="Responses" titleSize="lg" className="mt-6">
          <div className="table-wrap-responsive -mx-4 px-4">
            <table className="w-full text-xs min-w-full md:min-w-[640px]">
              <thead>
                <tr className="text-left text-sub border-b border-border">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Respondent</th>
                  <th className="py-2 pr-3">Flow</th>
                  <th className="py-2 pr-3">Feedback</th>
                  <th className="py-2 pr-3 whitespace-nowrap">Cog. load</th>
                  <th className="py-2 pr-3">Comments</th>
                  <th className="py-2 pr-3 w-10">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...sorted].reverse().map((r) => (
                  <tr key={r.id} className="border-b border-border">
                    <td className="py-2 pr-3 font-data text-text whitespace-nowrap">{r.date}</td>
                    <td className="py-2 pr-3 text-sub">
                      <span className="block w-max max-w-[10rem] [overflow-wrap:anywhere]">
                        {r.respondent || "anon"}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-data">{r.flowState}</td>
                    <td className="py-2 pr-3 font-data">{r.feedbackLoops}</td>
                    <td className="py-2 pr-3 font-data">{r.cognitiveLoad}</td>
                    <td className="py-2 pr-3 text-sub max-w-[26rem]">
                      <span className="block min-w-[10rem] whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {r.comments ?? "—"}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          focusBeside(e.currentTarget.closest("tr"), () => addRef.current);
                          removeResponse(r.id);
                        }}
                        aria-label={`Remove response from ${r.respondent || "anon"}, ${r.date}`}
                        className="h-7 w-7 p-0 text-sub hover:text-danger"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </ToolPageWrapper>
  );
}
