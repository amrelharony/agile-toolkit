"use client";

import { useId, useState } from "react";
import { Dices, ListChecks, Users } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { fmt, plural } from "@/lib/charts/chart-text";
import {
  DEBT_CHOICES,
  DEBT_RULES,
  DEBT_SPRINTS_RANGE,
  NO_CHOICE,
  baselineFor,
  choiceStates,
  diceLine,
  diceRolled,
  standing,
  teamLine,
  teamValue,
  typedRange,
  type DebtChoice,
} from "@/lib/flow-games/dice-of-debt";
import { debtChart, runTakeaway } from "@/lib/flow-games/model";
import type { DebtSprint, DebtTeam, RunOf } from "@/lib/flow-games/state";
import { ChoiceLabel } from "./choice-label";
import { LastRoll, Rolled, SprintDice, facesOf } from "./dice";
import { DebtChartView } from "./game-charts";
import { CHOICE_ART } from "./pictures";

export type DebtRollInput = { kind: "seeded" } | { kind: "typed"; total: number };

export interface DebtActions {
  /** How many sprints a team plays (before any sprint); the reason when it can't change. */
  setSprints: (sprints: number) => string | null;
  /** Play a team's next sprint (with Undo): the sprint played, or the reason it couldn't be. */
  playSprint: (team: number, choice: DebtChoice, roll: DebtRollInput) => DebtSprint | string;
}

const teamName = (run: RunOf<"dice-of-debt">, i: number) => run.players[i] ?? `Team ${i + 1}`;

const choiceWords = (s: Pick<DebtSprint, "tidy" | "automate" | "rush">) =>
  [s.tidy && "Tidied up", s.automate && "Automated the tests", s.rush && "Rushed"]
    .filter(Boolean)
    .join(", ") || "–";

/**
 * The debt dice game: the rules, how many sprints, then one team at a time
 * (the team picker): its next sprint's choices with the dice they leave,
 * Roll or the team's own total, the sprints played, and a chart of the
 * value beside the never-invests line, with the debt. Every team's totals
 * follow in one table.
 */
export function DebtView({
  run,
  readOnly,
  actions,
}: {
  run: RunOf<"dice-of-debt">;
  readOnly: boolean;
  actions: DebtActions;
}) {
  const announce = useAnnounce();
  const teams = run.play.teams;
  const [picked, setPicked] = useState(0);
  const shown = Math.max(0, Math.min(picked, teams.length - 1));
  const team = teams[shown] ?? { played: [] };
  const name = teamName(run, shown);
  const at = standing(team);
  const anyPlayed = teams.some((t) => t.played.length > 0);
  // The shown team's next sprint is on offer (its choices show with their costs).
  const choosing = !readOnly && at.next <= run.play.sprints;
  const [problem, setProblem] = useState<string | null>(null);
  const chart = debtChart(run, shown);

  // A refusal shows on the page and is said once, wherever focus is.
  const refused = (why: string | null) => {
    if (why) announce(why);
    return why;
  };

  const play = (choice: DebtChoice, roll: DebtRollInput): string | null => {
    const r = actions.playSprint(shown, choice, roll);
    if (typeof r === "string") return refused(r);
    // Said once, here; the sprints table shows the same figures.
    announce(
      `${name}, sprint ${r.n}: ${fmt(r.value)} from ${plural(r.rolled, "die", "dice")}. Debt now ${fmt(r.debtAfter)}.`
    );
    // The next sprint's Roll, else the team's sprints once they are all played.
    requestAnimationFrame(() =>
      (
        document.querySelector<HTMLElement>("[data-debt-roll]") ??
        document.querySelector<HTMLElement>("[data-debt-sprints]")
      )?.focus()
    );
    return null;
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <ul className="list-disc space-y-1 pl-5 text-sm text-text">
          {DEBT_RULES.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {/* The choices' costs show beside their boxes while a sprint is being chosen, so only once. */}
        {!choosing && (
          <>
            <p className="text-sm font-medium text-text">Before each sprint a team may choose:</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
              {DEBT_CHOICES.map((c) => (
                <li key={c.id}>
                  {c.label}: {c.detail.charAt(0).toLowerCase()}
                  {c.detail.slice(1)}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-sm text-sub">Rushing can&apos;t go with tidying up or automating.</p>
      </div>

      {!readOnly && !anyPlayed ? (
        <ChoiceLabel label="Sprints a team plays">
          <ToggleGroup<number>
            label="Sprints a team plays"
            value={run.play.sprints}
            size="sm"
            onValueChange={(n) => setProblem(refused(actions.setSprints(n)))}
            options={Array.from(
              { length: DEBT_SPRINTS_RANGE[1] - DEBT_SPRINTS_RANGE[0] + 1 },
              (_, i) => {
                const n = DEBT_SPRINTS_RANGE[0] + i;
                return { value: n, label: String(n), ariaLabel: `${n} sprints` };
              }
            )}
          />
        </ChoiceLabel>
      ) : (
        <p className="text-sm text-text">{plural(run.play.sprints, "sprint")} a team.</p>
      )}
      {problem && <p className="text-sm text-danger">{problem}</p>}

      {teams.length > 1 && (
        <ChoiceLabel label="Team">
          <ToggleGroup<number>
            label="Team"
            value={shown}
            onValueChange={setPicked}
            options={teams.map((t, i) => ({ value: i, label: teamName(run, i) }))}
          />
        </ChoiceLabel>
      )}

      <SectionCard title={name} icon={Users} contentClassName="space-y-4">
        <p className="text-sm text-text">
          {at.next > run.play.sprints
            ? `All ${plural(run.play.sprints, "sprint")} played. Debt ${fmt(at.debt)}.`
            : `Sprint ${at.next} of ${run.play.sprints}. Debt ${fmt(at.debt)}.`}
          {at.automatedIn !== null && ` The tests were automated in sprint ${at.automatedIn}.`}
        </p>
        {choosing && <NextSprint key={`${shown}-${at.next}`} team={team} onPlay={play} />}
        <SprintTable name={name} team={team} />
        {chart && <DebtChartView chart={chart} summary={teamLine(name, team)} />}
      </SectionCard>

      {teams.length > 1 && anyPlayed && <AllTeams run={run} />}
    </div>
  );
}

/* ── The next sprint ─────────────────────────────────────────────────── */

function NextSprint({
  team,
  onPlay,
}: {
  team: DebtTeam;
  /** Play it; the reason when it can't be. */
  onPlay: (choice: DebtChoice, roll: DebtRollInput) => string | null;
}) {
  const at = standing(team);
  const [choice, setChoice] = useState<DebtChoice>(NO_CHOICE);
  const [total, setTotal] = useState("");
  // A typed total out of range shows on its field; a sprint refused shows below.
  const [totalError, setTotalError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const states = choiceStates(at.diceBefore, at.automated, choice);
  const rolled = diceRolled(at.diceBefore, choice);
  const [lo, hi] = typedRange(rolled);
  const baseId = useId();

  const roll = () => {
    setTotalError(null);
    setProblem(onPlay(choice, { kind: "seeded" }));
  };
  const saveTotal = () => {
    const n = Number(total.trim());
    if (total.trim() === "" || !Number.isInteger(n) || n < lo || n > hi) {
      setProblem(null);
      setTotalError(
        `With ${plural(rolled, "die", "dice")} the total is a whole number from ${lo} to ${hi}.`
      );
      return;
    }
    setTotalError(null);
    setProblem(onPlay(choice, { kind: "typed", total: n }));
  };

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <fieldset className="min-w-0 space-y-1">
        <legend className="text-sm font-medium text-text">Choices for sprint {at.next}</legend>
        {DEBT_CHOICES.map((c) => {
          const off = states[c.id];
          const reasonId = `${baseId}-${c.id}`;
          return (
            <div key={c.id} className="min-w-0">
              <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 py-1">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-accent"
                  checked={choice[c.id]}
                  disabled={off !== null}
                  aria-describedby={off ? reasonId : undefined}
                  onChange={(e) => {
                    setProblem(null);
                    setTotalError(null);
                    setChoice({ ...choice, [c.id]: e.target.checked });
                  }}
                />
                <ChoicePicture drawing={CHOICE_ART[c.id][off ? "off" : "on"]} />
                <span className="min-w-0 text-sm text-text">
                  {c.label}
                  <span className="block text-xs text-sub">{c.detail}</span>
                </span>
              </label>
              {off && (
                <p id={reasonId} className="pl-[5.75rem] text-xs text-sub print:pl-8">
                  {off}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      <div className="space-y-2">
        <SprintDice debt={at.debt} choice={choice} />
        <p className="font-data text-base text-text">{diceLine(at.debt, choice)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" data-debt-roll="" onClick={roll}>
          <Dices aria-hidden="true" />
          Roll
        </Button>
        <span className="text-sm text-sub">The page rolls the dice for you.</span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label="Or type the total your team rolled"
          hint={`${lo} to ${hi}.`}
          error={totalError ?? undefined}
          className="min-w-0 flex-1 basis-48"
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={lo}
              max={hi}
              value={total}
              onChange={(e) => {
                setProblem(null);
                setTotalError(null);
                setTotal(e.target.value);
              }}
            />
          )}
        </Field>
        <Button type="button" variant="outline" onClick={saveTotal}>
          Save total
        </Button>
      </div>
      {problem && <p className="text-sm text-danger">{problem}</p>}
    </div>
  );
}

/* ── Results ─────────────────────────────────────────────────────────── */

function SprintTable({ name, team }: { name: string; team: DebtTeam }) {
  if (team.played.length === 0) return <p className="text-sm text-sub">No sprints played yet.</p>;
  return (
    <div className="space-y-3">
      <LastRoll sprint={team.played[team.played.length - 1]} />
      <div className="overflow-x-auto" data-debt-sprints="" tabIndex={-1}>
        <table className="w-full text-sm">
          <caption className="pb-2 text-left text-xs text-sub">{name}: sprints played</caption>
          <thead>
            <tr className="text-xs text-sub">
              <th scope="col" className="px-2 py-1 text-left font-medium">
                Sprint
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                Choices
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Dice
              </th>
              <th scope="col" className="px-2 py-1 text-left font-medium">
                Roll
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Value
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Debt after
              </th>
            </tr>
          </thead>
          <tbody>
            {team.played.map((s) => (
              <tr key={s.n} className="border-t border-border">
                <th scope="row" className="px-2 py-1 text-left font-normal text-text">
                  {s.n}
                </th>
                <td className="px-2 py-1 text-text">{choiceWords(s)}</td>
                <td className="px-2 py-1 text-right font-data">{s.rolled}</td>
                <td className="min-w-24 px-2 py-1 font-data text-sub">
                  <Rolled sprint={s} />
                  {s.faces ? facesOf(s).join(" + ") : "Typed"}
                </td>
                <td className="px-2 py-1 text-right font-data">{fmt(s.value)}</td>
                <td className="px-2 py-1 text-right font-data">{fmt(s.debtAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AllTeams({ run }: { run: RunOf<"dice-of-debt"> }) {
  return (
    <SectionCard title="Every team" icon={ListChecks} contentClassName="space-y-2">
      <p className="text-sm text-text">{runTakeaway(run)}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="pb-2 text-left text-xs text-sub">
            Value against never investing, over the same sprints
          </caption>
          <thead>
            <tr className="text-xs text-sub">
              <th scope="col" className="px-2 py-1 text-left font-medium">
                Team
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Sprints
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Value
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Never invests
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Debt now
              </th>
            </tr>
          </thead>
          <tbody>
            {run.play.teams.map((t, i) => {
              const base = baselineFor(t);
              return (
                <tr key={i} className="border-t border-border">
                  <th
                    scope="row"
                    className="min-w-24 px-2 py-1 text-left font-normal text-text [overflow-wrap:anywhere]"
                  >
                    {teamName(run, i)}
                  </th>
                  <td className="px-2 py-1 text-right font-data">{t.played.length}</td>
                  <td className="px-2 py-1 text-right font-data">{fmt(teamValue(t))}</td>
                  <td className="px-2 py-1 text-right font-data">
                    {t.played.length === 0
                      ? "–"
                      : `${fmt(base.total)}${base.expected ? " (expected)" : ""}`}
                  </td>
                  <td className="px-2 py-1 text-right font-data">
                    {fmt(t.played[t.played.length - 1]?.debtAfter ?? 0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
