"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import type { AiSource } from "@/lib/ai/task-types";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { LINEUP_END_MAX, STATEMENT_MAX } from "@/lib/icebreaker/decks";
import {
  ICEBREAKER_GAME_LIMITS,
  normalizeIcebreakerGames,
  planAddLines,
  withoutLines,
  type IcebreakerGamesState,
  type IcebreakerLineup,
  type IcebreakerStatement,
  type SkipReason,
} from "@/lib/icebreaker/games-state";
import {
  hydrateIcebreakerGames,
  readIcebreakerGames,
  updateIcebreakerGames,
  useIcebreakerGames,
} from "@/lib/icebreaker/games-store";
import {
  lineupPrompt,
  validateLineup,
  validateStatement,
  type LineupDraft,
} from "@/lib/icebreaker/rounds";
import { undoable } from "@/lib/utils/undoable";
import { AskAmrPairs, type PairAddResult } from "./ask-amr-pairs";
import { SavedLine } from "./parts";

/** The team's game lists, read clean (rehydrated on first use). */
export function useGameLists(): IcebreakerGamesState {
  useEffect(() => {
    void hydrateIcebreakerGames();
  }, []);
  const lineups = useIcebreakerGames((s) => s.lineups);
  const statements = useIcebreakerGames((s) => s.statements);
  const bingoLists = useIcebreakerGames((s) => s.bingoLists);
  const drawWords = useIcebreakerGames((s) => s.drawWords);
  const escapeResults = useIcebreakerGames((s) => s.escapeResults);
  return useMemo(
    () => normalizeIcebreakerGames({ lineups, statements, bingoLists, drawWords, escapeResults }),
    [lineups, statements, bingoLists, drawWords, escapeResults]
  );
}

/** Why a suggested line-up stayed out, in a sentence. */
const SKIPPED_TEXT: Readonly<Record<SkipReason, string>> = {
  empty: "Write both ends.",
  "too long": `Keep each end to ${LINEUP_END_MAX} characters.`,
  "same ends": "Make the two ends different.",
  "already in the list": "That line-up is already in Our line-ups.",
  full: "Our line-ups is full. Remove one first.",
};

/** Put a removed row back where it was, unless it's back already. */
function restoreRow<T extends { id: string }>(rows: readonly T[], row: T, index: number): T[] {
  if (rows.some((r) => r.id === row.id)) return [...rows];
  const next = [...rows];
  next.splice(Math.min(index, next.length), 0, row);
  return next;
}

/**
 * The team's own Team Spectrum lists: line-ups (with Ask Amr, or the
 * built-in ones without AI) and statements (typed only). Each add goes
 * through the games store's planner, each remove offers Undo.
 */
export function SpectrumLists() {
  const lists = useGameLists();
  const { log } = useHistoryLogger("icebreaker");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ list: string; text: string } | null>(null);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    rootRef.current?.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
  }, [focusKey]);

  const addLineups = (pairs: LineupDraft[], via: AiSource | "typed"): PairAddResult => {
    const plan = planAddLines(readIcebreakerGames(), "lineup", pairs);
    if ("refused" in plan) {
      return { added: 0, refused: pairs.map((_, i) => i), reason: plan.refused };
    }
    updateIcebreakerGames(() => plan.next);
    log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "lineup", count: plan.added, via });
    if (via !== "typed") {
      undoable({
        label: `Added ${plan.added === 1 ? "a line-up" : `${plan.added} line-ups`} to Our line-ups`,
        id: "ib-lineup-add",
        apply: () => {},
        revert: () => updateIcebreakerGames((s) => withoutLines(s, "lineup", plan.ids)),
      });
    }
    // The suggestions the plan skipped stay in the list, with why.
    const skippedKeys = new Set(plan.skipped.map((s) => s.line));
    const refused = pairs
      .map((p, i) => (skippedKeys.has(`${p.a} / ${p.b}`) ? i : -1))
      .filter((i) => i >= 0);
    return {
      added: plan.added,
      refused,
      reason: plan.skipped[0] ? SKIPPED_TEXT[plan.skipped[0].why] : undefined,
    };
  };

  const removeLineup = (row: IcebreakerLineup) => {
    const index = lists.lineups.findIndex((x) => x.id === row.id);
    const after = lists.lineups[index + 1] ?? lists.lineups[index - 1];
    undoable({
      label: `Removed “${lineupPrompt(row.a, row.b)}” from Our line-ups`,
      id: `ib-lineup-remove-${row.id}`,
      apply: () => updateIcebreakerGames((s) => withoutLines(s, "lineup", [row.id])),
      revert: () =>
        updateIcebreakerGames((s) => ({ ...s, lineups: restoreRow(s.lineups, row, index) })),
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "lineup", count: 1 });
    setFocusKey(after ? `remove-${after.id}` : "add-lineup");
  };

  const removeStatement = (row: IcebreakerStatement) => {
    const index = lists.statements.findIndex((x) => x.id === row.id);
    const after = lists.statements[index + 1] ?? lists.statements[index - 1];
    undoable({
      label: `Removed “${row.text}” from Our statements`,
      id: `ib-statement-remove-${row.id}`,
      apply: () => updateIcebreakerGames((s) => withoutLines(s, "statement", [row.id])),
      revert: () =>
        updateIcebreakerGames((s) => ({ ...s, statements: restoreRow(s.statements, row, index) })),
    });
    log(ICEBREAKER_ACTIONS.DECK_LINES_REMOVED, { list: "statement", count: 1 });
    setFocusKey(after ? `remove-${after.id}` : "add-statement");
  };

  // A line the list refuses (full, too big to save) stays in the boxes.
  const lineupForm = useItemForm<LineupDraft, LineupDraft, keyof LineupDraft>({
    initial: { a: "", b: "" },
    validate: (d) => validateLineup(d, lists.lineups),
    resetOnSave: false,
    onSave: (v) => {
      const r = addLineups([v], "typed");
      setRefusal(r.added === 0 && r.reason ? { list: "lineup", text: r.reason } : null);
      if (r.added > 0) lineupForm.reset();
    },
  });

  const statementForm = useItemForm<{ text: string }, { text: string }, "text">({
    initial: { text: "" },
    validate: (d) => validateStatement(d, lists.statements),
    resetOnSave: false,
    onSave: (v) => {
      const plan = planAddLines(readIcebreakerGames(), "statement", [v.text]);
      if ("refused" in plan) {
        setRefusal({ list: "statement", text: plan.refused });
        return;
      }
      setRefusal(null);
      updateIcebreakerGames(() => plan.next);
      log(ICEBREAKER_ACTIONS.DECK_LINES_ADDED, { list: "statement", count: 1, via: "typed" });
      statementForm.reset();
    },
  });

  return (
    <section aria-labelledby="ib-spectrum-lists" className="space-y-5" ref={rootRef}>
      <div className="space-y-1">
        <h3 id="ib-spectrum-lists" className="text-base font-semibold text-text">
          Your line-ups and statements
        </h3>
        <SavedLine />
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-text">
          Our line-ups ({lists.lineups.length} of {ICEBREAKER_GAME_LIMITS.lineups})
        </h4>
        {lists.lineups.length === 0 ? (
          <p className="text-sm text-sub">
            None yet. Add your own to play beside the built-in line-ups.
          </p>
        ) : (
          <ul className="space-y-1.5" aria-label="Our line-ups">
            {lists.lineups.map((row) => (
              <li
                key={row.id}
                className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1 break-words text-sm text-text">
                  {lineupPrompt(row.a, row.b)}
                </span>
                <IconButton
                  label={`Remove “${lineupPrompt(row.a, row.b)}”`}
                  icon={<Trash2 className="h-4 w-4" />}
                  data-focus-key={`remove-${row.id}`}
                  onClick={() => removeLineup(row)}
                />
              </li>
            ))}
          </ul>
        )}
        <ItemForm
          form={lineupForm}
          submitLabel="Add line-up"
          submitIcon={<Plus aria-hidden="true" />}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="One end" error={lineupForm.errors.a} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  value={lineupForm.draft.a}
                  maxLength={LINEUP_END_MAX}
                  placeholder="e.g. Early bird"
                  data-focus-key="add-lineup"
                  onChange={(e) => lineupForm.update({ a: e.target.value })}
                />
              )}
            </Field>
            <Field label="The other end" error={lineupForm.errors.b} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  value={lineupForm.draft.b}
                  maxLength={LINEUP_END_MAX}
                  placeholder="e.g. Night owl"
                  onChange={(e) => lineupForm.update({ b: e.target.value })}
                />
              )}
            </Field>
          </div>
        </ItemForm>
        {refusal?.list === "lineup" && <p className="text-sm text-danger">{refusal.text}</p>}
        <AskAmrPairs
          kind="lineup"
          list={lists.lineups}
          listName="Our line-ups"
          onAdd={(pairs, via) => addLineups(pairs, via)}
        />
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-text">
          Our statements ({lists.statements.length} of {ICEBREAKER_GAME_LIMITS.statements})
        </h4>
        {lists.statements.length === 0 ? (
          <p className="text-sm text-sub">
            None yet. Add your own to play beside the built-in statements.
          </p>
        ) : (
          <ul className="space-y-1.5" aria-label="Our statements">
            {lists.statements.map((row) => (
              <li
                key={row.id}
                className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1 break-words text-sm text-text">{row.text}</span>
                <IconButton
                  label={`Remove “${row.text}”`}
                  icon={<Trash2 className="h-4 w-4" />}
                  data-focus-key={`remove-${row.id}`}
                  onClick={() => removeStatement(row)}
                />
              </li>
            ))}
          </ul>
        )}
        <ItemForm
          form={statementForm}
          submitLabel="Add statement"
          submitIcon={<Plus aria-hidden="true" />}
        >
          <Field label="Statement" error={statementForm.errors.text}>
            {(props) => (
              <Input
                {...props}
                value={statementForm.draft.text}
                maxLength={STATEMENT_MAX}
                placeholder="e.g. Every meeting needs an agenda."
                data-focus-key="add-statement"
                onChange={(e) => statementForm.update({ text: e.target.value })}
              />
            )}
          </Field>
        </ItemForm>
        {refusal?.list === "statement" && <p className="text-sm text-danger">{refusal.text}</p>}
      </div>
    </section>
  );
}
