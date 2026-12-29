"use client";

/**
 * The change's checklist: each line has when it's done (Before, On the day,
 * After), an owner, a due day and a done tick. "Add the pattern's lines"
 * adds the pattern's starter lines and the common ones that aren't there
 * yet; Ask Amr suggests more (or, without AI, the same lines), and nothing
 * is added until accepted. Every add and remove has Undo.
 */

import { useRef, useState, type KeyboardEvent } from "react";
import { ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { notePaper } from "@/components/boards/board-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { DayInput } from "@/components/shared/day-input";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  reteamingChecklistInputFor,
  reteamingChecklistTask,
  type ReteamingChecklistOutput,
} from "@/lib/ai/tasks/reteaming.lite";
import { RETEAMING_ACTIONS } from "@/lib/history/event-actions";
import {
  dayLabel,
  lineKey,
  oneLine,
  patternLinesFor,
  removedLine,
  typedDayProblem,
  withChecklistLines,
  withLine,
  withLineBack,
  withoutAddedLines,
  withoutLines,
  type RemovedLine,
} from "@/lib/reteaming/model";
import { WHEN_LABELS, type PatternLine } from "@/lib/reteaming/patterns";
import { RETEAMING_AI_SENDS } from "@/lib/site/org-disclosure";
import {
  RETEAMING_MAX,
  RETEAMING_WHEN,
  TOOL_TEXT_MAX,
  type ReteamingCheck,
  type ReteamingWhen,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { cutText } from "@/lib/utils/cut-text";
import { focusPastDisabled } from "@/lib/utils/focus-soon";
import { SELECT_CLASS } from "./fields";
import { writeWithUndo, type ReteamingHandle } from "./reteaming-handle";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Before and after are plain knots on the thread; the day itself is the painted one. */
const PLAIN_KNOT = notePaper(undefined);
const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

type Suggestion = ReteamingChecklistOutput["items"][number];

export function ChecklistCard({ handle }: { handle: ReteamingHandle }) {
  const { reteaming: r, write, log } = handle;
  const ai = useToolAi(reteamingChecklistTask);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [line, setLine] = useState<{ text: string; when: ReteamingWhen }>({
    text: "",
    when: "before",
  });
  const [lineError, setLineError] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ items: Suggestion[]; source: AiSource } | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const newLineRef = useRef<HTMLDivElement>(null);
  const patternLines = patternLinesFor(r);
  const full = r.checklist.length >= RETEAMING_MAX.checklist;

  /** Lines added with Undo; says how many didn't fit. */
  const addLines = (lines: readonly PatternLine[], source: "ai" | "pattern" | "typed") => {
    const preview = withChecklistLines(handle.read() ?? r, lines);
    if (preview.added.length === 0) {
      setNote(
        preview.skipped > 0
          ? `The checklist is full: it holds ${RETEAMING_MAX.checklist} lines.`
          : "Those lines are already on the checklist."
      );
      return false;
    }
    let added: string[] = [];
    let skipped = 0;
    const count = preview.added.length;
    const w = writeWithUndo(handle, {
      label:
        count === 1 ? "Added a line to the checklist" : `Added ${count} lines to the checklist`,
      id: `reteaming-lines-${r.id}`,
      change: (cur) => {
        const next = withChecklistLines(cur, lines);
        added = next.added;
        skipped = next.skipped;
        return next.reteaming;
      },
      // Only the lines this added go, and only those still there.
      revert: (cur) => withoutAddedLines(cur, added),
      after: (next) => {
        if (source === "typed") {
          log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: next.pattern });
        } else {
          log(RETEAMING_ACTIONS.CHECKLIST_DRAFTED, {
            source,
            count: added.length,
          });
        }
      },
    });
    if (!w.ok) {
      setNote(w.message);
      return false;
    }
    setNote(
      skipped > 0
        ? `${plural(skipped, "line")} didn't fit: a checklist holds ${RETEAMING_MAX.checklist} lines.`
        : null
    );
    return true;
  };

  const addTyped = () => {
    const text = oneLine(line.text);
    if (!text) {
      setLineError("Write the line.");
      return;
    }
    if (r.checklist.some((c) => lineKey(c.text) === lineKey(text))) {
      setLineError("That line is already on the checklist.");
      return;
    }
    if (full) {
      setLineError(`A checklist holds ${RETEAMING_MAX.checklist} lines.`);
      return;
    }
    if (addLines([{ text, when: line.when }], "typed")) {
      setLine({ text: "", when: line.when });
      setLineError(null);
    }
  };

  const toggle = (c: ReteamingCheck) => {
    const w = write((cur) => withLine(cur, c.id, { done: c.done ? undefined : true }));
    if (w.ok) {
      log(RETEAMING_ACTIONS.CHECK_TOGGLED, { done: !c.done });
    }
  };

  const change = (c: ReteamingCheck, patch: Partial<Omit<ReteamingCheck, "id" | "done">>) => {
    const w = write((cur) => withLine(cur, c.id, patch));
    if (w.ok) log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: r.pattern });
    else if (w.message) setNote(w.message);
  };

  const remove = (c: ReteamingCheck) => {
    const at = r.checklist.findIndex((x) => x.id === c.id);
    const neighbour = r.checklist[at + 1] ?? r.checklist[at - 1];
    let removed: RemovedLine | null = null;
    const w = writeWithUndo(handle, {
      label: `Removed “${short(c.text)}”`,
      id: `reteaming-remove-line-${r.id}`,
      change: (cur) => {
        removed = removedLine(cur, c.id);
        return removed ? withoutLines(cur, [c.id]) : null;
      },
      revert: (cur) => (removed ? withLineBack(cur, removed) : null),
      after: (next) => log(RETEAMING_ACTIONS.RETEAMING_UPDATED, { pattern: next.pattern }),
    });
    if (!w.ok) return;
    // Focus goes to the next line's tick, or the new line's field when the list empties.
    window.setTimeout(() => {
      const target = neighbour
        ? document.getElementById(`${neighbour.id}-done`)
        : newLineRef.current?.querySelector<HTMLInputElement>("input");
      target?.focus();
    }, 0);
  };

  const accept = (items: readonly Suggestion[], source: AiSource) =>
    addLines(
      items.map((i) => ({ text: i.text, when: i.when })),
      source === "ai" ? "ai" : "pattern"
    );

  const returnFocus = () => askRef.current?.querySelector<HTMLButtonElement>("button") ?? null;

  return (
    <SectionCard title="Checklist" icon={ListChecks}>
      <div className="space-y-4">
        {r.checklist.length > 0 && (
          <div className="ink-thread -ml-1.5 space-y-4 [--knot:0.15rem] sm:ml-0">
            {RETEAMING_WHEN.map((when) => {
              const lines = r.checklist.filter((c) => c.when === when);
              if (lines.length === 0) return null;
              return (
                <section
                  key={when}
                  aria-label={WHEN_LABELS[when]}
                  className="min-w-0 space-y-1.5 pl-6 sm:pl-7"
                  style={when === "day" ? undefined : PLAIN_KNOT}
                >
                  <h3 className="text-sm font-medium text-text">{WHEN_LABELS[when]}</h3>
                  <ul className="space-y-1.5">
                    {lines.map((c) => (
                      <li
                        key={c.id}
                        className="min-w-0 rounded-lg border border-border bg-card p-2"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          {/* The tick and its words are one label, 44 px tall on touch. */}
                          <label
                            htmlFor={`${c.id}-done`}
                            className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-2 text-sm text-text pointer-fine:min-h-0"
                          >
                            <input
                              id={`${c.id}-done`}
                              type="checkbox"
                              className="h-5 w-5 shrink-0 accent-accent"
                              checked={c.done === true}
                              onChange={() => toggle(c)}
                            />
                            <span
                              className={cn(
                                "min-w-0 flex-1 break-words",
                                c.done && "text-sub line-through"
                              )}
                            >
                              {c.text}
                              {(c.owner || c.due) && (
                                <span className="mt-0.5 block text-xs text-sub no-underline">
                                  {c.owner && (
                                    <span className="mr-1.5 inline-block align-middle">
                                      <PersonBadge name={c.owner} className="h-7 w-7" />
                                    </span>
                                  )}
                                  {[c.owner, c.due ? `by ${dayLabel(c.due)}` : ""]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              )}
                            </span>
                          </label>
                          <div className="ml-auto flex shrink-0 items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-touch-coarse h-7 gap-1 px-2 text-xs"
                              aria-expanded={editing === c.id}
                              aria-label={`Edit “${short(c.text)}”`}
                              onClick={() => setEditing(editing === c.id ? null : c.id)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="min-touch-coarse h-7 gap-1 px-2 text-xs"
                              aria-label={`Remove “${short(c.text)}”`}
                              onClick={() => remove(c)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Remove
                            </Button>
                          </div>
                        </div>
                        {editing === c.id && (
                          <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-3">
                            <Field label="When">
                              {(props) => (
                                <select
                                  {...props}
                                  className={SELECT_CLASS}
                                  value={c.when}
                                  onChange={(e) =>
                                    change(c, { when: e.target.value as ReteamingWhen })
                                  }
                                >
                                  {RETEAMING_WHEN.map((w) => (
                                    <option key={w} value={w}>
                                      {WHEN_LABELS[w]}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </Field>
                            <OwnerField
                              value={c.owner ?? ""}
                              onCommit={(owner) => change(c, { owner: owner || undefined })}
                            />
                            <div className="min-w-0">
                              <p
                                className="mb-1.5 text-sm font-medium text-text"
                                aria-hidden="true"
                              >
                                Due
                              </p>
                              <DayInput
                                label="Due"
                                value={c.due ?? ""}
                                validate={typedDayProblem}
                                onCommit={(due) => change(c, { due: due || undefined })}
                              />
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        {r.checklist.length === 0 && (
          <p className="text-sm text-sub">
            No lines yet. Add the pattern&apos;s lines, or your own.
          </p>
        )}

        <div ref={newLineRef} className="flex min-w-0 flex-wrap items-end gap-2">
          <Field
            label="New line"
            error={lineError ?? undefined}
            className="min-w-0 flex-1 basis-48"
          >
            {(props) => (
              <Input
                {...props}
                value={line.text}
                maxLength={RETEAMING_MAX.item}
                placeholder="e.g. Book a room for the first stand-up"
                onChange={(e) => {
                  setLine((l) => ({ ...l, text: e.target.value }));
                  setLineError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addTyped();
                }}
              />
            )}
          </Field>
          <Field label="When it's done" className="w-40">
            {(props) => (
              <select
                {...props}
                className={SELECT_CLASS}
                value={line.when}
                onChange={(e) => setLine((l) => ({ ...l, when: e.target.value as ReteamingWhen }))}
              >
                {RETEAMING_WHEN.map((w) => (
                  <option key={w} value={w}>
                    {WHEN_LABELS[w]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse gap-1"
            onClick={addTyped}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add the line
          </Button>
        </div>

        <div ref={askRef} className="space-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-touch-coarse"
              disabled={patternLines.length === 0 || full}
              onClick={(e) => {
                addLines(patternLines, "pattern");
                focusPastDisabled(e.currentTarget);
              }}
            >
              Add the pattern&apos;s lines
            </Button>
            <AiButton
              task={reteamingChecklistTask}
              label="Ask Amr for more"
              fallbackLabel="Suggest lines without AI"
              disabledReason={full ? "The checklist is full." : null}
              input={() => reteamingChecklistInputFor(handle.read() ?? r)}
              onResult={(data, meta) => {
                const have = new Set((handle.read() ?? r).checklist.map((c) => lineKey(c.text)));
                setOffer({
                  items: data.items.filter((i) => !have.has(lineKey(i.text))),
                  source: meta.source,
                });
              }}
            />
          </div>
          {full ? (
            <p className="text-xs text-sub">
              The checklist is full: it holds {RETEAMING_MAX.checklist} lines.
            </p>
          ) : (
            patternLines.length === 0 && (
              <p className="text-xs text-sub">The pattern&apos;s lines are all on the checklist.</p>
            )
          )}
          {(ai.available || ai.reason === "loading") && (
            <p className="text-xs text-sub">{RETEAMING_AI_SENDS}</p>
          )}
          {offer && offer.items.length === 0 && (
            <p role="status" className="text-sm text-sub">
              Nothing new to add: the checklist already has these lines.
            </p>
          )}
          {offer && offer.items.length > 0 && (
            <AiSuggestions<Suggestion>
              items={offer.items}
              source={offer.source}
              title="Lines for the checklist"
              render={(item) => ({ title: item.text, detail: WHEN_LABELS[item.when] })}
              itemKey={(item) => `${item.when}\u0000${item.text}`}
              onAccept={(item) => accept([item], offer.source)}
              onAcceptAll={(items) => {
                accept(items, offer.source);
              }}
              onDismiss={() => setOffer(null)}
              returnFocus={returnFocus}
            />
          )}
        </div>
        {note && (
          <p role="status" className="text-sm text-warning">
            {note}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/**
 * A line's owner, picked from the team list. The picker sends every
 * keystroke, so the name is a draft until the field is left or Enter is
 * pressed, then saved once (and logged once): a space between two names
 * stays while it's typed. Escape puts the saved name back.
 */
function OwnerField({
  value,
  onCommit,
}: {
  /** The saved owner; "" for none. */
  value: string;
  /** Called once per change, with the name on one line ("" clears it). */
  onCommit: (owner: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const clean = cutText(oneLine(draft), TOOL_TEXT_MAX.short).trimEnd();
    if (clean !== value) onCommit(clean);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Escape" && draft !== null) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(null);
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      commit();
    }
  };

  return (
    // Enter and Escape are conveniences on top of leaving the field.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
      onBlur={commit}
      onKeyDown={onKeyDown}
      className="min-w-0"
    >
      <PersonPicker
        label="Owner"
        value={draft ?? value}
        onChange={setDraft}
        offerAddToRoster={false}
        hideExamples
        placeholder="e.g. Sam"
      />
    </form>
  );
}
