"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { Check, Plus, Trash2 } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import type { AiSource } from "@/lib/ai/task-types";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RATHER_SIDE_MAX } from "@/lib/icebreaker/decks";
import { pairOf, ratherItem, validateRatherPair, type PairDraft } from "@/lib/icebreaker/rounds";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { readQuizBanks } from "@/lib/quiz/bank";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ENTITY_ROW_MAX_BYTES, type QuizBank, type QuizItem } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { undoable } from "@/lib/utils/undoable";
import { AskAmrPairs, type PairAddResult } from "./ask-amr-pairs";
import { SavedLine } from "./parts";

/** The first pair list's title, made by the first Add pair. */
export const FIRST_PAIR_LIST = "Our pairs";

const LIST_FULL = `This list holds ${QUIZ_CAPS.bankItems} pairs, its most. Remove one first.`;
const TOO_BIG = "This list is too big to save another pair. Remove a pair first.";

/** The team's Would You Rather pair lists: quiz banks with toolId "icebreaker". */
export function useIcebreakerBanks(): QuizBank[] {
  const raw = useWorkspaceStore((s) => s.quizBanks);
  return useMemo(() => readQuizBanks(raw ?? [], "icebreaker"), [raw]);
}

/** The stored bank, read fresh (an Undo runs after other writes). */
function bankNow(id: string): QuizBank | undefined {
  return readQuizBanks(useWorkspaceStore.getState().quizBanks ?? [], "icebreaker").find(
    (b) => b.id === id
  );
}

function saveBank(bank: QuizBank, questions: QuizItem[]): string | null {
  const next: QuizBank = { ...bank, questions, updatedAt: new Date().toISOString() };
  if (jsonBytes(next) > ENTITY_ROW_MAX_BYTES) return TOO_BIG;
  useWorkspaceStore.getState().upsertQuizBank(next);
  return null;
}

function newBank(): QuizBank {
  const now = new Date().toISOString();
  return {
    id: `quiz_${nanoid(8)}`,
    toolId: "icebreaker",
    title: FIRST_PAIR_LIST,
    questions: [],
    defaultSeconds: 20,
    board: "never",
    createdAt: now,
    updatedAt: now,
  };
}

const pairText = (q: QuizItem) => {
  const p = pairOf(q);
  return p ? `${p.a} or ${p.b}` : q.prompt;
};

/**
 * The team's Would You Rather pairs, by list: add one (the first Add pair
 * makes "Our pairs"), remove one with Undo, mark Amr's as checked, and ask
 * Amr (or the built-in pairs) for more on a theme. Pairs typed here play at
 * once; added from a suggestion they are stored as checked (a poll has no
 * answer to get wrong, and the person read the pair before Add); pairs
 * Amr writes through workspace.quiz_bank wait for Mark as checked.
 */
export function PairLists() {
  const banks = useIcebreakerBanks();
  const { log } = useHistoryLogger("icebreaker");
  const [targetId, setTargetId] = useState<string | null>(null);
  const target = banks.find((b) => b.id === targetId) ?? banks[0] ?? null;
  const [refusal, setRefusal] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Focus after a remove or a check: the control that took the place of the
  // one pressed, so focus never falls back to the page.
  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    const el =
      rootRef.current?.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`) ??
      rootRef.current?.querySelector<HTMLElement>("[data-pair-first-field] input");
    el?.focus();
  }, [focusKey]);

  /** Add pairs to the target list (made when there is none); returns what went in. */
  const addPairs = (pairs: PairDraft[], via: AiSource | "typed"): PairAddResult => {
    // Read fresh: a second add in the same moment goes to the list the first made.
    const bank =
      (target && bankNow(target.id)) ??
      readQuizBanks(useWorkspaceStore.getState().quizBanks ?? [], "icebreaker")[0] ??
      newBank();
    const questions = [...bank.questions];
    const refused: number[] = [];
    let reason: string | undefined;
    const ids: string[] = [];
    pairs.forEach((p, i) => {
      const check = validateRatherPair(p, questions);
      if (!check.ok) {
        refused.push(i);
        reason ??= check.errors.b ?? check.errors.a;
        return;
      }
      if (questions.length >= QUIZ_CAPS.bankItems) {
        refused.push(i);
        reason ??= LIST_FULL;
        return;
      }
      // Suggest without AI gives built-in pairs: stored as copies of the
      // built-in set ("bank"), never as AI-drafted.
      const item = ratherItem(
        check.values.a,
        check.values.b,
        via === "typed" ? {} : { checked: true, source: via === "fallback" ? "bank" : "ai" }
      );
      questions.push(item);
      ids.push(item.id);
    });
    if (ids.length === 0) return { added: 0, refused, reason };
    const tooBig = saveBank(bank, questions);
    if (tooBig) return { added: 0, refused: pairs.map((_, i) => i), reason: tooBig };
    if (!target) setTargetId(bank.id);
    log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "rather", count: ids.length, via });
    if (via !== "typed") {
      // Already added: the toast only offers to take them out again.
      undoable({
        label: `Added ${ids.length === 1 ? "a pair" : `${ids.length} pairs`} to ${bank.title}`,
        id: `ib-pair-add-${bank.id}`,
        apply: () => {},
        revert: () => {
          const now = bankNow(bank.id);
          if (now)
            saveBank(
              now,
              now.questions.filter((q) => !ids.includes(q.id))
            );
        },
      });
    }
    return { added: ids.length, refused, reason };
  };

  const removePair = (bank: QuizBank, q: QuizItem) => {
    const index = bank.questions.findIndex((x) => x.id === q.id);
    const after = bank.questions[index + 1] ?? bank.questions[index - 1];
    undoable({
      label: `Removed “${pairText(q)}” from ${bank.title}`,
      id: `ib-pair-remove-${q.id}`,
      apply: () => {
        const now = bankNow(bank.id);
        if (now)
          saveBank(
            now,
            now.questions.filter((x) => x.id !== q.id)
          );
      },
      revert: () => {
        const now = bankNow(bank.id);
        if (!now || now.questions.some((x) => x.id === q.id)) return;
        const questions = [...now.questions];
        questions.splice(Math.min(index, questions.length), 0, q);
        saveBank(now, questions);
      },
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "rather", count: 1 });
    setFocusKey(after ? `remove-${after.id}` : "add");
  };

  const markChecked = (bank: QuizBank, q: QuizItem) => {
    const now = bankNow(bank.id);
    if (!now) return;
    saveBank(
      now,
      now.questions.map((x) => (x.id === q.id ? { ...x, checked: true } : x))
    );
    setFocusKey(`remove-${q.id}`);
  };

  const form = useItemForm<PairDraft, PairDraft, keyof PairDraft>({
    initial: { a: "", b: "" },
    validate: (d) => validateRatherPair(d, target?.questions ?? []),
    // A pair the list refuses (full, too big to save) stays in the boxes.
    resetOnSave: false,
    onSave: (v) => {
      const r = addPairs([v], "typed");
      setRefusal(r.added === 0 ? (r.reason ?? null) : null);
      if (r.added > 0) form.reset();
    },
  });

  const allPairs = target ? target.questions.map(pairOf).filter((p) => p !== null) : [];

  return (
    <section aria-labelledby="ib-pairs-heading" className="space-y-4" ref={rootRef}>
      <div className="space-y-1">
        <h3 id="ib-pairs-heading" className="text-base font-semibold text-text">
          Your pairs
        </h3>
        <SavedLine />
      </div>

      {banks.length === 0 ? (
        <p className="text-sm text-sub">
          No pairs of your own yet. Add one below, or ask for some on a theme: the first goes into{" "}
          {FIRST_PAIR_LIST}.
        </p>
      ) : (
        banks.map((bank) => (
          <div key={bank.id} className="space-y-2">
            <h4 className="text-sm font-semibold text-text">
              {bank.title} ({bank.questions.length})
            </h4>
            {bank.questions.length === 0 ? (
              <p className="text-sm text-sub">No pairs in this list yet.</p>
            ) : (
              <ul className="space-y-1.5" aria-label={`${bank.title}: pairs`}>
                {bank.questions.map((q) => (
                  <li
                    key={q.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5"
                  >
                    <span className="min-w-0 flex-1 basis-48 break-words text-sm text-text">
                      {pairText(q)}
                    </span>
                    {q.checked === false && (
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-xs text-warning">
                          Added by Amr: check before playing
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="gap-1"
                          aria-label={`Mark “${pairText(q)}” as checked`}
                          onClick={() => markChecked(bank, q)}
                        >
                          <Check aria-hidden="true" />
                          Mark as checked
                        </Button>
                      </span>
                    )}
                    <IconButton
                      label={`Remove “${pairText(q)}”`}
                      icon={<Trash2 className="h-4 w-4" />}
                      variant="ghost"
                      data-focus-key={`remove-${q.id}`}
                      onClick={() => removePair(bank, q)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}

      {banks.length > 1 && target && (
        <ToggleGroup
          label="Add to"
          size="sm"
          value={target.id}
          onValueChange={setTargetId}
          options={banks.map((b) => ({ value: b.id, label: b.title }))}
        />
      )}

      <ItemForm form={form} submitLabel="Add pair" submitIcon={<Plus aria-hidden="true" />}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0" data-pair-first-field>
            <Field label="First choice" error={form.errors.a}>
              {(props) => (
                <Input
                  {...props}
                  value={form.draft.a}
                  maxLength={RATHER_SIDE_MAX}
                  placeholder="e.g. work from a café"
                  data-focus-key="add"
                  onChange={(e) => form.update({ a: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="min-w-0">
            <Field label="Second choice" error={form.errors.b}>
              {(props) => (
                <Input
                  {...props}
                  value={form.draft.b}
                  maxLength={RATHER_SIDE_MAX}
                  placeholder="e.g. work from a cabin"
                  onChange={(e) => form.update({ b: e.target.value })}
                />
              )}
            </Field>
          </div>
        </div>
      </ItemForm>
      {refusal && <p className="text-sm text-danger">{refusal}</p>}

      <AskAmrPairs
        kind="rather"
        list={allPairs}
        listName={target?.title ?? FIRST_PAIR_LIST}
        onAdd={(pairs, via) => addPairs(pairs, via)}
      />
    </section>
  );
}
