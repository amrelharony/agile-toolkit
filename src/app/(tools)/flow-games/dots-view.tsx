"use client";

import { useState } from "react";
import { ListChecks, Play, Save } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  DOT_HOW_TO,
  DOT_RULE_NAMES,
  dotRoundLabel,
  dotRoundLine,
  dotRuleText,
  emptyDotDraft,
  validateDotRound,
  type DotRoundDraft,
  type DotRoundValues,
} from "@/lib/flow-games/dots";
import { runChartData, runTakeaway } from "@/lib/flow-games/model";
import { DOT_RULES, FLOW_GAMES_LIMITS, type DotRule, type RunOf } from "@/lib/flow-games/state";
import type { DockClaim } from "./timer";
import { holderLine } from "./timer";
import { FinishedNote } from "./dot-note";
import { FlowClock } from "./flow-clock";
import { DOT_RULE_ART } from "./pictures";
import { RunChartView } from "./run-chart";

export interface DotsActions {
  /** Start round `n`'s clock on the dock for `minutes`. */
  startRound: (n: number, minutes: number) => DockClaim;
  /** Save a round; the reason when it can't be. */
  record: (values: DotRoundValues) => string | null;
}

type DotField = "rule" | "batch" | "wip" | "minutes" | "done" | "inProgress" | "rejected" | "note";

/**
 * The dot game: how a round is played and its three rules, the next
 * round's form (the rule, Start round on the docked clock, then the counts
 * and Save round), the rounds so far and a chart comparing them.
 */
export function DotsView({
  run,
  readOnly,
  actions,
}: {
  run: RunOf<"dots">;
  readOnly: boolean;
  actions: DotsActions;
}) {
  const rounds = run.play.rounds;
  const chart = runChartData(run);
  const full = rounds.length >= FLOW_GAMES_LIMITS.dotRounds;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
        <div className="min-w-0 space-y-2">
          <ul className="list-disc space-y-1 pl-5 text-sm text-text">
            {DOT_HOW_TO.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-sm font-medium text-text">The rules, one a round:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
            {DOT_RULES.map((rule) => (
              <li key={rule}>{dotRuleText({ rule })}.</li>
            ))}
          </ul>
        </div>
        <FinishedNote stations={run.players.length} />
      </div>

      {!readOnly && !full && (
        <NextRound
          key={rounds.length}
          n={rounds.length + 1}
          last={rounds[rounds.length - 1]?.rule}
          actions={actions}
        />
      )}
      {!readOnly && full && (
        <p className="text-sm text-sub">
          This game has its {FLOW_GAMES_LIMITS.dotRounds} rounds. Finish it to debrief.
        </p>
      )}

      {rounds.length > 0 ? (
        <SectionCard title="Rounds" icon={ListChecks} contentClassName="space-y-4">
          <ol className="space-y-2" aria-label="Rounds played">
            {rounds.map((r) => (
              <li
                key={r.n}
                className="flex min-w-0 items-start gap-3 rounded-md border border-border p-3 text-sm"
              >
                <InkArt drawing={DOT_RULE_ART[r.rule]} still className="h-10 w-10 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-text">
                    {dotRoundLabel(r)} · {r.minutes} min
                  </p>
                  <p className="text-sub">{dotRoundLine(r)}</p>
                  {r.note && <p className="break-words text-text">{r.note}</p>}
                </div>
              </li>
            ))}
          </ol>
          {chart && (
            <RunChartView chart={chart} summary={runTakeaway(run) || "One round so far."} />
          )}
        </SectionCard>
      ) : (
        readOnly && <p className="text-sm text-sub">No rounds were played in this game.</p>
      )}
    </div>
  );
}

function NextRound({
  n,
  last,
  actions,
}: {
  n: number;
  /** The last round's rule: the next one starts on the rule after it. */
  last?: DotRule;
  actions: DotsActions;
}) {
  const nextRule: DotRule = last
    ? DOT_RULES[(DOT_RULES.indexOf(last) + 1) % DOT_RULES.length]
    : "push";
  /** Why the clock didn't start. */
  const [notStarted, setNotStarted] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<DotRoundDraft, DotRoundValues, DotField>({
    initial: () => emptyDotDraft(nextRule),
    validate: validateDotRound,
    resetOnSave: false,
    follow: false,
    onSave: (values) => {
      const why = actions.record(values);
      setProblem(why);
      // The saved round's card goes (the next round's takes its place):
      // focus the next round's rule, else the game's heading once it's full.
      if (!why)
        requestAnimationFrame(() =>
          (
            document.querySelector<HTMLElement>(
              '[data-next-round] [role="radio"][aria-checked="true"]'
            ) ?? document.querySelector<HTMLElement>("[data-run-heading]")
          )?.focus()
        );
    },
  });
  const d = form.draft;
  const start = () => {
    const checked = validateDotRound(d);
    const badMinutes = checked.ok ? undefined : checked.errors.minutes;
    if (badMinutes) {
      setNotStarted(badMinutes);
      return;
    }
    const claim = actions.startRound(n, Number(d.minutes));
    setNotStarted(claim.ok ? null : holderLine(claim.holder));
  };
  const num = (
    key: "batch" | "wip" | "minutes" | "done" | "inProgress" | "rejected",
    label: string,
    hint?: string
  ) => (
    <Field label={label} hint={hint} error={form.errors[key]} className="min-w-0">
      {(props) => (
        <Input
          {...props}
          type="number"
          inputMode="numeric"
          min={0}
          value={d[key]}
          onChange={(e) => {
            form.update({ [key]: e.target.value } as Partial<DotRoundDraft>);
            if (key === "minutes") setNotStarted(null);
          }}
        />
      )}
    </Field>
  );
  return (
    <div data-next-round="">
      <SectionCard title={`Round ${n}`} icon={Play} contentClassName="space-y-3">
        <ItemForm form={form} submitLabel="Save round" submitIcon={<Save aria-hidden="true" />}>
          <ToggleGroup<DotRule>
            label="Rule"
            value={d.rule}
            onValueChange={(rule) => form.update({ rule })}
            options={DOT_RULES.map((rule) => ({
              value: rule,
              label: DOT_RULE_NAMES[rule],
              art: DOT_RULE_ART[rule],
            }))}
          />
          <p className="text-sm text-sub">
            {dotRuleText({
              rule: d.rule,
              batch: Number(d.batch) || undefined,
              wip: Number(d.wip) || undefined,
            })}
            .
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {d.rule === "push" && num("batch", "Notes a batch", "1 to 20.")}
            {d.rule === "pull" && num("wip", "Waiting at most", "1 to 10 notes.")}
            {num("minutes", "Minutes", "1 to 10.")}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={start}>
              <Play aria-hidden="true" />
              Start round
            </Button>
            <FlowClock />
          </div>
          {notStarted && (
            <p role="status" className="text-sm text-warning">
              {notStarted}
            </p>
          )}
          <p className="text-sm text-sub">When time is up, count the notes:</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {num("done", "Done")}
            {num("inProgress", "In progress")}
            {num("rejected", "Rejected")}
          </div>
          <Field label="Note (optional)" error={form.errors.note}>
            {(props) => (
              <Input
                {...props}
                autoComplete="off"
                maxLength={FLOW_GAMES_LIMITS.note}
                placeholder="e.g. Station 3 waited most of the round"
                value={d.note}
                onChange={(e) => form.update({ note: e.target.value })}
              />
            )}
          </Field>
          {problem && <p className="text-sm text-danger">{problem}</p>}
        </ItemForm>
      </SectionCard>
    </div>
  );
}
