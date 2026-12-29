"use client";

/**
 * One practice plan: its setup, the practice talk (practice-run), and the
 * takeaways kept from debriefs or typed as notes, each deletable with Undo.
 * Takeaways are what the plan keeps; the talk never is. Every change goes
 * through the tab's `write`, which refuses a row too big to save.
 */

import { useId, useRef, useState } from "react";
import { Drama, NotebookPen, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import type { AiSource } from "@/lib/ai/task-types";
import { COACHING_TOO_BIG, dayLabel, fitsRow, localStampDay } from "@/lib/coaching/model";
import {
  TAKEAWAYS_FULL,
  TAKEAWAY_LABELS,
  addTakeaways,
  withTakeawayBack,
  withoutTakeaways,
} from "@/lib/coaching/practice";
import { PRACTICE_STANCE_INFO, PUSH_INFO } from "@/lib/coaching/scenes";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { TAKEAWAY_ART, sceneArt } from "@/lib/ink/drawings/options/coaching-studio-practice";
import {
  COACHING_MAX,
  TAKEAWAY_KINDS,
  type PracticePlan,
  type PracticeTakeaway,
} from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { undoable } from "@/lib/utils/undoable";
import type { RecordHandle } from "./coaching-handle";
import { PracticeRun, type OfferedTakeaway } from "./practice-run";
import { countOf } from "./talk-parts";

/** The notes form: one line of your own. */
function validateNote(d: { text: string }): Validation<{ text: string }, "text"> {
  const text = d.text.replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, errors: { text: "Write the note first." } };
  if (text.length > COACHING_MAX.takeaway) {
    return { ok: false, errors: { text: `Keep a note to ${COACHING_MAX.takeaway} characters.` } };
  }
  return { ok: true, values: { text } };
}

function Setup({ plan: p }: { plan: PracticePlan }) {
  const rows: [string, string][] = [
    ["Who", p.who],
    ["What it's about", p.about],
    ["What you want", p.want],
    ...(p.worry ? ([["What you're worried about", p.worry]] as [string, string][]) : []),
    [
      "How they may react",
      `${PRACTICE_STANCE_INFO[p.stance].label}: ${PRACTICE_STANCE_INFO[p.stance].meaning.toLowerCase()}`,
    ],
    [
      "How hard they push",
      `${PUSH_INFO[p.push].label}: ${PUSH_INFO[p.push].meaning.toLowerCase()}`,
    ],
  ];
  const last = p.lastPractisedAt ? dayLabel(localStampDay(p.lastPractisedAt)) : "";
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface/40 p-3 @container">
      <div className="flex min-w-0 flex-col gap-3 @lg:flex-row">
        <InkArt drawing={sceneArt(p.scene)} still rich className="h-20 w-20 shrink-0" />
        <dl className="grid min-w-0 flex-1 gap-x-4 gap-y-1.5 text-sm @lg:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-sub">{k}</dt>
              <dd className="min-w-0 whitespace-pre-wrap break-words text-text">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-xs text-sub">
        {p.practices === 0
          ? "Not practised yet."
          : `Practised ${countOf(p.practices, "time")}${last ? `, last on ${last}` : ""}.`}
      </p>
    </div>
  );
}

export function PracticeView({
  handle,
  onRemove,
}: {
  handle: RecordHandle<PracticePlan>;
  onRemove: () => void;
}) {
  const { record: p, read, write, log } = handle;
  const announce = useAnnounce();
  const [note, setNote] = useState<string | null>(null);
  const runId = useId();
  const keptId = useId();
  const keptHeading = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  /**
   * Add debrief points or a note to the takeaways, one by one, with Undo.
   * What comes back: the indexes refused (no room, or too big to save), and
   * how many went in. A point the takeaways already hold is neither: it
   * leaves the debrief, and nothing is written for it.
   */
  const keep = (
    items: readonly OfferedTakeaway[],
    source: AiSource | "typed"
  ): { refused: number[]; added: number } => {
    const cur = read();
    if (!cur) return { refused: items.map((_, i) => i), added: 0 };
    const now = new Date().toISOString();
    let plan = cur;
    const added: string[] = [];
    const refused: number[] = [];
    let held = 0;
    items.forEach((item, i) => {
      const r = addTakeaways(plan, [item], now);
      if (r.skipped > 0) refused.push(i);
      held += r.held;
      if (r.plan) {
        plan = r.plan;
        added.push(...r.added);
      }
    });
    setNote(
      refused.length > 0
        ? TAKEAWAYS_FULL
        : held > 0 && added.length === 0
          ? source === "typed"
            ? "You already have that note."
            : held === 1
              ? "That point is in your takeaways already."
              : "Those points are in your takeaways already."
          : null
    );
    if (added.length === 0) return { refused, added: 0 };
    if (!fitsRow(plan)) {
      setNote(COACHING_TOO_BIG);
      return { refused: items.map((_, i) => i), added: 0 };
    }
    const next = plan;
    undoable({
      // A note and a debrief keep are two actions: their toasts never merge.
      id: `coaching-practice-${source === "typed" ? "note" : "debrief"}-${p.id}`,
      label: source === "typed" ? "Added the note" : `Kept ${countOf(added.length, "takeaway")}`,
      kind: "success",
      apply: () => {
        const w = write(() => next);
        if (!w.ok) {
          setNote(w.message);
          return;
        }
        if (source !== "typed") {
          log(COACHING_STUDIO_ACTIONS.DEBRIEF_KEPT, {
            planId: p.id,
            count: added.length,
            source,
          });
        }
      },
      revert: () => {
        write((c, at) => withoutTakeaways(c, added, at));
      },
    });
    return { refused, added: added.length };
  };

  const noteForm = useItemForm<{ text: string }, { text: string }, "text">({
    initial: { text: "" },
    validate: validateNote,
    resetOnSave: false,
    onSave: ({ text }) => {
      // Only a note that went in clears the form and says so.
      if (keep([{ kind: "note", text }], "typed").added > 0) {
        noteForm.reset();
        announce("Added the note.");
      }
    },
  });

  const removeTakeaway = (t: PracticeTakeaway) => {
    const at = p.takeaways.findIndex((x) => x.id === t.id);
    const after = p.takeaways[at + 1] ?? p.takeaways[at - 1];
    undoable({
      id: `coaching-takeaway-removed-${t.id}`,
      label: "Deleted the takeaway",
      apply: () => {
        write((c, now) => withoutTakeaways(c, [t.id], now));
      },
      revert: () => {
        write((c, now) => withTakeawayBack(c, t, at, now));
      },
    });
    // Focus the next takeaway's Delete, or the list's heading once it empties.
    requestAnimationFrame(() => {
      const next = after
        ? listRef.current?.querySelector<HTMLElement>(`[data-takeaway="${after.id}"] button`)
        : null;
      (next ?? keptHeading.current)?.focus();
    });
  };

  return (
    <div className="space-y-4">
      <Setup plan={p} />

      <section
        aria-labelledby={runId}
        className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4"
      >
        <h3 id={runId} className="flex items-center gap-2 font-display text-base text-text">
          <Drama className="h-4 w-4 text-accent" aria-hidden="true" />
          The practice
        </h3>
        <PracticeRun handle={handle} onKeep={(items, source) => keep(items, source).refused} />
      </section>

      <section aria-labelledby={keptId} className="min-w-0 space-y-3">
        <h3
          id={keptId}
          ref={keptHeading}
          tabIndex={-1}
          className="flex items-center gap-2 rounded-sm font-display text-base text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <NotebookPen className="h-4 w-4 text-accent" aria-hidden="true" />
          Takeaways
        </h3>
        <div ref={listRef} className="space-y-3">
          {p.takeaways.length === 0 ? (
            <p className="text-sm text-sub">
              No takeaways yet. Add points from a debrief, or a note of your own below.
            </p>
          ) : (
            TAKEAWAY_KINDS.map((kind) => {
              const items = p.takeaways.filter((t) => t.kind === kind);
              if (items.length === 0) return null;
              return (
                <div key={kind} className="space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-sub">
                    <InkArt drawing={TAKEAWAY_ART[kind]} still className="h-5 w-5 shrink-0" />
                    {TAKEAWAY_LABELS[kind]}
                  </p>
                  <ul aria-label={TAKEAWAY_LABELS[kind]} className="space-y-1">
                    {items.map((t) => (
                      <li
                        key={t.id}
                        data-takeaway={t.id}
                        className="flex min-w-0 items-start gap-1 rounded-md border border-border bg-card px-2.5 py-1"
                      >
                        <span className="min-w-0 flex-1 break-words py-1.5 text-sm text-text">
                          {t.text}
                        </span>
                        <IconButton
                          label={`Delete takeaway: ${t.text.slice(0, 60)}`}
                          icon={<Trash2 className="h-4 w-4" />}
                          variant="ghost"
                          onClick={() => removeTakeaway(t)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </div>
        <ItemForm
          form={noteForm}
          submitLabel="Add note"
          submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          className="space-y-2"
        >
          <Field label="A note of your own" error={noteForm.errors.text}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={noteForm.draft.text}
                maxLength={COACHING_MAX.takeaway}
                onChange={(e) => noteForm.update({ text: e.target.value })}
                placeholder="e.g. Start with the Sprint Goal"
              />
            )}
          </Field>
        </ItemForm>
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </section>

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 text-danger hover:text-danger"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete this practice
        </Button>
      </div>
    </div>
  );
}
