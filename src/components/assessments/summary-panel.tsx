"use client";

/**
 * A saved round's summary: "Ask Amr for a summary" (or "Suggest without
 * AI", the engine's fallback from the bands), the answer as suggestions
 * the person keeps one, all or none of, and what was kept. The summary
 * paragraph (with its questions to talk about) and each focus line are
 * separate suggestions; keeping one writes the round's `summary` through
 * the tool's `onAccept`, which returns Undo, offered in a toast with its
 * own id. A round keeps one focus line per dimension, three at most.
 *
 * The task's input holds scores only (`assessmentSummaryInputFor`): never
 * the round's name, subject, note, date or any name. ASSESSMENT_AI_SENDS
 * says so beside the button, only while the button will send.
 *
 * A kept focus line can go on to another tool where the tool allows it:
 * Team Assessments and Team Types to a retro topic, a retro action or an
 * impediment, Scrum Master Growth to a retro action, Feedback Studio
 * nowhere (feedback about one person stays in the tool). Example rounds
 * are never sent.
 *
 * Suggestions belong to the round they were asked for: showing another
 * round (or check) drops them, an answer that arrives after the switch is
 * left out, and Keep writes only onto the round they were made for.
 *
 * Render it for saved rounds only, never in a live room's results: the
 * summary never reaches the room or the big screen.
 */

import { useId, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { Button } from "@/components/ui/button";
import type { AiTaskLike } from "@/lib/ai/task-ref";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { RoundScore } from "@/lib/assessments/score";
import {
  ASSESSMENT_NOTHING_TO_READ,
  assessmentSummaryInputFor,
  assessmentSummaryOf,
  summaryInputProblem,
  type AssessmentSummaryCompare,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";
import { ASSESSMENT_ROUND_MAX, type AssessmentInstrument } from "@/lib/assessments/types";
import { ASSESSMENT_AI_SENDS } from "@/lib/site/assessment-disclosure";
import type {
  AssessmentFocus,
  AssessmentRound,
  AssessmentSummary,
  AssessmentToolId,
  HandoffLink,
  HandoffRef,
  HandoffRouteId,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";

export const SUMMARY_ASK_LABEL = "Ask Amr for a summary";
export const SUMMARY_FALLBACK_LABEL = "Suggest without AI";

/** Where a kept focus line may go, by tool (only existing routes). */
export const FOCUS_ROUTES: Readonly<Record<AssessmentToolId, readonly HandoffRouteId[]>> = {
  "team-assessments": ["retro-topic", "retro-action", "impediment"],
  "feedback-studio": [],
  "sm-growth": ["retro-action"],
  "team-topologies": ["retro-topic", "retro-action", "impediment"],
};

/**
 * A kept focus line's sourceRef, the line's own id and its round as the
 * document, or null for a tool that sends nothing on (Feedback Studio).
 * Each tool's ref is written out with its id as a literal, so the hand-off
 * scan (`test/handoffs/outcomes-sources.test.ts`, which reads only a
 * literal or an UPPER_CASE constant after `tool:`) finds every sender and
 * checks it has a "From …" back-link.
 */
export function focusSourceRef(
  toolId: AssessmentToolId,
  roundId: string,
  dimensionId: string
): HandoffRef | null {
  const lineId = `${roundId}:${dimensionId}`;
  switch (toolId) {
    case "team-assessments": {
      const sourceRef: HandoffRef = { tool: "team-assessments", id: lineId, doc: roundId };
      return sourceRef;
    }
    case "sm-growth": {
      const sourceRef: HandoffRef = { tool: "sm-growth", id: lineId, doc: roundId };
      return sourceRef;
    }
    case "team-topologies": {
      const sourceRef: HandoffRef = { tool: "team-topologies", id: lineId, doc: roundId };
      return sourceRef;
    }
    case "feedback-studio":
      return null;
  }
}

/** The Undo toasts' ids, so keeping and removing never merge with another action's toast. */
export const SUMMARY_TOAST_IDS = {
  kept: "assessment-summary-kept",
  removed: "assessment-summary-removed",
  focusRemoved: "assessment-focus-removed",
} as const;

export const FOCUS_NEEDS_SUMMARY = "Keep the summary first, then its focus lines.";
/** Every suggestion matches what the round already keeps. */
export const NOTHING_NEW_TO_KEEP =
  "Nothing new to keep: the suggestions match this round's summary.";
export const FOCUS_FULL = "A round keeps three focus lines at most. Remove one first.";
export const EXAMPLE_NOT_SENT = "Example rounds can't be sent.";

/** One suggestion: the summary paragraph with its questions, or one focus line. */
export type SummarySuggestion =
  | { kind: "summary"; text: string; questions: string[] }
  | { kind: "focus"; dimensionId: string; text: string; toolId?: string };

/**
 * What a keep added, for a tool that does more with it (Scrum Master Growth's
 * steps). A focus line carries the way this keep's suggestions were made, so
 * a line kept on its own, under a summary kept earlier, is still labelled
 * truly.
 */
export type SummaryAdded =
  | { kind: "summary"; text: string; questions: string[] }
  | { kind: "focus"; focus: AssessmentFocus; source?: AssessmentSummary["source"] };

export type SummaryRemoved = { kind: "summary" } | { kind: "focus"; dimensionId: string };

export interface AssessmentSummaryPanelProps {
  toolId: AssessmentToolId;
  /** The tool's summary task, from its lite module (`@/lib/ai/tasks/<tool>.lite`). */
  task: AiTaskLike<AssessmentSummaryInput, AssessmentSummaryOutput>;
  instrument: AssessmentInstrument;
  /** A saved round, read through `roundsFor`. */
  round: AssessmentRound;
  /** Its score (`scoreRound`). */
  score: RoundScore;
  /** The round it is compared with, scored the same way. */
  previous?: RoundScore | null;
  /** What `previous` is: "previous" (default with one), "stakeholders" or "others". */
  compare?: AssessmentSummaryCompare;
  /** Write `next` as the round's summary and return Undo, or false (the tool says why). */
  onAccept: (next: AssessmentSummary, added: SummaryAdded[]) => (() => void) | false;
  /** Write `next` (null: no summary) and return Undo, or false; without it nothing kept can be removed. */
  onRemove?: (next: AssessmentSummary | null, removed: SummaryRemoved) => (() => void) | false;
  /** Record a kept focus line's sends (the send, or its Undo); without it, focus lines aren't sent. */
  onFocusLinksChange?: (
    dimensionId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => void;
  /**
   * The tool already says why an example round can't be sent, beside a send
   * earlier on the page (Team Assessments' round send): the focus lines are
   * still all off, and none repeats the reason.
   */
  exampleReasonShown?: boolean;
  className?: string;
}

interface Pending {
  /** This ask, so an Undo after another ask leaves the new list alone. */
  ask: number;
  /** The round and check these suggestions were asked for: kept onto no other. */
  roundId: string;
  instrumentId: string;
  input: AssessmentSummaryInput;
  /** The whole answer, in its order. */
  items: SummarySuggestion[];
  /** Keys of the items the round already kept, word for word, when they came: never offered. */
  already: ReadonlySet<string>;
  /** Keys of the items kept from this list: offered again when their keep is undone. */
  kept: ReadonlySet<string>;
  source: AssessmentSummary["source"];
  at: string;
}

/** One suggestion's row key: the paragraph, or its focus line's dimension. */
export const suggestionKey = (item: SummarySuggestion): string =>
  item.kind === "summary" ? "summary" : `focus:${item.dimensionId}`;

/** Whether `item` is, word for word, what `summary` already keeps. */
export function alreadyKept(item: SummarySuggestion, summary: AssessmentSummary | undefined) {
  if (!summary) return false;
  if (item.kind === "summary") {
    const questions = summary.questions ?? [];
    return (
      summary.text === item.text &&
      questions.length === item.questions.length &&
      questions.every((q, i) => q === item.questions[i])
    );
  }
  return summary.focus.some(
    (f) =>
      f.dimensionId === item.dimensionId &&
      f.text === item.text &&
      (f.toolId ?? null) === (item.toolId ?? null)
  );
}

/** An answer as suggestions: the paragraph first, then each focus line, cut to the caps. */
export function summarySuggestions(
  input: AssessmentSummaryInput,
  output: AssessmentSummaryOutput,
  source: AssessmentSummary["source"],
  at: string
): SummarySuggestion[] {
  const clean = assessmentSummaryOf(input, output, { source, at });
  const items: SummarySuggestion[] = [];
  if (clean.text)
    items.push({ kind: "summary", text: clean.text, questions: clean.questions ?? [] });
  for (const f of clean.focus) {
    items.push({
      kind: "focus",
      dimensionId: f.dimensionId,
      text: f.text,
      ...(f.toolId ? { toolId: f.toolId } : {}),
    });
  }
  return items;
}

type KeepResult =
  | { ok: true; next: AssessmentSummary; added: SummaryAdded[]; refused: number[] }
  | {
      ok: false;
      reason: string;
    };

/**
 * `base` with `items` kept: the paragraph replaces the text and questions
 * (focus lines stay); a focus line replaces its dimension's (keeping where
 * it was sent) or joins, up to three. Refused: a focus line with no summary
 * to join, or past the third.
 */
export function keepSuggestions(
  base: AssessmentSummary | undefined,
  items: readonly SummarySuggestion[],
  meta: { source: AssessmentSummary["source"]; at: string }
): KeepResult {
  const para = items.find(
    (i): i is Extract<SummarySuggestion, { kind: "summary" }> => i.kind === "summary"
  );
  if (!base && !para) return { ok: false, reason: FOCUS_NEEDS_SUMMARY };
  const added: SummaryAdded[] = [];
  const next: AssessmentSummary = para
    ? {
        text: para.text,
        focus: [...(base?.focus ?? [])],
        ...(para.questions.length > 0 ? { questions: [...para.questions] } : {}),
        source: meta.source,
        at: meta.at,
      }
    : { ...(base as AssessmentSummary), focus: [...(base as AssessmentSummary).focus] };
  if (para) added.push({ kind: "summary", text: para.text, questions: [...para.questions] });
  const refused: number[] = [];
  items.forEach((item, index) => {
    if (item.kind !== "focus") return;
    const focus: AssessmentFocus = {
      dimensionId: item.dimensionId,
      text: item.text,
      ...(item.toolId ? { toolId: item.toolId } : {}),
    };
    const at = next.focus.findIndex((f) => f.dimensionId === item.dimensionId);
    if (at >= 0) {
      const sentTo = next.focus[at].sentTo;
      next.focus[at] = { ...focus, ...(sentTo ? { sentTo } : {}) };
    } else if (next.focus.length < ASSESSMENT_ROUND_MAX.focus) {
      next.focus.push(focus);
    } else {
      refused.push(index);
      return;
    }
    added.push({ kind: "focus", focus, source: meta.source });
  });
  if (added.length === 0) return { ok: false, reason: FOCUS_FULL };
  return { ok: true, next, added, refused };
}

function keptLabel(added: readonly SummaryAdded[]): string {
  const lines = added.filter((a) => a.kind === "focus").length;
  const para = added.some((a) => a.kind === "summary");
  const focus = `${lines} focus ${lines === 1 ? "line" : "lines"}`;
  if (para && lines > 0) return `Kept the summary and ${focus}`;
  if (para) return "Kept the summary";
  return lines === 1 ? "Kept the focus line" : `Kept ${focus}`;
}

export function AssessmentSummaryPanel({
  toolId,
  task,
  instrument,
  round,
  score,
  previous = null,
  compare,
  onAccept,
  onRemove,
  onFocusLinksChange,
  exampleReasonShown = false,
  className,
}: AssessmentSummaryPanelProps) {
  const ai = useToolAi(task);
  const id = useId();
  const askRef = useRef<HTMLDivElement>(null);
  const keptRef = useRef<HTMLParagraphElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Suggestions and a refusal are about the round shown: another round (or
  // check) shown drops them, so Keep can't write them onto it.
  const shownKey = `${instrument.id}/${round.id}`;
  const [pendingFor, setPendingFor] = useState(shownKey);
  if (pendingFor !== shownKey) {
    setPendingFor(shownKey);
    setPending(null);
    setProblem(null);
  }
  const shownRef = useRef(shownKey);
  shownRef.current = shownKey;
  // The round the last ask was for, so an answer arriving after a switch is left out.
  const askedRef = useRef<string | null>(null);
  const askSeq = useRef(0);
  // The freshest summary: the round's, or what this panel just wrote
  // before the tool re-rendered with it ("Add all" keeps several at once).
  const summaryRef = useRef<{ round: AssessmentRound; summary: AssessmentSummary | undefined }>({
    round,
    summary: round.summary,
  });
  if (summaryRef.current.round !== round) summaryRef.current = { round, summary: round.summary };
  const summary = summaryRef.current.summary;

  const input = assessmentSummaryInputFor(instrument, score, {
    audience: round.audience,
    previous,
    ...(compare ? { compare } : {}),
  });
  const nothing = !score.shown || summaryInputProblem(input) === ASSESSMENT_NOTHING_TO_READ;
  const routes = FOCUS_ROUTES[toolId] ?? [];
  const example = isExampleId(round.id);
  const canSend = routes.length > 0 && Boolean(onFocusLinksChange);
  const dimLabel = (dimensionId: string) =>
    instrument.dimensions.find((d) => d.id === dimensionId)?.label ?? dimensionId;
  const askButton = () => askRef.current?.querySelector("button") ?? null;

  const keep = (items: readonly SummarySuggestion[]): number[] | false => {
    // Never onto another round than the one asked for.
    if (!pending || pending.roundId !== round.id || pending.instrumentId !== instrument.id)
      return false;
    const kept = keepSuggestions(summaryRef.current.summary, items, {
      source: pending.source,
      at: pending.at,
    });
    if (!kept.ok) {
      setProblem(kept.reason);
      return false;
    }
    const undo = onAccept(kept.next, kept.added);
    if (undo === false) return false;
    summaryRef.current = { round, summary: kept.next };
    setProblem(kept.refused.length > 0 ? FOCUS_FULL : null);
    // The list drops what was kept, and offers it again on Undo, so a
    // summary taken back can be kept again (and its focus lines after it).
    const ask = pending.ask;
    const keys = items.filter((_, i) => !kept.refused.includes(i)).map(suggestionKey);
    const mark = (on: boolean) =>
      setPending((p) => {
        if (!p || p.ask !== ask) return p;
        const next = new Set(p.kept);
        for (const k of keys) {
          if (on) next.add(k);
          else next.delete(k);
        }
        return { ...p, kept: next };
      });
    mark(true);
    undoable({
      label: keptLabel(kept.added),
      apply: () => {},
      revert: () => {
        summaryRef.current = { round, summary: round.summary };
        undo();
        mark(false);
      },
      id: SUMMARY_TOAST_IDS.kept,
    });
    return kept.refused;
  };

  const remove = (removed: SummaryRemoved) => {
    if (!onRemove || !summary) return;
    const next: AssessmentSummary | null =
      removed.kind === "summary"
        ? null
        : { ...summary, focus: summary.focus.filter((f) => f.dimensionId !== removed.dimensionId) };
    const undo = onRemove(next, removed);
    if (undo === false) return;
    summaryRef.current = { round, summary: next ?? undefined };
    undoable({
      label: removed.kind === "summary" ? "Removed the summary" : "Removed the focus line",
      apply: () => {},
      revert: () => {
        summaryRef.current = { round, summary: round.summary };
        undo();
      },
      id: removed.kind === "summary" ? SUMMARY_TOAST_IDS.removed : SUMMARY_TOAST_IDS.focusRemoved,
    });
    // Focus stays in the panel: on what is kept, or on Ask once nothing is.
    if (next) keptRef.current?.focus();
    else askButton()?.focus();
  };

  // What the list offers: the answer less what the round already kept when it came.
  const offered = pending
    ? pending.items.filter((i) => !pending.already.has(suggestionKey(i)))
    : [];

  const linksOf = (dimensionId: string) =>
    summaryRef.current.summary?.focus.find((f) => f.dimensionId === dimensionId)?.sentTo;

  if (nothing) {
    return (
      <div className={cn("min-w-0", className)} data-testid="assessment-summary-panel">
        <p className="text-sm text-sub">{ASSESSMENT_NOTHING_TO_READ}</p>
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 space-y-3", className)} data-testid="assessment-summary-panel">
      <div ref={askRef} className="space-y-2">
        <AiButton
          task={task}
          input={() => {
            askedRef.current = shownKey;
            return input;
          }}
          label={SUMMARY_ASK_LABEL}
          fallbackLabel={SUMMARY_FALLBACK_LABEL}
          onResult={(data, meta) => {
            // Asked for a round no longer shown: its answer would sit under this one.
            if (askedRef.current !== shownRef.current) return;
            setProblem(null);
            const at = new Date().toISOString();
            const items = summarySuggestions(input, data, meta.source, at);
            const kept = summaryRef.current.summary;
            askSeq.current += 1;
            setPending({
              ask: askSeq.current,
              roundId: round.id,
              instrumentId: instrument.id,
              input,
              items,
              already: new Set(items.filter((item) => alreadyKept(item, kept)).map(suggestionKey)),
              kept: new Set(),
              source: meta.source,
              at,
            });
          }}
        />
        {/* Said only while the button sends to the AI service (or may, while
            that is still being worked out): without AI nothing leaves. */}
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{ASSESSMENT_AI_SENDS}</p>
        )}
      </div>

      {pending && offered.length > 0 && (
        <AiSuggestions
          items={offered.filter((i) => !pending.kept.has(suggestionKey(i)))}
          itemKey={suggestionKey}
          source={pending.source}
          title="Suggested summary"
          acceptLabel="Keep"
          render={(i) =>
            i.kind === "summary"
              ? {
                  title: i.text,
                  ...(i.questions.length > 0
                    ? { detail: `To talk about: ${i.questions.join(" ")}` }
                    : {}),
                }
              : { title: `${dimLabel(i.dimensionId)}: ${i.text}`, detail: "A focus line" }
          }
          onAccept={(item) => keep([item]) !== false}
          onAcceptAll={(items) => {
            const refused = keep(items);
            return refused === false ? items.map((_, i) => i) : refused;
          }}
          onDismiss={() => {
            setPending(null);
            setProblem(null);
          }}
          returnFocus={askButton}
        />
      )}
      {pending && pending.items.length > 0 && offered.length === 0 && (
        <p role="status" className="text-sm text-sub">
          {NOTHING_NEW_TO_KEEP}
        </p>
      )}
      {problem && (
        <p className="text-sm text-danger" role="alert">
          {problem}
        </p>
      )}

      {summary && (
        <section
          aria-labelledby={`${id}-kept`}
          className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3"
        >
          <p
            id={`${id}-kept`}
            ref={keptRef}
            tabIndex={-1}
            className="text-sm font-semibold text-text outline-none"
          >
            Summary{summary.source === "fallback" ? " (suggested without AI)" : ""}
          </p>
          <p className="whitespace-pre-wrap break-words text-sm text-text">{summary.text}</p>
          {summary.questions && summary.questions.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-sub">To talk about</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-text">
                {summary.questions.map((q) => (
                  <li key={q} className="break-words">
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.focus.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-sub">Focus</p>
              <ul className="space-y-2">
                {summary.focus.map((f, i) => {
                  const name = `${dimLabel(f.dimensionId)}: ${f.text}`;
                  const sourceRef = focusSourceRef(toolId, round.id, f.dimensionId);
                  return (
                    <li
                      key={f.dimensionId}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1"
                    >
                      <p className="min-w-0 flex-1 basis-48 break-words text-sm text-text">
                        {name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1">
                        {canSend && sourceRef && (
                          <SendToMenu
                            routes={routes}
                            // An example round's lines are all off, but the
                            // reason shows once: beside the first line's trigger,
                            // unless the tool shows it beside an earlier send.
                            disabled={example}
                            disabledReason={
                              example && i === 0 && !exampleReasonShown
                                ? EXAMPLE_NOT_SENT
                                : undefined
                            }
                            item={{
                              title: f.text,
                              description: `${dimLabel(f.dimensionId)}, from ${instrument.name}`,
                              sourceRef,
                            }}
                            sentTo={f.sentTo}
                            getLinks={() => linksOf(f.dimensionId)}
                            canLink={() =>
                              (linksOf(f.dimensionId)?.length ?? 0) < ASSESSMENT_ROUND_MAX.links
                            }
                            onLinksChange={(update) => onFocusLinksChange?.(f.dimensionId, update)}
                          />
                        )}
                        {onRemove && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-touch-coarse h-7 gap-1 px-2 text-xs text-sub"
                            aria-label={`Remove ${name}`}
                            onClick={() => remove({ kind: "focus", dimensionId: f.dimensionId })}
                          >
                            <Trash2 aria-hidden="true" />
                            Remove
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {onRemove && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => remove({ kind: "summary" })}
            >
              <Trash2 aria-hidden="true" />
              Remove the summary
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
