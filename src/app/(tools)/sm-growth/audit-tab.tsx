"use client";

/**
 * Scrum audit: the Scrum Master's own checklist of how the team's Scrum
 * runs, 28 lines in 8 sections, each answered Yes, Partly, No or Not sure
 * ("Not sure" is an answer, kept as its own and counted per section). The
 * results show a bar per section (the points over the points possible:
 * Yes 2, Partly 1, No 0; Not sure counts in neither), the lines that need
 * work, each of which can go on to the retro, and the lines you weren't
 * sure about. Example audits can't be sent.
 */

import { useEffect, useId, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ClipboardCheck, ListChecks, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { InkTick } from "@/components/ink/ink-tick";
import { Meter } from "@/components/ink/meter";
import { AmrStill } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { getToolById } from "@/lib/constants/tools";
import { SM_GROWTH_ACTIONS } from "@/lib/history/event-actions";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import { guideHref, guideSection } from "@/lib/scrum-guide/ids";
import {
  EXAMPLE_LINES_NOT_SENT,
  SM_ANSWER_LABELS,
  SM_GROWTH_TOOL,
  auditNames,
  auditScore,
  dayText,
  newAuditId,
  pastDayProblem,
  sectionScoreText,
  validateAudit,
  type SmAuditContent,
} from "@/lib/sm-growth/model";
import type { SmAuditItem } from "@/lib/sm-growth/audit";
import {
  SM_AUDIT_ANSWERS,
  type HandoffLink,
  type SmAudit,
  type SmAuditAnswer,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { DayField } from "../health-check/day-field";
import { AnswerBox } from "./answer-box";
import { SELECT_CLASS } from "./fields";
import { SmGrowthSavedLine } from "./saved-line";
import { SM_TOAST_IDS, fits, patchAudit, storedAudit, ws } from "./writes";

type Log = (action: string, payload: Record<string, unknown>) => void;

/** The two retro sends, named for an audit line. */
export const AUDIT_SEND_LABELS = {
  "retro-action": "Fix at the next retro",
  "retro-topic": "Talk about it at the retro",
} as const;

/** The four answers, each with its box: only the chosen one is inked in, so no other looks ticked. */
const answerOptions = (chosen: SmAuditAnswer | undefined) =>
  SM_AUDIT_ANSWERS.map((a) => ({
    value: a,
    label: (
      <span className="inline-flex items-center gap-1 sm:gap-1.5">
        <AnswerBox answer={a} pale={a !== chosen} />
        {SM_ANSWER_LABELS[a]}
      </span>
    ),
  }));

export interface AuditTabProps {
  content: SmAuditContent | null;
  status: "loading" | "ready" | "failed";
  retry: () => void;
  /** The audits, oldest first (`readAudits` with the content). */
  audits: readonly SmAudit[];
  shownId: string | null;
  onShow: (id: string | null) => void;
  /** Local YYYY-MM-DD ("" while prerendering). */
  today: string;
  log: Log;
}

export function AuditTab({
  content,
  status,
  retry,
  audits,
  shownId,
  onShow,
  today,
  log,
}: AuditTabProps) {
  const pickId = useId();
  const formHeadingRef = useRef<HTMLSpanElement>(null);
  const resultsRef = useRef<HTMLSpanElement>(null);
  const [formOpen, setFormOpen] = useState(false);
  /** A save that was undone: its answers go back in the form when it opens again. */
  const [undone, setUndone] = useState<SmAudit | null>(null);
  const shown =
    (shownId ? audits.find((a) => a.id === shownId) : undefined) ??
    audits[audits.length - 1] ??
    null;
  const showForm = audits.length === 0 || formOpen;
  // Two audits on one day are numbered, in the picker and the delete toast.
  const names = auditNames(audits);
  const nameOf = (a: SmAudit) => names.get(a.id) ?? dayText(a.day);
  // Where focus goes next: the form's heading (opened, or the last audit gone) or the results (saved).
  const againRef = useRef<HTMLButtonElement>(null);
  const [focusTo, setFocusTo] = useState<"form" | "results" | "again" | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    const el =
      focusTo === "form"
        ? formHeadingRef.current
        : focusTo === "again"
          ? againRef.current
          : resultsRef.current;
    el?.focus();
    setFocusTo(null);
  }, [focusTo, audits]);

  if (status === "failed") {
    return (
      <div className="flex flex-wrap items-center gap-2" role="alert">
        <p className="text-sm text-danger">Couldn&apos;t load the audit.</p>
        <Button type="button" size="sm" variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }
  if (!content) {
    return (
      <p role="status" className="text-sm text-sub">
        Loading the audit…
      </p>
    );
  }

  const saved = (audit: SmAudit) => {
    ws().upsertSmAudit(audit);
    log(SM_GROWTH_ACTIONS.AUDIT_SAVED, {
      auditId: audit.id,
      lines: audit.lines.length,
      no: audit.lines.filter((l) => l.answer === "no").length,
    });
    undoable({
      label: "Saved the audit",
      id: SM_TOAST_IDS.auditSaved,
      apply: () => {},
      revert: () => {
        ws().removeSmAudit(audit.id);
        setUndone(audit);
        setFormOpen(true);
      },
    });
    onShow(audit.id);
    setUndone(null);
    setFormOpen(false);
    setFocusTo("results");
  };

  const remove = (audit: SmAudit) => {
    const removed = storedAudit(audit.id);
    if (!removed) return;
    const left = audits.length - 1;
    undoable({
      label: `Deleted the audit of ${nameOf(audit)}`,
      id: SM_TOAST_IDS.auditDeleted,
      apply: () => ws().removeSmAudit(removed.id),
      revert: () => {
        if (!storedAudit(removed.id)) ws().upsertSmAudit(removed);
      },
    });
    if (!isExampleId(removed.id)) log(SM_GROWTH_ACTIONS.AUDIT_REMOVED, { auditId: removed.id });
    onShow(null);
    // With none left the form opens: focus goes to its heading; else to the newest audit.
    setFocusTo(left === 0 ? "form" : "results");
  };

  return (
    <div className="min-w-0 space-y-6">
      <SmGrowthSavedLine />

      {shown && (
        <SectionCard
          title={
            <span ref={resultsRef} tabIndex={-1} className="outline-none">
              Your audit
            </span>
          }
          icon={ClipboardCheck}
          titleSize="lg"
          contentClassName="space-y-5"
        >
          {audits.length > 1 && (
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor={pickId} className="text-xs font-medium text-sub">
                Audit
              </label>
              <select
                id={pickId}
                value={shown.id}
                onChange={(e) => onShow(e.target.value)}
                className={SELECT_CLASS}
              >
                {[...audits].reverse().map((a) => (
                  <option key={a.id} value={a.id}>
                    {nameOf(a)}
                    {isExampleId(a.id) ? " (example)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          <AuditResults audit={shown} content={content} log={log} onDelete={() => remove(shown)} />
        </SectionCard>
      )}

      {!showForm ? (
        <Button
          ref={againRef}
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={false}
          onClick={() => {
            setUndone(null);
            setFormOpen(true);
            setFocusTo("form");
          }}
        >
          Answer the audit again
        </Button>
      ) : (
        <SectionCard
          title={
            <span ref={formHeadingRef} tabIndex={-1} className="outline-none">
              Answer the audit
            </span>
          }
          icon={ListChecks}
          contentClassName="space-y-4"
        >
          <AuditForm
            // Undone while a blank form was open already: it starts over with the answers.
            key={undone?.id ?? "new"}
            content={content}
            today={today}
            start={undone}
            onSave={saved}
            onCancel={
              audits.length > 0
                ? () => {
                    setUndone(null);
                    setFormOpen(false);
                    setFocusTo("again");
                  }
                : undefined
            }
          />
        </SectionCard>
      )}
    </div>
  );
}

/* ── Results ────────────────────────────────────────────────────────── */

function AuditResults({
  audit,
  content,
  log,
  onDelete,
}: {
  audit: SmAudit;
  content: SmAuditContent;
  log: Log;
  onDelete: () => void;
}) {
  const scored = auditScore(audit, content);
  const example = isExampleId(audit.id);
  const sectionLabel = (id: string) => content.sections.find((s) => s.id === id)?.label ?? "";
  const lowest = lowestSections(scored.sections);

  const lineLinks = (itemId: string) =>
    storedAudit(audit.id)?.lines.find((l) => l.itemId === itemId)?.sentTo;

  const onLinks = (
    itemId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    let before: HandoffLink[] = [];
    let after: HandoffLink[] = [];
    const written = patchAudit(audit.id, (a) => ({
      ...a,
      lines: a.lines.map((l) => {
        if (l.itemId !== itemId) return l;
        before = l.sentTo ?? [];
        after = update(l.sentTo);
        return { ...l, sentTo: after };
      }),
    }));
    if (!written) return;
    for (const link of after) {
      if (!before.some((b) => b.route === link.route && b.targetId === link.targetId)) {
        log(SM_GROWTH_ACTIONS.AUDIT_LINE_SENT, { auditId: audit.id, route: link.route });
      }
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <p className="text-sm text-sub">
        Answered on {dayText(audit.day)}
        {example ? " (example)" : ""}.
        {scored.notSure > 0
          ? ` ${scored.notSure} ${scored.notSure === 1 ? "line was" : "lines were"} Not sure.`
          : ""}
      </p>

      <ul className="min-w-0 space-y-3" aria-label="Sections">
        {scored.sections.map((s) => (
          <li key={s.id} className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
              <span
                className={cn(
                  "min-w-0 text-sm text-text",
                  lowest.includes(s.id) && "font-semibold"
                )}
              >
                {s.label}
              </span>
              <span className="text-xs text-sub">
                {sectionScoreText(s)}
                {s.notSure > 0 && s.pct !== null ? `, ${s.notSure} not sure` : ""}
              </span>
            </div>
            <Meter
              value={s.pct ?? 0}
              flag={lowest.includes(s.id) ? (s.pct ?? 0) : undefined}
              flagColor="var(--warning)"
            />
          </li>
        ))}
      </ul>

      <section aria-label="Needs work" className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold text-text">Needs work</h3>
        {scored.open.length === 0 ? (
          <div className="flex items-center gap-3">
            {/* Lines still Not sure aren't done. */}
            {scored.notSure === 0 && <AmrStill picture={AMR_ALL_DONE} size="sm" decorative />}
            <p className="min-w-0 text-sm text-sub">Nothing was answered No or Partly.</p>
          </div>
        ) : (
          <ul className="min-w-0 space-y-3">
            {scored.open.map(({ item, line }, i) => (
              <li
                key={item.id}
                className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card p-3"
              >
                <div className="flex min-w-0 flex-1 basis-56 gap-2">
                  <AnswerBox answer={line.answer} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="break-words text-sm text-text">
                      <span className="font-medium">{SM_ANSWER_LABELS[line.answer]}:</span>{" "}
                      {item.text}
                    </p>
                    <LineLinks item={item} section={sectionLabel(item.section)} />
                  </div>
                </div>
                <SendToMenu
                  routes={["retro-action", "retro-topic"]}
                  itemLabels={AUDIT_SEND_LABELS}
                  item={{
                    title: item.text,
                    description: `From my Scrum audit (${sectionLabel(item.section)}): answered ${SM_ANSWER_LABELS[line.answer]}.`,
                    sourceRef: {
                      tool: SM_GROWTH_TOOL,
                      id: `${audit.id}:${item.id}`,
                      doc: audit.id,
                    },
                  }}
                  sentTo={line.sentTo}
                  getLinks={() => lineLinks(item.id)}
                  disabled={example}
                  // An example's lines are all off; the reason shows once, beside the first.
                  disabledReason={example && i === 0 ? EXAMPLE_LINES_NOT_SENT : undefined}
                  onLinksChange={(update) => onLinks(item.id, update)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {scored.unsure.length > 0 && (
        <section aria-label="Not sure" className="min-w-0 space-y-2">
          <h3 className="text-sm font-semibold text-text">Not sure</h3>
          <ul className="min-w-0 space-y-1.5 text-sm text-text">
            {scored.unsure.map(({ item }) => (
              <li key={item.id} className="flex min-w-0 gap-2">
                <AnswerBox answer="not-sure" />
                <span className="min-w-0 break-words">{item.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="gap-1.5 text-sub"
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        Delete this audit
      </Button>
    </div>
  );
}

/** The sections with the lowest score, or none where all of them score the same. */
export function lowestSections(sections: readonly { id: string; pct: number | null }[]): string[] {
  const scores = sections.flatMap((s) => (s.pct === null ? [] : [s.pct]));
  const low = Math.min(...scores);
  if (scores.length === 0 || low === Math.max(...scores)) return [];
  return sections.filter((s) => s.pct === low).map((s) => s.id);
}

/** A line's tool and its part of the Scrum Guide, as plain links. */
function LineLinks({ item, section }: { item: SmAuditItem; section: string }) {
  const tool = item.toolId ? getToolById(item.toolId) : undefined;
  const part = item.guideRef ? guideSection(item.guideRef) : undefined;
  if (!tool && !part) return <p className="text-xs text-sub">{section}</p>;
  return (
    <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs text-sub">
      <span>{section}</span>
      {tool && (
        <Link
          href={tool.path}
          className="min-touch-coarse text-accent underline"
          aria-label={`Open ${tool.name}, for: ${item.text}`}
        >
          Open {tool.name}
        </Link>
      )}
      {part && item.guideRef && (
        <Link
          href={guideHref(item.guideRef)}
          className="min-touch-coarse text-accent underline"
          aria-label={`Read it in the Scrum Guide (${part.title}), for: ${item.text}`}
        >
          Read it in the Scrum Guide
        </Link>
      )}
    </p>
  );
}

/* ── The form ───────────────────────────────────────────────────────── */

function AuditForm({
  content,
  today,
  start,
  onSave,
  onCancel,
}: {
  content: SmAuditContent;
  today: string;
  /** The audit whose answers and day the form opens with (null: a blank form). */
  start: SmAudit | null;
  onSave: (audit: SmAudit) => void;
  onCancel?: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, SmAuditAnswer>>(() =>
    Object.fromEntries((start?.lines ?? []).map((l) => [l.itemId, l.answer]))
  );
  const [day, setDay] = useState(start?.day ?? "");
  const [dayProblem, setDayProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const groups = useRef(new Map<string, HTMLDivElement>());

  const answered = Object.keys(answers).length;
  const total = content.items.length;

  const save = () => {
    setTried(true);
    const checked = validateAudit(answers, content);
    if (!checked.ok) {
      setError(checked.message);
      const first = groups.current.get(checked.missing[0].id);
      first?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
      return;
    }
    const now = todayLocalISO();
    const date = day || now;
    const problem = dayProblem ?? pastDayProblem(date, now);
    if (problem) {
      setError(problem);
      return;
    }
    const at = new Date().toISOString();
    const audit: SmAudit = {
      id: newAuditId(),
      version: content.version,
      day: date,
      lines: checked.lines,
      createdAt: at,
      updatedAt: at,
    };
    if (!fits(audit)) return;
    setError(null);
    setTried(false);
    setAnswers({});
    setDay("");
    onSave(audit);
  };

  return (
    <div className="min-w-0 space-y-5">
      <p className="text-sm text-sub">
        Answer each line for how your team works today. &quot;Not sure&quot; is an answer too.
      </p>
      {today && (
        <DayField
          label="Day of this audit"
          value={day || today}
          max={today}
          problem={(d) => pastDayProblem(d, today)}
          onChange={(d) => {
            setDay(d);
            setError(null);
          }}
          onProblem={setDayProblem}
        />
      )}
      {content.sections.map((section) => (
        <fieldset key={section.id} className="min-w-0 space-y-3">
          <legend className="text-sm font-semibold text-text">
            {section.label}
            {content.items.every((i) => i.section !== section.id || answers[i.id]) && (
              <InkTick still className="ml-1.5 inline-block h-4 w-4 align-text-bottom" />
            )}
          </legend>
          {content.items
            .filter((i) => i.section === section.id)
            .map((item) => {
              const missing = tried && !answers[item.id];
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    if (el) groups.current.set(item.id, el);
                    else groups.current.delete(item.id);
                  }}
                  className="min-w-0 space-y-1.5"
                  data-scale-invalid={missing ? "true" : undefined}
                >
                  <p className="break-words text-sm text-text" aria-hidden="true">
                    {item.text}
                  </p>
                  <ToggleGroup
                    label={item.text}
                    options={answerOptions(answers[item.id])}
                    value={answers[item.id] ?? null}
                    onValueChange={(v) => {
                      setAnswers((a) => ({ ...a, [item.id]: v }));
                      // Its count was of the last press: each line without an answer still says so.
                      setError(null);
                    }}
                    // On a phone the four still stand in one row beside their boxes.
                    className="min-w-0 max-sm:[&>*]:px-1.5"
                  />
                  {missing && <p className="text-xs text-danger">No answer yet.</p>}
                </div>
              );
            })}
        </fieldset>
      ))}
      <div className="flex min-w-0 items-center gap-3">
        <p className="shrink-0 text-xs text-sub">
          {answered} of {total} answered.
        </p>
        <Meter value={answered} max={total} small className="min-w-0 max-w-56 flex-1" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={save}>
          Save the audit
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
