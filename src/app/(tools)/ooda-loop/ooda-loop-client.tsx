"use client";

import { Fragment, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { Activity, Plus, Trash2, CheckCircle2, RotateCcw } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OODACycle, Workspace } from "@/lib/stores/workspace-types";
import { generateOodaPrompts } from "@/lib/ai-prompts/ooda-loop";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { OODA_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { formatDate, savedDay, savedTime } from "@/lib/utils/formatters";
import { onEnter } from "@/lib/utils/on-enter";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { InkArt } from "@/components/ink/ink-art";
import { PIGMENT_VAR } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { BlankLoop, LoopRing, OnToTheNext, STAGES } from "./loop-art";

/**
 * Per-stage textarea with a local string draft so typing doesn't fire
 * `upsert` (writes workspace store) + history log on every keystroke. The
 * draft commits on blur, or as the page is left first
 * (hooks/use-save-typing-on-leave) — the previous behavior
 * fired one localStorage write and one history event per character which
 * tanked perf on multi-cycle boards and flooded the audit log.
 */
function StageTextarea({
  value,
  placeholder,
  rows = 2,
  onCommit,
  id,
}: {
  value: string;
  placeholder?: string;
  rows?: number;
  onCommit: (next: string) => void;
  id?: string;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <Textarea
      id={id}
      rows={rows}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      placeholder={placeholder}
    />
  );
}

/** The panes lie the way the loop runs: clockwise from the top left. */
const PANES = [
  "@xl:col-start-1 @xl:row-start-1",
  "@xl:col-start-3 @xl:row-start-1",
  "@xl:col-start-3 @xl:row-start-3",
  "@xl:col-start-1 @xl:row-start-3",
];

export function OodaLoopClient() {
  const list = useWorkspaceStore((s) => s.oodaCycles ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertOODACycle);
  const removeOne = useWorkspaceStore((s) => s.removeOODACycle);
  const { log } = useHistoryLogger("ooda-loop");
  const exportRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const [topic, setTopic] = useState("");
  const topicRef = useRef<HTMLInputElement>(null);
  // After a Start with no topic: said until one is typed.
  const [attempted, setAttempted] = useState(false);
  const topicError = attempted && !topic.trim();

  function start() {
    if (!topic.trim()) {
      setAttempted(true);
      topicRef.current?.focus();
      return;
    }
    const item: OODACycle = {
      id: crypto.randomUUID(),
      topic: topic.trim(),
      startedAt: new Date().toISOString(),
    };
    upsert(item);
    log(OODA_ACTIONS.CYCLE_STARTED, { topic: item.topic });
    setTopic("");
    setAttempted(false);
  }

  const remove = (c: OODACycle) =>
    removeRowWithUndo({
      name: c.topic,
      lists: ["oodaCycles"],
      remove: () => {
        removeOne(c.id);
        log(OODA_ACTIONS.CYCLE_REMOVED, { id: c.id });
      },
    });

  function update(c: OODACycle, field: keyof OODACycle, value: string) {
    // BUG-T4-ooda-loop-3: read the LATEST cycle from the store inside
    // the callback. The previous `upsert({ ...c, [field]: value })`
    // used the cycle from the map-closure snapshot — if the user
    // commits observe="X" then immediately commits orient="Y" before
    // React re-renders, the closure for the second commit still has
    // observe="" so the upsert reverts observe to "".
    const latest = (useWorkspaceStore.getState().oodaCycles ?? []).find((x) => x.id === c.id) ?? c;
    upsert({ ...latest, [field]: value });
    log(OODA_ACTIONS.STAGE_UPDATED, { id: c.id, field });
  }

  /** The cycle as stored now, not as this render's closure saw it. */
  const storedCycle = (c: OODACycle) =>
    (useWorkspaceStore.getState().oodaCycles ?? []).find((x) => x.id === c.id) ?? c;

  /** The tick and Reopen share one id per cycle (one shows at a time), so focus can stay put. */
  const closeButtonId = (c: OODACycle) => `${uid}-${c.id}-close`;
  const refocus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

  // Completing a cycle with blank stages stays allowed (an abandoned
  // cycle is closed this way, as the agent's complete_cycle documents),
  // so the card says it's completed in words and Reopen takes it back.
  function complete(c: OODACycle) {
    const next: OODACycle = { ...storedCycle(c), completedAt: new Date().toISOString() };
    upsert(next);
    log(OODA_ACTIONS.CYCLE_COMPLETED, { topic: c.topic });
    emitSignal({
      kind: "ooda.cycleCompleted",
      at: next.completedAt!,
      toolId: "ooda-loop",
      payload: next,
    });
    refocus(closeButtonId(c));
  }

  /** Back to active: completedAt goes, the stage texts stay. */
  function reopen(c: OODACycle) {
    const current = storedCycle(c);
    if (!current.completedAt) return;
    const { completedAt: _completedAt, ...rest } = current;
    void _completedAt;
    upsert(rest);
    log(OODA_ACTIONS.CYCLE_REOPENED, { id: c.id, topic: c.topic });
    refocus(closeButtonId(c));
  }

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
        oodaCycles: s.oodaCycles,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "OODA Loop",
      prompts: generateOodaPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const csvData = {
    headers: ["Topic", "Started", "Observe", "Orient", "Decide", "Act", "Completed"],
    rows: list.map((c) => [
      c.topic,
      c.startedAt,
      c.observe ?? "",
      c.orient ?? "",
      c.decide ?? "",
      c.act ?? "",
      c.completedAt ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="ooda-loop"
      title="OODA Loop Tracker"
      description="Boyd's Observe-Orient-Decide-Act cycle for rapid adaptation in chaotic or adversarial conditions. Run one per fast-moving situation."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="Start new cycle" icon={Plus}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div className="flex gap-2">
              <Input
                ref={topicRef}
                placeholder="Topic / situation"
                aria-label="Topic / situation"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={onEnter(start)}
                aria-invalid={topicError ? true : undefined}
                aria-describedby={topicError ? `${uid}-topic-error` : undefined}
              />
              <Button onClick={start} className="gap-1">
                <Plus className="w-4 h-4" />
                Start
              </Button>
            </div>
            {topicError && (
              <p id={`${uid}-topic-error`} className="mt-1 text-xs text-danger" role="alert">
                Name the topic or situation.
              </p>
            )}
          </ReadyFieldset>
          {list.length === 0 && <BlankLoop className="mx-auto mt-6" />}
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Cycles (${list.length})`}
            icon={Activity}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="ooda-cycles"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <ul className="space-y-3">
              {[...list]
                .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
                .map((c) => (
                  <li
                    key={c.id}
                    className={`border rounded p-3 ${c.completedAt ? "bg-success/5 border-success/30" : "bg-surface-deep border-border"}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                      <span className="flex min-w-0 items-center gap-3">
                        <LoopRing
                          written={STAGES.map((s) => !!c[s.key]?.trim())}
                          completed={!!c.completedAt}
                          className="h-12 w-12"
                        />
                        <span className="font-medium text-text min-w-0 break-words">{c.topic}</span>
                      </span>
                      {/* On a touch screen a completed cycle's start time, badge,
                          Reopen and trash need about 400 px; a phone's card
                          leaves about 265. Capped at the card's width
                          (`max-w-full`), the cluster wraps inside the card
                          instead of running past its edge, and the two
                          buttons wrap as one, so the trash never sits alone. */}
                      <span className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">
                        <span className="text-xs text-sub font-mono">
                          {`${savedDay(c.startedAt ?? "")} ${savedTime(c.startedAt ?? "")}`.trim()}
                        </span>
                        {c.completedAt && (
                          <span className="ink-stamp text-xs text-success">
                            Completed {formatDate(c.completedAt)}
                          </span>
                        )}
                        <span className="flex items-center gap-2">
                          {c.completedAt ? (
                            <Button
                              id={closeButtonId(c)}
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => reopen(c)}
                              aria-label={`Reopen cycle: ${c.topic}`}
                              className="min-touch-coarse h-7 gap-1 px-2 text-xs text-sub hover:text-text"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              Reopen
                            </Button>
                          ) : (
                            <button
                              id={closeButtonId(c)}
                              type="button"
                              onClick={() => complete(c)}
                              aria-label={`Mark cycle complete: ${c.topic}`}
                              className="min-touch-coarse inline-flex items-center justify-center text-success hover:text-success"
                            >
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            data-remove-row
                            onClick={(e) =>
                              removeFocusedRow(
                                e.currentTarget,
                                () => remove(c),
                                () => topicRef.current
                              )
                            }
                            aria-label={`Remove cycle: ${c.topic}`}
                            className="min-touch-coarse inline-flex items-center justify-center text-sub hover:text-danger"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </span>
                      </span>
                    </div>
                    <div className="@container">
                      <div className="grid grid-cols-1 gap-1.5 @xl:grid-cols-[minmax(0,1fr)_3.25rem_minmax(0,1fr)] @xl:gap-x-2">
                        {STAGES.map((s, i) => {
                          const id = `${uid}-${c.id}-${s.key}`;
                          return (
                            <Fragment key={s.key}>
                              <div
                                className={cn("ink-note min-w-0 p-3 text-xs", PANES[i])}
                                style={{ "--note": PIGMENT_VAR[s.tone] } as CSSProperties}
                              >
                                <label
                                  htmlFor={id}
                                  className="mb-1.5 flex items-center gap-2 text-sm font-bold text-text"
                                >
                                  <InkArt drawing={s.art} still className="h-10 w-10 shrink-0" />
                                  {s.label}
                                </label>
                                <StageTextarea
                                  id={id}
                                  value={c[s.key] ?? ""}
                                  onCommit={(v) => update(c, s.key, v)}
                                  placeholder={s.placeholder}
                                />
                              </div>
                              <OnToTheNext index={i} painted={!!c[s.key]?.trim()} />
                            </Fragment>
                          );
                        })}
                      </div>
                    </div>
                  </li>
                ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
