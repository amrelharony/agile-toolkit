"use client";

/**
 * One saved test: its plan, its result (or "Too early to call"), the
 * hypothesis it tests with that hypothesis's status read live, its
 * guardrails, the checks Amr suggests (or the fixed ones without AI), its
 * status, and the team's decision with a note. This page never writes the
 * hypothesis: its card says to use the result there.
 */

import Link from "@/components/motion/transition-link";
import { useId, useRef, useState } from "react";
import { FlaskConical, Pencil, Trash2, X } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { InkArt } from "@/components/ink/ink-art";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import type { AiSource } from "@/lib/ai/task-types";
import { abPlanCheckTask, planCheckInput } from "@/lib/ai/tasks/ab-calculator.lite";
import type {
  AbDecision,
  AbTest,
  AbTestStatus,
  Hypothesis,
  ProductMetric,
} from "@/lib/stores/workspace-types";
import { AB_DECISIONS, AB_TEST_STATUSES, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";
import {
  DECISION_LABEL,
  STATUS_LABEL,
  countOf,
  countText,
  needText,
  testSummary,
} from "@/lib/experiments/model";
import { FLASKS_EMPTY, FLASKS_FULL, FLASKS_HALF } from "@/lib/ink/drawings/options/ab-calculator";
import type { InkDrawing } from "@/lib/ink/types";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { ResultView } from "./result-view";
import { ToggleField } from "./plan-fields";
import { changeText, planSettingsText } from "./markdown";
import { directionNote, hypothesisLine, metricLine } from "./view";

/** A check Amr (or the fixed list) suggests: a guardrail to watch, or a risk for the note. */
export type CheckItem =
  | { kind: "guardrail"; name: string; why: string }
  | { kind: "risk"; text: string };

const STATUS_TONE: Record<AbTestStatus, string> = {
  planned: "border-border text-sub",
  running: "border-info/40 bg-info/10 text-info",
  done: "border-success/40 bg-success/10 text-success",
};

const STATUS_ART: Record<AbTestStatus, InkDrawing> = {
  planned: FLASKS_EMPTY,
  running: FLASKS_HALF,
  done: FLASKS_FULL,
};

export interface TestCardProps {
  test: AbTest;
  hypotheses: readonly Hypothesis[];
  metrics: readonly ProductMetric[];
  onOpen: (t: AbTest) => void;
  onRemove: (t: AbTest) => void;
  onStatus: (t: AbTest, status: AbTestStatus) => void;
  onDecision: (t: AbTest, decision: AbDecision | null) => void;
  onNote: (t: AbTest, note: string) => void;
  onAcceptChecks: (t: AbTest, items: CheckItem[]) => void;
  onRemoveGuardrail: (t: AbTest, index: number) => void;
}

export function TestCard({
  test: t,
  hypotheses,
  metrics,
  onOpen,
  onRemove,
  onStatus,
  onDecision,
  onNote,
  onAcceptChecks,
  onRemoveGuardrail,
}: TestCardProps) {
  const titleId = useId();
  const aiRef = useRef<HTMLDivElement>(null);
  const [checks, setChecks] = useState<{ items: CheckItem[]; source: AiSource } | null>(null);
  const s = testSummary(t);
  const title = t.name.trim() || "Untitled test";
  const linked = hypothesisLine(t.hypothesisId, hypotheses);
  const metric = metricLine(t.metricId, t.metricName, metrics);
  const wrongWay = directionNote(t, hypotheses, metrics);
  const open = linked?.hypothesis && ["drafted", "running"].includes(linked.hypothesis.status);
  const guardrails = t.guardrails ?? [];

  return (
    <article
      aria-labelledby={titleId}
      data-ab-test={t.id}
      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4"
    >
      {/* The state's picture stands by the word that names it, and on a wider card by the title too. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-2 print:block print:space-y-2">
        {STATUS_ART[t.status] && (
          <InkArt
            drawing={STATUS_ART[t.status]}
            still
            rich
            className="col-start-1 row-start-2 h-11 w-11 sm:row-span-2 sm:row-start-1 sm:h-14 sm:w-14"
          />
        )}
        <div className="col-span-2 col-start-1 row-start-1 min-w-0 sm:col-span-1 sm:col-start-2">
          <h3 id={titleId} className="break-words text-sm font-medium text-text">
            {title}
          </h3>
          {t.question && <p className="break-words text-xs text-sub">{t.question}</p>}
        </div>
        <div className="col-start-3 row-start-1 flex shrink-0 items-start sm:row-span-2">
          <IconButton
            label={`Open ${title} in the calculator`}
            icon={<Pencil className="h-4 w-4" />}
            className="text-sub hover:text-text"
            data-ab-open={t.id}
            onClick={() => onOpen(t)}
          />
          <IconButton
            label={`Delete ${title}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            onClick={() => onRemove(t)}
          />
        </div>
        <div className="col-span-2 col-start-2 row-start-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:col-end-3">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-xs",
              STATUS_TONE[t.status] ?? "border-border text-sub"
            )}
          >
            {STATUS_LABEL[t.status] ?? t.status}
          </span>
          {t.decision && <span className="ink-stamp text-text">{DECISION_LABEL[t.decision]}</span>}
          {isExampleId(t.id) && (
            <span className="inline-flex items-center rounded-full border border-info/30 px-2 py-0.5 text-xs text-info">
              Example
            </span>
          )}
        </div>
      </div>

      {(linked || metric) && (
        <div className="space-y-1 text-xs">
          {linked && (
            <p className={cn("break-words", linked.hypothesis ? "text-text" : "text-warning")}>
              {linked.text}
            </p>
          )}
          {linked?.hypothesis && t.decision && open && (
            <p className="text-sub">
              Use the result on the hypothesis card:{" "}
              <Link href="/hypothesis-tracker" className="text-accent underline underline-offset-2">
                open the Hypothesis Tracker
              </Link>
              .
            </p>
          )}
          {metric && <p className="break-words text-sub">Metric: {metric}</p>}
          {wrongWay && <p className="break-words text-warning">{wrongWay}</p>}
        </div>
      )}

      <p className="text-xs text-sub">
        {s.plan
          ? `${needText(s.plan)} to find ${changeText(t)} (${planSettingsText(t)})${
              s.plan.run
                ? `; ${countOf(s.plan.run.days, "day")} at ${countText(t.plan.dailyTraffic ?? 0)} a day`
                : ""
            }.`
          : "This plan can't be sized: open it in the calculator to fix it."}
      </p>

      {s.result ? (
        <ResultView reading={s.result} />
      ) : (
        <p className="text-sm text-sub">No counts yet: open it in the calculator to type them.</p>
      )}

      {guardrails.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-sub">Guardrails</p>
          <ul className="space-y-1">
            {guardrails.map((g, i) => (
              <li key={`${g.name}-${i}`} className="flex items-start gap-1 text-sm">
                <span className="min-w-0 flex-1 break-words text-text">
                  {g.name}
                  {g.why && <span className="text-sub"> — {g.why}</span>}
                </span>
                <IconButton
                  label={`Remove the guardrail ${g.name}`}
                  icon={<X className="h-3.5 w-3.5" />}
                  className="shrink-0 text-sub hover:text-danger"
                  data-remove-row
                  onClick={(e) =>
                    removeFocusedRow(
                      e.currentTarget,
                      () => onRemoveGuardrail(t, i),
                      () => aiRef.current?.querySelector("button")
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div ref={aiRef} className="space-y-2">
        <AiButton
          task={abPlanCheckTask}
          input={() =>
            planCheckInput({
              name: t.name,
              question: t.question,
              metricName: metric ?? t.metricName,
              hypothesis: linked?.hypothesis?.believe,
            })
          }
          onResult={(data, meta) => {
            // What the test holds already isn't offered again: Add would change nothing.
            const has = new Set((t.guardrails ?? []).map((g) => g.name.trim().toLowerCase()));
            const noted = new Set((t.note ?? "").split(/\r?\n/).map((l) => l.trim()));
            setChecks({
              items: [
                ...data.guardrails
                  .filter((g) => !has.has(g.name.trim().toLowerCase()))
                  .map((g) => ({ kind: "guardrail" as const, ...g })),
                ...data.risks
                  .filter((text) => !noted.has(text.trim()))
                  .map((text) => ({ kind: "risk" as const, text })),
              ],
              source: meta.source,
            });
          }}
          size="sm"
          variant="outline"
          label="Ask Amr for checks"
          fallbackLabel="Suggest checks"
        />
        {checks && checks.items.length === 0 && (
          <p role="status" className="text-sm text-sub">
            “{title}” has every check suggested already.
          </p>
        )}
        {checks && checks.items.length > 0 && (
          <AiSuggestions
            items={checks.items}
            title="Checks for this test"
            acceptLabel="Add"
            source={checks.source}
            itemKey={(c) => (c.kind === "guardrail" ? `g:${c.name}` : `r:${c.text}`)}
            render={(c) =>
              c.kind === "guardrail"
                ? { title: `Guardrail: ${c.name}`, detail: c.why }
                : { title: c.text, detail: "Goes in the note" }
            }
            onAccept={(c) => onAcceptChecks(t, [c])}
            onAcceptAll={(list) => onAcceptChecks(t, list)}
            onDismiss={() => {
              aiRef.current?.querySelector<HTMLElement>("button")?.focus();
              setChecks(null);
            }}
          />
        )}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-3 border-t border-border pt-3">
        <ToggleField
          label="Status"
          groupLabel={`Status of ${title}`}
          value={t.status}
          onChange={(status) => onStatus(t, status)}
          options={AB_TEST_STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))}
        />
        <ToggleField<AbDecision | "none">
          label="Decision"
          groupLabel={`Decision on ${title}`}
          value={t.decision ?? "none"}
          onChange={(d) => onDecision(t, d === "none" ? null : d)}
          options={[
            { value: "none", label: "Not yet" },
            ...AB_DECISIONS.map((d) => ({ value: d, label: DECISION_LABEL[d] })),
          ]}
        />
      </div>
      <Field label="Note" className="gap-1">
        {(props) => (
          <BlurTextarea
            id={props.id}
            rows={2}
            value={t.note ?? ""}
            maxLength={Math.max(TOOL_TEXT_MAX.text, (t.note ?? "").length)}
            placeholder="Why the team decided it, what to try next"
            className="resize-none text-sm"
            onCommit={(v) => onNote(t, v)}
          />
        )}
      </Field>
      {!s.result && t.status !== "planned" && (
        <p className="flex items-center gap-1 text-xs text-sub">
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          Type the counts as they come in; the result waits for the planned sample.
        </p>
      )}
    </article>
  );
}
