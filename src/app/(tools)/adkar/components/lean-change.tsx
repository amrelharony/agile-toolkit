"use client";

/**
 * Lean Change: insights (what was learned about how the change lands),
 * options (ways it could go, each with a value and a cost) and experiments
 * that move through Getting ready → Trying it → Looking back → Done, each
 * looked back on and kept, adapted or dropped. Every delete has Undo.
 *
 * Ask Amr for options suggests options and experiments from the barriers,
 * the Kotter gaps and the change curve; the person adds one, all or none
 * (Undo), and "Suggest without AI" answers from our own templates. Loaded
 * with the tab (next/dynamic), so the AI kit comes down only when someone
 * opens it.
 */

import { useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Lightbulb, ListChecks, Plus, Trash2, Waypoints } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { MapDot } from "@/components/ink/map-dot";
import { DayInput } from "@/components/shared/day-input";
import { ItemForm, useItemForm, type ItemFormState } from "@/components/shared/item-form";
import { ScalePicker } from "@/components/shared/scale-picker";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  adkarLeanOptionsTask,
  leanOptionsBlocker,
  leanOptionsInputFor,
  type LeanOptionsOutput,
} from "@/lib/ai/tasks/adkar.lite";
import { ADKAR_ACTIONS } from "@/lib/history/event-actions";
import type {
  AdkarInitiative,
  AdkarLeanChange,
  LeanChangeDecision,
  LeanChangeExperiment,
  LeanChangeStage,
} from "@/lib/stores/workspace-types";
import { ADKAR_ADD_MAX } from "@/lib/stores/workspace-types";
import {
  LEAN_CAPS,
  LEAN_CHANGE_DECISIONS,
  LEAN_CHANGE_STAGES,
  LEAN_CREDIT,
  LEAN_DECISION_LABEL,
  LEAN_STAGE_LABEL,
  isOverdue,
  leanAddProblem,
  leanAddText,
  leanOf,
  withExperiment,
  withLeanItem,
  withLeanItemBack,
  withOptionScores,
  withoutLeanItem,
  type LeanItemKind,
  type NewLeanItem,
} from "@/lib/adkar/lean-change";
import { cleanDay, dayText } from "@/lib/adkar/read";
import { EXPERIMENT_ART } from "@/lib/ink/drawings/options/adkar";
import { ADKAR_AI_SENDS } from "@/lib/site/org-disclosure";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import type { Lens } from "./lens";
import { NoteInput } from "./note-input";
import { OptionsMap, optionDots } from "./options-map";

type Suggestion = LeanOptionsOutput["items"][number];

const SCALE = [1, 2, 3, 4, 5].map((value) => ({ value }));
const STAGE_OPTIONS = LEAN_CHANGE_STAGES.map((s) => ({ value: s, label: LEAN_STAGE_LABEL[s] }));
const DECISION_OPTIONS = LEAN_CHANGE_DECISIONS.map((d) => ({
  value: d,
  label: LEAN_DECISION_LABEL[d],
}));

/** One line on one line, for names in controls. */
const short = (text: string, max = 60) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${cutText(one, max - 1).trimEnd()}…` : one;
};

const newId = () => `lean_${crypto.randomUUID().slice(0, 12)}`;

interface Draft {
  text: string;
  expect: string;
}

/** Check a new item: written, inside its cap, not already on its list, room left. */
export function validateLeanItem(
  draft: Draft,
  lean: AdkarLeanChange,
  kind: LeanItemKind
): Validation<NewLeanItem, "text" | "expect"> {
  const problem = leanAddProblem(lean, kind, draft.text);
  if (problem) return { ok: false, errors: { text: leanAddText(problem, kind) } };
  const expect = draft.expect.replace(/\s+/g, " ").trim();
  if (kind === "experiment" && expect.length > ADKAR_ADD_MAX.line) {
    return { ok: false, errors: { expect: `Keep it to ${ADKAR_ADD_MAX.line} characters.` } };
  }
  return {
    ok: true,
    values: { text: draft.text, ...(kind === "experiment" && expect ? { expect } : {}) },
  };
}

const ADD_WORDS: Record<LeanItemKind, { label: string; placeholder: string; submit: string }> = {
  insight: {
    label: "Insight",
    placeholder: "e.g. Support worries about more incidents",
    submit: "Add insight",
  },
  option: { label: "Option", placeholder: "e.g. Start with one team", submit: "Add option" },
  experiment: {
    label: "Experiment",
    placeholder: "e.g. Feature flags on one service",
    submit: "Add experiment",
  },
};

function AddLeanForm({
  kind,
  lean,
  onAdd,
}: {
  kind: LeanItemKind;
  lean: AdkarLeanChange;
  /** False when nothing was saved (too big to save): the typed text stays. */
  onAdd: (fields: NewLeanItem) => boolean;
}) {
  const words = ADD_WORDS[kind];
  const form: ItemFormState<Draft, "text" | "expect"> = useItemForm<
    Draft,
    NewLeanItem,
    "text" | "expect"
  >({
    initial: { text: "", expect: "" },
    validate: (d) => validateLeanItem(d, lean, kind),
    // Cleared only once it is saved, so a refused write keeps what was typed.
    onSave: (v) => {
      if (onAdd(v)) form.reset();
    },
    resetOnSave: false,
  });
  return (
    <ItemForm
      form={form}
      submitLabel={words.submit}
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
    >
      <Field label={words.label} error={form.errors.text} required>
        {(props) => (
          <Input
            {...props}
            data-lean-add={kind}
            value={form.draft.text}
            maxLength={LEAN_CAPS[kind].text}
            onChange={(e) => form.update({ text: e.target.value })}
            placeholder={words.placeholder}
          />
        )}
      </Field>
      {kind === "experiment" && (
        <Field label="What we expect" error={form.errors.expect}>
          {(props) => (
            <Input
              {...props}
              value={form.draft.expect}
              maxLength={ADKAR_ADD_MAX.line}
              onChange={(e) => form.update({ expect: e.target.value })}
              placeholder="e.g. Rollbacks take minutes"
            />
          )}
        </Field>
      )}
    </ItemForm>
  );
}

function Section({
  title,
  icon,
  count,
  cap,
  children,
}: {
  title: string;
  icon: ReactNode;
  count: number;
  cap: number;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2" aria-label={title}>
      <h5 className="flex items-center gap-2 text-sm font-semibold text-text">
        {icon}
        {title} ({count} of {cap})
      </h5>
      {children}
    </section>
  );
}

export function LeanChange({ initiative: i, lens }: { initiative: AdkarInitiative; lens: Lens }) {
  const lean = leanOf(i);
  const ai = useToolAi(adkarLeanOptionsTask);
  const rootRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const [drafted, setDrafted] = useState<{ items: Suggestion[]; source: AiSource } | null>(null);
  const [note, setNote] = useState("");

  /* ── Adding and removing ─────────────────────────────────────────── */

  const add = (kind: LeanItemKind, fields: NewLeanItem): boolean => {
    const id = newId();
    const ok = lens.change((x) => withLeanItem(x, kind, fields, id, lens.today));
    if (!ok) return false;
    lens.record(ADKAR_ACTIONS.LEAN_ITEM_ADDED, { kind });
    lens.announce(`Added the ${kind} to ${i.name}`);
    return true;
  };

  /** Focus after a delete: the next row's delete, or the one before, or the add field. */
  const focusAfter = (kind: LeanItemKind, index: number) => {
    requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const left = root.querySelectorAll<HTMLElement>(`[data-lean-delete="${kind}"]`);
      const target =
        left[Math.min(index, left.length - 1)] ??
        root.querySelector<HTMLElement>(`[data-lean-add="${kind}"]`);
      target?.focus();
    });
  };

  const remove = (kind: LeanItemKind, item: { id: string; text: string }, index: number) => {
    const linked =
      kind === "option"
        ? lean.experiments.filter((e) => e.optionId === item.id).map((e) => e.id)
        : [];
    undoable({
      id: `adkar-lean-remove-${item.id}`,
      label: `Deleted the ${kind} “${short(item.text)}”`,
      apply: () => {
        lens.change((x) => withoutLeanItem(x, kind, item.id));
        lens.record(ADKAR_ACTIONS.LEAN_ITEM_REMOVED, { kind });
      },
      revert: () => lens.change((x) => withLeanItemBack(x, kind, item, index, linked)),
    });
    lens.announce(`Deleted the ${kind}`);
    focusAfter(kind, index);
  };

  const moveExperiment = (e: LeanChangeExperiment, stage: LeanChangeStage) => {
    if (e.stage === stage) return;
    const ok = lens.change((x) => withExperiment(x, e.id, { stage }, lens.today));
    if (!ok) return;
    lens.record(ADKAR_ACTIONS.EXPERIMENT_MOVED, { stage });
    lens.announce(`${short(e.text)}: ${LEAN_STAGE_LABEL[stage]}`);
  };

  /* ── Ask Amr ─────────────────────────────────────────────────────── */

  /** Add the suggestions at `items`; the indexes refused (full or already there) stay. */
  const accept = (items: readonly Suggestion[]): number[] => {
    let next = i;
    const added: { kind: LeanItemKind; id: string }[] = [];
    const refused: number[] = [];
    items.forEach((s, k) => {
      const problem = leanAddProblem(leanOf(next), s.kind, s.text);
      if (problem) {
        refused.push(k);
        // The first refusal says why; the others stay in the list.
        if (refused.length === 1) setNote(leanAddText(problem, s.kind));
        return;
      }
      const id = newId();
      next = withLeanItem(
        next,
        s.kind,
        { text: s.text, ...(s.kind === "experiment" && s.expect ? { expect: s.expect } : {}) },
        id,
        lens.today
      );
      added.push({ kind: s.kind, id });
    });
    if (added.length === 0) return refused;
    const ids = new Set(added.map((a) => a.id));
    const withAdded = (x: AdkarInitiative) =>
      added.reduce((acc, a) => {
        const item = listOf(leanOf(next), a.kind).find((y) => y.id === a.id);
        return item ? withLeanItemBack(acc, a.kind, item, Number.MAX_SAFE_INTEGER) : acc;
      }, x);
    // Too big to save: nothing was written, so no "Added" toast, and every
    // suggestion stays (the page says why).
    if (!lens.change(withAdded)) return items.map((_, k) => k);
    undoable({
      id: `adkar-lean-accept-${added[0].id}`,
      label: added.length === 1 ? "Added the suggestion" : `Added ${added.length} suggestions`,
      // Written just above, only once it went through.
      apply: () => {},
      revert: () =>
        lens.change((x) => {
          let out = x;
          for (const a of added) out = withoutLeanItem(out, a.kind, a.id);
          return out;
        }),
    });
    lens.record(ADKAR_ACTIONS.LEAN_ITEMS_DRAFTED, {
      source: drafted?.source ?? "fallback",
      count: ids.size,
    });
    if (refused.length === 0) setNote("");
    return refused;
  };

  const blocker = leanOptionsBlocker(i);
  const dots = optionDots(lean.options);

  return (
    <div ref={rootRef} className="space-y-5">
      <div ref={askRef} className="space-y-2">
        <AiButton
          task={adkarLeanOptionsTask}
          input={() => leanOptionsInputFor(i)}
          disabledReason={blocker}
          label="Ask Amr for options"
          fallbackLabel="Suggest without AI"
          onResult={(data, meta) => {
            setNote("");
            setDrafted({ items: data.items, source: meta.source });
          }}
        />
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{ADKAR_AI_SENDS}</p>
        )}
        {drafted &&
          (drafted.items.length > 0 ? (
            <AiSuggestions
              items={drafted.items}
              source={drafted.source}
              title="Options and experiments to try"
              acceptLabel="Add"
              render={(s) => ({
                title: `${s.kind === "option" ? "Option" : "Experiment"}: ${s.text}`,
                detail: [s.expect ? `Expect: ${s.expect}` : "", s.why ?? ""]
                  .filter(Boolean)
                  .join(" "),
              })}
              onAccept={(s) => accept([s]).length === 0}
              onAcceptAll={(items) => accept(items)}
              onDismiss={() => setDrafted(null)}
              returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
            />
          ) : (
            <p role="status" className="text-sm text-sub">
              Nothing new to suggest: the ideas are already in Options or Experiments.
            </p>
          ))}
        <p role="status" className={cn("text-sm", note ? "text-warning" : "sr-only")}>
          {note}
        </p>
      </div>

      <Section
        title="Insights"
        icon={<Lightbulb className="h-4 w-4 text-accent" aria-hidden="true" />}
        count={lean.insights.length}
        cap={LEAN_CAPS.insight.items}
      >
        {lean.insights.length === 0 ? (
          <p className="text-sm text-sub">What have you learned about how this change lands?</p>
        ) : (
          <ul className="space-y-1">
            {lean.insights.map((x, k) => (
              <li
                key={x.id}
                className="flex items-start gap-2 rounded-md border border-border bg-card px-3 py-2"
              >
                <p className="min-w-0 flex-1 break-words text-sm text-text">
                  {/* Its own direction: after Arabic words the day broke off from its month. */}
                  <bdi>{x.text}</bdi>
                  {x.on ? <span className="text-xs text-sub"> · {dayText(x.on)}</span> : null}
                </p>
                <IconButton
                  label={`Delete the insight “${short(x.text)}”`}
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  className="text-sub hover:text-danger"
                  data-lean-delete="insight"
                  onClick={() => remove("insight", x, k)}
                />
              </li>
            ))}
          </ul>
        )}
        <AddLeanForm kind="insight" lean={lean} onAdd={(f) => add("insight", f)} />
      </Section>

      <Section
        title="Options"
        icon={<Waypoints className="h-4 w-4 text-accent" aria-hidden="true" />}
        count={lean.options.length}
        cap={LEAN_CAPS.option.items}
      >
        {lean.options.length === 0 ? (
          <p className="text-sm text-sub">
            Which ways could the change go? Rate each one&apos;s value and cost from 1 to 5.
          </p>
        ) : (
          <div className="@container">
            <div className="grid gap-3 @3xl:grid-cols-[15rem_minmax(0,1fr)]">
              <OptionsMap dots={dots} className="mx-auto" />
              <ul className="space-y-2">
                {lean.options.map((o, k) => (
                  <li
                    key={o.id}
                    className="space-y-2 rounded-md border border-border bg-card p-3 @container"
                  >
                    <div className="flex items-start gap-2">
                      {dots.some((d) => d.id === o.id) ? (
                        <MapDot className="h-6 w-6 bg-accent">{k + 1}</MapDot>
                      ) : (
                        <InkCircle seed={k} tone="sub" decorative className="h-6 w-6 text-sub">
                          {k + 1}
                        </InkCircle>
                      )}
                      <p className="min-w-0 flex-1 break-words text-sm font-medium text-text">
                        {o.text}
                      </p>
                      <IconButton
                        label={`Delete the option “${short(o.text)}”`}
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        className="text-sub hover:text-danger"
                        data-lean-delete="option"
                        onClick={() => remove("option", o, k)}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
                      {(["value", "cost"] as const).map((key) => (
                        <ScalePicker
                          key={key}
                          label={key === "value" ? "Value" : "Cost"}
                          groupLabel={`${key === "value" ? "Value" : "Cost"} of “${short(o.text)}”`}
                          steps={SCALE}
                          value={o[key] ?? null}
                          size="sm"
                          onValueChange={(v) =>
                            lens.change((x) => withOptionScores(x, o.id, { [key]: v }))
                          }
                          onClear={() =>
                            lens.change((x) => withOptionScores(x, o.id, { [key]: null }))
                          }
                        />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <AddLeanForm kind="option" lean={lean} onAdd={(f) => add("option", f)} />
      </Section>

      <Section
        title="Experiments"
        icon={<ListChecks className="h-4 w-4 text-accent" aria-hidden="true" />}
        count={lean.experiments.length}
        cap={LEAN_CAPS.experiment.items}
      >
        {lean.experiments.length === 0 ? (
          <p className="text-sm text-sub">
            Small tries move from Getting ready to Trying it, Looking back and Done.
          </p>
        ) : (
          <ul className="space-y-2">
            {lean.experiments.map((e, k) => {
              const name = short(e.text);
              const overdue = isOverdue(e, lens.today);
              const option = lean.options.find((o) => o.id === e.optionId);
              return (
                <li key={e.id} className="space-y-2 rounded-md border border-border bg-card p-3">
                  <div className="flex items-start gap-2">
                    <InkArt
                      drawing={EXPERIMENT_ART[e.stage]}
                      still
                      rich
                      className="-ml-1 h-11 w-11 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium text-text">{e.text}</p>
                      {e.expect && (
                        <p className="break-words text-xs text-sub">Expect: {e.expect}</p>
                      )}
                      {option && (
                        <p className="break-words text-xs text-sub">Tries: {option.text}</p>
                      )}
                    </div>
                    <IconButton
                      label={`Delete the experiment “${name}”`}
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      className="text-sub hover:text-danger"
                      data-lean-delete="experiment"
                      onClick={() => remove("experiment", e, k)}
                    />
                  </div>
                  {overdue && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Past its look-back day ({dayText(e.reviewOn)})
                    </p>
                  )}
                  <ToggleGroup
                    label={`Stage of “${name}”`}
                    size="sm"
                    options={STAGE_OPTIONS}
                    value={e.stage}
                    onValueChange={(s) => moveExperiment(e, s)}
                  />
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span aria-hidden="true" className="text-xs text-sub">
                        Look back on
                      </span>
                      <DayInput
                        label={`Look back on “${name}”`}
                        value={e.reviewOn ?? ""}
                        validate={(day) => (!day || cleanDay(day) ? null : "Pick a real day.")}
                        onCommit={(day) =>
                          lens.change((x) =>
                            withExperiment(x, e.id, { reviewOn: day || null }, lens.today)
                          )
                        }
                        inputClassName="h-9 w-40"
                      />
                    </div>
                    <NoteInput
                      className="flex-1 basis-56"
                      label={`What we learned from “${name}”`}
                      visibleLabel="What we learned"
                      value={e.learned ?? ""}
                      max={ADKAR_ADD_MAX.note}
                      placeholder="e.g. Rollbacks got faster"
                      onCommit={(learned) =>
                        lens.change((x) =>
                          withExperiment(x, e.id, { learned: learned || null }, lens.today)
                        )
                      }
                    />
                  </div>
                  {(e.stage === "review" || e.stage === "done") && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span aria-hidden="true" className="text-xs text-sub">
                        Decision
                      </span>
                      <ToggleGroup<LeanChangeDecision>
                        label={`Decision on “${name}”`}
                        size="sm"
                        options={DECISION_OPTIONS}
                        value={e.decision ?? null}
                        onValueChange={(d) =>
                          lens.change((x) => withExperiment(x, e.id, { decision: d }, lens.today))
                        }
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <AddLeanForm kind="experiment" lean={lean} onAdd={(f) => add("experiment", f)} />
      </Section>

      <p className="text-xs text-sub">
        {LEAN_CREDIT.text}{" "}
        <a
          href={LEAN_CREDIT.href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-text"
        >
          About Lean Change
        </a>
      </p>
    </div>
  );
}

/** The stored list a kind's items go in. */
function listOf(lean: AdkarLeanChange, kind: LeanItemKind): readonly { id: string }[] {
  return kind === "insight" ? lean.insights : kind === "option" ? lean.options : lean.experiments;
}
