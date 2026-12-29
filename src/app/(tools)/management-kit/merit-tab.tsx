"use client";

/**
 * The Merit Money tab: one screen only, and nothing saved (Decision D6's
 * default). Everyone splits the same points among their teammates on a
 * paper slip, leaving themselves out; someone types the slips (or the
 * totals added up on paper), and the page shows each person's points and
 * share from 3 slips, in name order, never ranked: no top badge, no chart,
 * no colours by amount. The slip count shows; who gave whom what never
 * does. With fewer slips than people it asks who handed one in, so nobody's
 * share is bigger for keeping theirs. An optional pool is split by the shares.
 *
 * The round lives in the kit's page state (the shell holds it), so changing
 * tabs keeps it and a reload clears it. Export gives the totals as
 * Markdown, which the person copies or downloads; nothing goes to the
 * workspace, so Amr and every other tool never see it. The page logs once,
 * when the totals first show: how many people and slips, never a name or
 * a number of points. Load example's round is never logged.
 */

import Link from "@/components/motion/transition-link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Award, RotateCcw } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { ActionRow } from "@/components/shared/action-row";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { PeoplePicker } from "@/components/team/person-picker";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import { POINTS_SPLIT } from "@/lib/ink/drawings/options/management-kit";
import { PRACTICE_NAMES } from "@/lib/management-kit/credit";
import {
  MERIT_BUDGET,
  MERIT_MIN_SLIPS,
  MERIT_UNIT_MAX,
  centsText,
  emptyMeritTally,
  meritMarkdown,
  meritPool,
  meritResults,
  meritSlipLine,
  meritSlipNote,
  meritTickLine,
  meritWriters,
  poolCents,
  poolProblem,
  poolReadAs,
  shareText,
  slipsText,
  validateMeritRound,
  type MeritDraft,
  type MeritField,
  type MeritRound,
} from "@/lib/management-kit/merit";
import { EMPTY_MERIT, type MeritState } from "@/lib/management-kit/merit-state";
import { AMR_STAR } from "@/lib/mascot/pictures/star";
import { allocationAmount } from "@/lib/realtime/vote-room/allocation";
import {
  MERIT_POOL_NOTE,
  MERIT_WRITERS_NOTE,
  meritTotalsLine,
} from "@/lib/site/management-kit-disclosure";
import { todayLocalISO } from "@/lib/utils/formatters";
import { creditLine } from "./markdown-parts";
import { MeritSlips, focusMerit } from "./merit-slips";
import { TornPaper } from "./torn-paper";

export function MeritTab({
  state,
  onChange,
  onLoadExample,
  onLog,
}: {
  state: MeritState;
  onChange: (update: (s: MeritState) => MeritState) => void;
  onLoadExample: () => void;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
}) {
  const [asking, setAsking] = useState(false);
  const latest = useRef(state);
  latest.current = state;
  const round = state.round;
  const kudos = getToolById("kudos");

  const results =
    round && state.shown ? meritResults(round, state.tally ?? emptyMeritTally(round)) : null;
  const slips = state.tally?.ballots ?? 0;

  // The totals show for the first time: logged once (counts only), never for the example.
  const firstShown = results !== null && !state.logged;
  const logRef = useRef({ onLog, example: state.example, recipients: 0, slips });
  logRef.current = {
    onLog,
    example: state.example,
    recipients: round?.recipients.length ?? 0,
    slips,
  };
  useEffect(() => {
    if (!firstShown) return;
    const { onLog: log, example, recipients, slips: n } = logRef.current;
    if (!example) log(MANAGEMENT_KIT_ACTIONS.MERIT_COUNTED, { recipients, slips: n });
    onChange((s) => ({ ...s, logged: true }));
  }, [firstShown, onChange]);

  const startOver = () => {
    onChange((s) => ({
      ...EMPTY_MERIT,
      recipients: s.example ? [] : s.recipients,
      budget: s.example ? EMPTY_MERIT.budget : s.budget,
      unit: s.example ? EMPTY_MERIT.unit : s.unit,
    }));
    focusMerit("[data-merit-setup] input");
  };

  return (
    <div className="space-y-5">
      <SectionCard title={PRACTICE_NAMES.merit} icon={Award} contentClassName="space-y-4">
        {!round ? (
          <SetUp state={state} onChange={onChange} onLoadExample={onLoadExample} />
        ) : (
          <>
            <MeritSlip round={round} />
            <ActionRow>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => (slips > 0 ? setAsking(true) : startOver())}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Start over
              </Button>
            </ActionRow>
            {results ? (
              <Results round={round} state={state} onChange={onChange} slips={slips} />
            ) : (
              <MeritSlips state={state} latest={latest} onChange={onChange} />
            )}
          </>
        )}
        {kudos && (
          <Link
            href={kudos.path}
            className="min-touch-coarse inline-flex items-center gap-1 text-sm text-accent underline-offset-2 hover:underline"
          >
            Thank people on the {kudos.name}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </SectionCard>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Start over?"
        description={`The ${slipsText(slips)} counted so far are cleared. Nothing was saved, so copy or download the totals first if you need them.`}
        confirmLabel="Start over"
        cancelLabel="Keep counting"
        tone="danger"
        onConfirm={() => {
          setAsking(false);
          startOver();
        }}
      />
    </div>
  );
}

/** What to write, read aloud to the room, on a slip torn off along the bottom. */
function MeritSlip({ round }: { round: MeritRound }) {
  return (
    <div className="relative isolate min-w-0 px-4 pb-6 pt-4">
      <TornPaper />
      <div className="flex min-w-0 items-center gap-4">
        <InkArt
          drawing={POINTS_SPLIT}
          still
          rich
          className="hidden h-20 w-20 shrink-0 min-[480px]:block"
        />
        <div className="min-w-0 space-y-1">
          <p className="break-words text-xl font-semibold text-text sm:text-2xl">
            {meritSlipLine(round)}
          </p>
          <p className="break-words text-sm text-sub">Among: {round.recipients.join(", ")}</p>
        </div>
      </div>
    </div>
  );
}

/** Who shares the points, how many each splits, and the unit. */
function SetUp({
  state,
  onChange,
  onLoadExample,
}: {
  state: MeritState;
  onChange: (update: (s: MeritState) => MeritState) => void;
  onLoadExample: () => void;
}) {
  const form = useItemForm<MeritDraft, MeritRound, MeritField>({
    initial: { recipients: state.recipients, budget: state.budget, unit: state.unit },
    validate: validateMeritRound,
    onSave: (round, draft) => {
      onChange((s) => ({
        ...s,
        recipients: [...draft.recipients],
        budget: draft.budget,
        unit: draft.unit,
        round,
        mode: "slips",
        tally: emptyMeritTally(round),
        previous: null,
        writers: [],
        shown: false,
        logged: false,
      }));
      focusMerit("[data-merit-slips] input");
    },
    resetOnSave: false,
  });
  return (
    <div data-merit-setup className="min-w-0 space-y-4">
      {state.recipients.length === 0 && form.draft.recipients.length === 0 && (
        <EmptyState
          picture={AMR_STAR}
          icon={Award}
          padding="md"
          action={
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <LoadExampleButton onLoad={onLoadExample} />
            </div>
          }
        >
          No round yet. Add the people sharing the points, then start counting the slips.
        </EmptyState>
      )}
      <ItemForm form={form} submitLabel="Start counting">
        <div className="grid min-w-0 gap-3">
          <PeoplePicker
            label="People sharing the points"
            values={form.draft.recipients}
            onChange={(recipients) => form.update({ recipients })}
            error={form.errors.recipients}
            hint="Everyone who writes a slip, and anyone else who can get points."
            offerEveryone
            hideExamples
            offerAddToRoster={!state.example}
            className="min-w-0"
          />
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label="Points each person splits" error={form.errors.budget} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  type="number"
                  inputMode="numeric"
                  min={MERIT_BUDGET.min}
                  max={MERIT_BUDGET.max}
                  step={1}
                  value={form.draft.budget}
                  onChange={(e) => form.update({ budget: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="Unit"
              hint="Such as pts or $"
              error={form.errors.unit}
              className="min-w-0"
            >
              {(props) => (
                <Input
                  {...props}
                  value={form.draft.unit}
                  maxLength={MERIT_UNIT_MAX}
                  onChange={(e) => form.update({ unit: e.target.value })}
                />
              )}
            </Field>
          </div>
        </div>
      </ItemForm>
    </div>
  );
}

/** Each person's points and share, in name order; the pool; the export. */
function Results({
  round,
  state,
  onChange,
  slips,
}: {
  round: MeritRound;
  state: MeritState;
  onChange: (update: (s: MeritState) => MeritState) => void;
  slips: number;
}) {
  const results = meritResults(round, state.tally ?? emptyMeritTally(round), state.writers) ?? [];
  const problem = poolProblem(state.pool);
  const cents = poolCents(state.pool);
  const note = meritSlipNote(round, slips, state.writers);
  const waiting = meritWriters(round, slips, state.writers) === null;
  const split = meritPool(round, results, slips, cents, state.writers);
  const poolHint = [
    poolReadAs(state.pool),
    waiting ? "The pool is split once you've ticked who handed in a slip." : null,
  ]
    .filter(Boolean)
    .join(" ");
  const markdown = meritMarkdown(
    round,
    results,
    slips,
    cents,
    creditLine(PRACTICE_NAMES.merit),
    state.writers
  );
  return (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 space-y-2">
        <h3
          data-merit-totals
          tabIndex={-1}
          className="rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          The totals
        </h3>
        <p className="text-xs text-sub">{meritTotalsLine(slips, MERIT_MIN_SLIPS)}</p>
        {note && (
          <div className="min-w-0 space-y-2 rounded-md border border-border bg-surface-deep p-3">
            <p className="text-sm text-text">{note}</p>
            <fieldset className="min-w-0">
              <legend className="text-sm font-medium text-text">Who handed in a slip?</legend>
              <div className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                {round.recipients.map((name) => (
                  <label
                    key={name}
                    className="inline-flex min-w-0 items-center gap-1.5 text-sm text-text pointer-coarse:min-h-11"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                      checked={state.writers.includes(name)}
                      onChange={(e) => {
                        const on = e.target.checked;
                        onChange((s) => ({
                          ...s,
                          writers: on
                            ? [...s.writers.filter((w) => w !== name), name]
                            : s.writers.filter((w) => w !== name),
                        }));
                      }}
                    />
                    <span className="min-w-0 break-words">{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-sm text-text" role="status">
              {meritTickLine(slips, state.writers.length)}
            </p>
            {waiting && (
              <p className="text-sm text-text">
                Did someone who isn&apos;t on the list hand one in? Start over with them on it.
              </p>
            )}
            <p className="text-xs text-sub">{MERIT_WRITERS_NOTE}</p>
          </div>
        )}
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-0 text-left text-sm">
            <thead className="text-xs text-sub">
              <tr>
                <th scope="col" className="py-1 pr-3 font-medium">
                  Person
                </th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">
                  Points
                </th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">
                  Share
                </th>
                {split && (
                  <th scope="col" className="py-1 text-right font-medium">
                    Of the pool
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={r.name} className="border-t border-border">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-text">
                    <span className="flex min-w-0 items-center gap-2">
                      <PersonBadge name={r.name} className="h-7 w-7" />
                      <span className="min-w-0 break-words">{r.name}</span>
                    </span>
                  </th>
                  {/* The figures keep one line each ("125 pts"); the name wraps instead. */}
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums text-text">
                    {allocationAmount(r.points, round.unit)}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums text-text">
                    {shareText(r.share)}
                  </td>
                  {split && (
                    <td className="whitespace-nowrap py-1.5 text-right tabular-nums text-text">
                      {centsText(split[i])}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="min-w-0 max-w-sm space-y-1">
        <Field
          label="Split a pool (optional)"
          hint={poolHint || undefined}
          error={problem ?? undefined}
          className="min-w-0"
        >
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              placeholder="e.g. 2000"
              value={state.pool}
              onChange={(e) => {
                const pool = e.target.value;
                onChange((s) => ({ ...s, pool }));
              }}
            />
          )}
        </Field>
        <p className="text-xs text-sub">{MERIT_POOL_NOTE}</p>
      </div>
      <ActionRow>
        <ExportButton filename={`merit-money-${todayLocalISO()}`} markdown={markdown} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            onChange((s) => ({ ...s, shown: false }));
            focusMerit("[data-merit-slips] input");
          }}
        >
          Back to the slips
        </Button>
      </ActionRow>
    </div>
  );
}
