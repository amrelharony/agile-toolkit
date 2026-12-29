"use client";

/**
 * Merit Money's paper slips, typed on one screen. Two ways in:
 *
 *  - "Paper slips": type one slip, a whole number per person, and click Add
 *    slip. It is added to the totals through the vote kit's own
 *    `addAllocation` (every slip gives out the whole amount) and the boxes
 *    clear. "Undo last slip" keeps only the totals before it.
 *  - "Totals only": the slips were added up on paper; type each person's
 *    total and how many slips there were (`foldAllocationTotals`).
 *
 * Show totals shows them from 3 slips (`revealAllocation`), in name order.
 * The kit can't reuse the vote kit's FacilitatorAllocation (its tool must
 * be an allocation room tool, and the kit has no allocation round), so this
 * is small, and all of its counting is the shared pure functions. Nothing
 * per slip is kept, and nothing is saved.
 */

import { useId, useRef, useState, type FormEvent } from "react";
import { Calculator, Plus, Undo2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Tally } from "@/components/ink/tally";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  MERIT_MIN_SLIPS,
  meritSheet,
  slipsText,
  emptyMeritTally,
} from "@/lib/management-kit/merit";
import type { MeritMode, MeritState } from "@/lib/management-kit/merit-state";
import {
  addAllocation,
  allocationAmount,
  allocationDraftProblem,
  foldAllocationTotals,
  type AllocationDraft,
} from "@/lib/realtime/vote-room/allocation";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { MERIT_SLIPS_NOTE } from "@/lib/site/management-kit-disclosure";
import { focusPastDisabled, focusSoon } from "@/lib/utils/focus-soon";
import { focusFirstInvalid, unreadableInputs } from "@/lib/utils/form";
import { undoNote } from "@/lib/utils/undo-note";
import { undoable } from "@/lib/utils/undoable";

const WHOLE = /^\d+$/;
const NOT_WHOLE = "Enter a whole number, 0 or more.";

/** Blank is 0, digits are the number, anything else is null. */
const readBox = (raw: string | undefined): number | null => {
  const t = (raw ?? "").trim();
  if (t === "") return 0;
  return WHOLE.test(t) ? Number(t) : null;
};

/** Focus one of the round's three screens as it takes the place of the one before it. */
export const focusMerit = (selector: string) =>
  focusSoon(() => document.querySelector<HTMLElement>(selector));

export function MeritSlips({
  state,
  latest,
  onChange,
}: {
  state: MeritState;
  /** The state as it is now, for an Undo pressed once this screen has gone. */
  latest: { readonly current: MeritState };
  onChange: (update: (s: MeritState) => MeritState) => void;
}) {
  const round = state.round;
  const announce = useAnnounce();
  const modeId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [boxes, setBoxes] = useState<Record<string, string>>({});
  const [slips, setSlips] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  if (!round) return null;
  const sheet = meritSheet(round);
  const money = (n: number) => allocationAmount(n, round.unit);
  const tally = state.tally ?? emptyMeritTally(round);
  const mode = state.mode;

  const clear = () => {
    setBoxes({});
    setSlips("");
    setErrors({});
    setFormError(null);
  };

  const focusLater = () => setTimeout(() => focusFirstInvalid(formRef.current), 0);

  /** The boxes as whole amounts, or null after marking the ones that aren't. */
  const readBoxes = (): number[] | null => {
    const next: Record<string, string> = {};
    // Text the browser can't read ("5-") comes as a blank, which counts as 0.
    const unread = new Set(unreadableInputs(formRef.current).map((el) => el.name));
    const amounts = sheet.items.map((item) => {
      const n = readBox(boxes[item.id]);
      if (n === null || unread.has(item.id)) next[item.id] = NOT_WHOLE;
      return n ?? 0;
    });
    setErrors(next);
    if (Object.keys(next).length > 0) {
      setFormError(null);
      focusLater();
      return null;
    }
    return amounts;
  };

  const setMode = (next: MeritMode) => {
    if (next === mode) return;
    clear();
    const drop = () =>
      onChange((s) => ({ ...s, mode: next, tally: null, previous: null, shown: false }));
    const typed = [...Object.values(boxes), slips].some((v) => v.trim());
    if (tally.ballots === 0 && !typed) {
      drop();
      return;
    }
    // The slips are typed one by one: a look at the other way in must not lose them.
    undoable({
      id: "mk-merit-mode",
      label:
        tally.ballots > 0
          ? `Cleared the ${slipsText(tally.ballots)} counted so far`
          : "Cleared the amounts typed",
      apply: drop,
      revert: () => {
        const now = latest.current;
        if (now.round !== round) {
          undoNote("Not undone: the round was started over since.");
          return;
        }
        if ((now.tally?.ballots ?? 0) > 0) {
          undoNote("Not undone: slips have been counted since.");
          return;
        }
        setErrors({});
        setFormError(null);
        setBoxes(boxes);
        setSlips(slips);
        onChange((s) => ({ ...s, mode, tally, previous: state.previous }));
      },
    });
  };

  const addSlip = () => {
    const amounts = readBoxes();
    if (!amounts) return;
    const draft: AllocationDraft = Object.fromEntries(
      sheet.items.map((x, i) => [x.id, amounts[i]])
    );
    const problem = allocationDraftProblem(draft, sheet);
    if (problem) {
      const sum = amounts.reduce((a, b) => a + b, 0);
      setFormError(
        problem.problem === "empty"
          ? "This slip gives nothing: type at least one amount."
          : problem.problem === "under-budget"
            ? `A slip gives out all ${money(round.budget)}: this one is ${money(round.budget - sum)} short.`
            : problem.itemId
              ? `That's more than ${money(round.budget)} for one person.`
              : `This slip gives ${money(sum)}, ${money(sum - round.budget)} more than ${money(round.budget)}.`
      );
      return;
    }
    const next = addAllocation(tally, amounts, sheet);
    if (!next) {
      setFormError(`Enter at most ${VOTE_LIMITS.maxTallyBallots} slips.`);
      return;
    }
    clear();
    onChange((s) => ({ ...s, tally: next, previous: tally, shown: false }));
    announce(`Slip ${next.ballots} added. Its boxes are cleared; only the totals are kept.`);
    setTimeout(() => formRef.current?.querySelector<HTMLInputElement>("input")?.focus(), 0);
  };

  const undoSlip = () => {
    const before = state.previous;
    if (!before) return;
    onChange((s) => ({ ...s, tally: before, previous: null, shown: false }));
    setFormError(null);
    announce(`Last slip taken out. ${slipsText(before.ballots)} left.`);
  };

  const showTotals = () => {
    if (mode === "slips") {
      if (tally.ballots < MERIT_MIN_SLIPS) {
        setFormError(
          `The totals show from ${MERIT_MIN_SLIPS} slips. You've added ${tally.ballots}.`
        );
        return;
      }
      setFormError(null);
      onChange((s) => ({ ...s, shown: true }));
      focusMerit("[data-merit-totals]");
      return;
    }
    const totals = readBoxes();
    if (!totals) return;
    const n = readBox(slips);
    if (n === null || n < 1 || n > VOTE_LIMITS.maxTallyBallots) {
      setErrors({ slips: `Enter how many slips there were: 1 to ${VOTE_LIMITS.maxTallyBallots}.` });
      focusLater();
      return;
    }
    if (n < MERIT_MIN_SLIPS) {
      setFormError(`The totals show from ${MERIT_MIN_SLIPS} slips. You've entered ${n}.`);
      return;
    }
    const sum = totals.reduce((a, b) => a + b, 0);
    const folded = foldAllocationTotals(emptyMeritTally(round), totals, n, sheet);
    if (!folded) {
      setFormError(
        sum !== n * round.budget
          ? `Each slip gives out ${money(round.budget)}, so ${slipsText(n)} add up to ${money(n * round.budget)}. These add up to ${money(sum)}.`
          : `One person can't get more than ${money(n * round.budget)} from ${slipsText(n)}.`
      );
      return;
    }
    setFormError(null);
    onChange((s) => ({ ...s, tally: folded, previous: null, shown: true }));
    focusMerit("[data-merit-totals]");
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (mode === "slips") addSlip();
    else showTotals();
  };

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-labelledby={modeId} className="flex flex-wrap items-center gap-2">
        <span id={modeId} className="text-sm text-sub">
          Enter:
        </span>
        <Button
          type="button"
          size="sm"
          variant={mode === "slips" ? "toolkit" : "outline"}
          aria-pressed={mode === "slips"}
          onClick={() => setMode("slips")}
        >
          Paper slips
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mode === "totals" ? "toolkit" : "outline"}
          aria-pressed={mode === "totals"}
          onClick={() => setMode("totals")}
        >
          Totals only
        </Button>
      </div>
      <p className="text-sm text-sub">{MERIT_SLIPS_NOTE}</p>
      <form
        ref={formRef}
        data-merit-slips
        noValidate
        onSubmit={submit}
        className="min-w-0 space-y-3"
      >
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold text-text">
            {mode === "slips" ? "One slip" : "Each person's total"}
          </legend>
          <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
            {sheet.items.map((item) => (
              <li key={item.id} className="min-w-0">
                <Field label={item.text} error={errors[item.id]} className="min-w-0">
                  {(props) => (
                    <Input
                      {...props}
                      name={item.id}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={boxes[item.id] ?? ""}
                      onChange={(e) => {
                        setBoxes((b) => ({ ...b, [item.id]: e.target.value }));
                        setErrors((x) => {
                          if (!x[item.id]) return x;
                          const next = { ...x };
                          delete next[item.id];
                          return next;
                        });
                        setFormError(null);
                      }}
                    />
                  )}
                </Field>
              </li>
            ))}
          </ul>
          {mode === "totals" && (
            <Field label="How many slips" error={errors.slips} className="min-w-0 max-w-xs">
              {(props) => (
                <Input
                  {...props}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={VOTE_LIMITS.maxTallyBallots}
                  step={1}
                  value={slips}
                  onChange={(e) => {
                    setSlips(e.target.value);
                    setFormError(null);
                  }}
                />
              )}
            </Field>
          )}
        </fieldset>
        {mode === "slips" && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-text">
              {tally.ballots === 0 ? "No slips added yet." : `${slipsText(tally.ballots)} added.`}
            </p>
            {/* Dashed up to the fewest that make a total. */}
            <Tally
              count={tally.ballots}
              of={Math.max(MERIT_MIN_SLIPS, tally.ballots)}
              shape="slip"
              itemClassName="h-6 w-6"
            />
          </div>
        )}
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {mode === "slips" && (
            <>
              <Button type="submit" variant="outline" className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add slip
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="gap-1.5"
                disabled={!state.previous}
                onClick={(e) => {
                  undoSlip();
                  focusPastDisabled(e.currentTarget);
                }}
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                Undo last slip
              </Button>
            </>
          )}
          <Button
            type={mode === "totals" ? "submit" : "button"}
            variant="toolkit"
            className="gap-1.5"
            onClick={mode === "slips" ? showTotals : undefined}
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Show totals
          </Button>
        </div>
      </form>
    </div>
  );
}
