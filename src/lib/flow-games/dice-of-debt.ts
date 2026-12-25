/**
 * The debt dice game: each sprint a team rolls dice for the value it
 * delivers, and debt takes dice away. Tidying up and automating the tests
 * cost dice now and pay back later; rushing gives a die now and adds debt.
 * Our own rules and numbers, with the "never invests" line beside each team.
 *
 *   - A sprint starts with 5 dice, less one for every full 3 points of debt,
 *     never fewer than 1: `diceBefore = max(1, 5 − floor(debt / 3))`.
 *   - "Tidy up the code" costs 1 die and takes 3 debt off (to 0 at least).
 *   - "Automate the tests" costs 2 dice, once, and stops debt growing from
 *     that sprint on.
 *   - "Rush it" gives 1 extra die and adds 2 debt; it can't go with either.
 *   - `rolled = diceBefore + rush − tidy − 2 × automate`, at least 1.
 *   - After the sprint debt grows by 1 until the tests are automated:
 *     `debtAfter = max(0, debt − 3 × tidy) + 2 × rush + (automated ? 0 : 1)`.
 *
 * The page rolls 6 faces a sprint from the run's seed (the same for every
 * team, so teams differ only by their choices); a team uses the first
 * `rolled`, and the never-invests line replays the same faces with its own
 * dice. A team that types its real total gets an expected line instead
 * (3.5 a die).
 *
 * Pure: no store, no React.
 */

import { fmt, listAnd, plural } from "@/lib/charts/chart-text";
import { createRng, rollDie } from "@/lib/utils/random";
import { FLOW_GAMES_LIMITS, wholeIn, type DebtSprint, type DebtTeam } from "./state";

export const DEBT_START_DICE = 5;
export const DIE_EXPECTED = 3.5;
export const FACES = 6;

export const DEBT_RULES: readonly string[] = [
  "Each sprint the team rolls its dice: the total is the value it delivered.",
  "A sprint starts with 5 dice, less one for every 3 points of debt, and never fewer than 1.",
  "Debt grows by 1 at the end of every sprint until the tests are automated.",
];

export type DebtChoiceId = "tidy" | "automate" | "rush";

export interface DebtChoice {
  tidy: boolean;
  automate: boolean;
  rush: boolean;
}

export const NO_CHOICE: DebtChoice = { tidy: false, automate: false, rush: false };

/** What each choice is called, costs and does, in our own words. */
export const DEBT_CHOICES: readonly { id: DebtChoiceId; label: string; detail: string }[] = [
  {
    id: "tidy",
    label: "Tidy up the code",
    detail: "Costs 1 die this sprint and takes 3 debt off.",
  },
  {
    id: "automate",
    label: "Automate the tests",
    detail: "Costs 2 dice, once. Debt stops growing from this sprint on.",
  },
  { id: "rush", label: "Rush it", detail: "Gives 1 extra die this sprint and adds 2 debt." },
];

export const RUSH_NO_INVEST = "Rushing leaves no time to invest.";
export const NOT_ENOUGH_DICE = "Not enough dice left.";
export const ALREADY_AUTOMATED = "The tests are already automated.";
export const ALL_SPRINTS = "This team has played all its sprints.";
export const NO_TEAM = "That team isn't in this game.";

/** The dice a sprint starts with at `debt`. */
export const diceFromDebt = (debt: number) =>
  Math.max(1, DEBT_START_DICE - Math.floor(Math.max(0, debt) / 3));

/** The dice rolled with these choices. */
export const diceRolled = (diceBefore: number, c: DebtChoice) =>
  diceBefore + (c.rush ? 1 : 0) - (c.tidy ? 1 : 0) - (c.automate ? 2 : 0);

/** Debt after a sprint. `automated`: the tests are automated by the end of it. */
export const debtAfterSprint = (debt: number, c: DebtChoice, automated: boolean) =>
  Math.max(0, debt - (c.tidy ? 3 : 0)) + (c.rush ? 2 : 0) + (automated ? 0 : 1);

/** Where a team stands before its next sprint. */
export interface TeamStanding {
  /** The sprint about to be played (1, 2, …). */
  next: number;
  debt: number;
  automated: boolean;
  /** The sprint the tests were automated in, if they were. */
  automatedIn: number | null;
  diceBefore: number;
}

export function standing(team: Pick<DebtTeam, "played">): TeamStanding {
  const last = team.played[team.played.length - 1];
  const debt = last?.debtAfter ?? 0;
  const automatedIn = team.played.find((s) => s.automate)?.n ?? null;
  return {
    next: team.played.length + 1,
    debt,
    automated: last?.automated ?? false,
    automatedIn,
    diceBefore: diceFromDebt(debt),
  };
}

/**
 * Why these choices can't be played, or null: rushing with an investment,
 * automating twice, or no die left to roll. The page disables the same
 * boxes with the same words.
 */
export function choiceProblem(
  diceBefore: number,
  automatedBefore: boolean,
  c: DebtChoice
): string | null {
  if (c.rush && (c.tidy || c.automate)) return RUSH_NO_INVEST;
  if (c.automate && automatedBefore) return ALREADY_AUTOMATED;
  if (diceRolled(diceBefore, c) < 1) return NOT_ENOUGH_DICE;
  return null;
}

/**
 * Each box's state for the next sprint: a ticked box can always be
 * unticked; an unticked one is off, with its reason, when ticking it would
 * break a rule.
 */
export function choiceStates(
  diceBefore: number,
  automatedBefore: boolean,
  c: DebtChoice
): Record<DebtChoiceId, string | null> {
  const off = (id: DebtChoiceId): string | null => {
    if (c[id]) return null;
    if (id === "automate" && automatedBefore) return ALREADY_AUTOMATED;
    return choiceProblem(diceBefore, automatedBefore, { ...c, [id]: true });
  };
  return { tidy: off("tidy"), automate: off("automate"), rush: off("rush") };
}

/** "5 dice − 1 for debt − 1 to tidy up = 3 dice" */
export function diceLine(debt: number, c: DebtChoice): string {
  const before = diceFromDebt(debt);
  const parts = [`${DEBT_START_DICE} dice`];
  if (before < DEBT_START_DICE) parts.push(`− ${DEBT_START_DICE - before} for debt`);
  if (c.tidy) parts.push("− 1 to tidy up");
  if (c.automate) parts.push("− 2 to automate");
  if (c.rush) parts.push("+ 1 to rush");
  const rolled = diceRolled(before, c);
  const total = plural(rolled, "die", "dice");
  return parts.length === 1 ? total : `${parts.join(" ")} = ${total}`;
}

/** The 6 faces the page rolls for `sprint`, from the run's seed: the same for every team. */
export function sprintFaces(seed: number, sprint: number): number[] {
  const rng = createRng(`flow-games:debt:${seed}:${sprint}`);
  return Array.from({ length: FACES }, () => rollDie(FACES, rng));
}

/** The lowest and highest total a team can type for `rolled` dice. */
export const typedRange = (rolled: number) => [rolled, FACES * rolled] as const;

export type DebtRoll = { kind: "seeded"; seed: number } | { kind: "typed"; total: number };

/**
 * The team's next sprint with these choices and this roll, or why not:
 * all its sprints played, a choice that breaks a rule, or a typed total
 * outside N to 6N for N dice.
 */
export function playSprint(
  team: DebtTeam,
  sprints: number,
  c: DebtChoice,
  roll: DebtRoll
): { ok: true; sprint: DebtSprint } | { ok: false; reason: string } {
  const next = nextSprint(team, sprints, c);
  if (!next.ok) return next;
  const { base } = next;
  if (roll.kind === "typed") {
    const [lo, hi] = typedRange(base.rolled);
    const total = wholeIn(roll.total, lo, hi);
    if (total === undefined)
      return {
        ok: false,
        reason: `With ${plural(base.rolled, "die", "dice")} the total is a whole number from ${lo} to ${hi}.`,
      };
    return { ok: true, sprint: { ...base, faces: null, typedTotal: total, value: total } };
  }
  const faces = sprintFaces(roll.seed, base.n);
  const value = faces.slice(0, base.rolled).reduce((t, f) => t + f, 0);
  return { ok: true, sprint: { ...base, faces, value } };
}

/** The team's next sprint's number, dice and debt with these choices, or why it can't be played. */
function nextSprint(
  team: DebtTeam,
  sprints: number,
  c: DebtChoice
):
  | { ok: true; base: Omit<DebtSprint, "faces" | "value" | "typedTotal"> }
  | { ok: false; reason: string } {
  const at = standing(team);
  if (at.next > sprints) return { ok: false, reason: ALL_SPRINTS };
  const problem = choiceProblem(at.diceBefore, at.automated, c);
  if (problem) return { ok: false, reason: problem };
  const automated = at.automated || c.automate;
  return {
    ok: true,
    base: {
      n: at.next,
      tidy: c.tidy,
      automate: c.automate,
      rush: c.rush,
      diceBefore: at.diceBefore,
      rolled: diceRolled(at.diceBefore, c),
      debtAfter: debtAfterSprint(at.debt, c, automated),
      automated,
    },
  };
}

/** One sprint of the never-invests line: its dice and its value. */
export interface BaselineSprint {
  n: number;
  dice: number;
  value: number;
}

/**
 * The never-invests line for the sprints a team played: no choices, debt
 * up 1 a sprint, the same faces the page rolled (or 3.5 a die where the
 * team typed its total, which makes the line "expected").
 */
export function baselineFor(team: Pick<DebtTeam, "played">): {
  sprints: BaselineSprint[];
  total: number;
  expected: boolean;
} {
  let debt = 0;
  let expected = false;
  const sprints = team.played.map((s) => {
    const dice = diceFromDebt(debt);
    debt += 1;
    if (!s.faces) expected = true;
    const value = s.faces ? s.faces.slice(0, dice).reduce((t, f) => t + f, 0) : dice * DIE_EXPECTED;
    return { n: s.n, dice, value };
  });
  return { sprints, total: sprints.reduce((t, s) => t + s.value, 0), expected };
}

/** A team's value delivered so far. */
export const teamValue = (team: Pick<DebtTeam, "played">) =>
  team.played.reduce((t, s) => t + s.value, 0);

/** One planned sprint for Amr's `compute_debt`. */
export interface PlannedSprint {
  sprint: number;
  tidy?: boolean;
  automate?: boolean;
  rush?: boolean;
}

/**
 * A whole game for one team, planned: the choices for each sprint listed
 * (none for the rest), rolled from `seed`, or worked out at 3.5 a die
 * without one. Refused, with the page's words, when a sprint breaks a rule.
 */
export function computeDebt(
  sprints: number,
  plan: readonly PlannedSprint[],
  seed?: number
):
  | {
      ok: true;
      played: DebtSprint[];
      total: number;
      baselineTotal: number;
      expected: boolean;
    }
  | { ok: false; reason: string } {
  const bySprint = new Map<number, DebtChoice>();
  for (const p of plan) {
    if (!Number.isInteger(p.sprint) || p.sprint < 1 || p.sprint > sprints)
      return { ok: false, reason: `Sprint ${p.sprint} isn't in a game of ${sprints} sprints.` };
    if (bySprint.has(p.sprint))
      return { ok: false, reason: `Sprint ${p.sprint} is planned twice.` };
    bySprint.set(p.sprint, {
      tidy: p.tidy === true,
      automate: p.automate === true,
      rush: p.rush === true,
    });
  }
  const team: DebtTeam = { played: [] };
  for (let n = 1; n <= sprints; n++) {
    const choice = bySprint.get(n) ?? NO_CHOICE;
    if (seed !== undefined) {
      const r = playSprint(team, sprints, choice, { kind: "seeded", seed });
      if (!r.ok) return { ok: false, reason: `Sprint ${n}: ${r.reason}` };
      team.played.push(r.sprint);
      continue;
    }
    // Worked out at 3.5 a die: no faces, the expected value.
    const r = nextSprint(team, sprints, choice);
    if (!r.ok) return { ok: false, reason: `Sprint ${n}: ${r.reason}` };
    team.played.push({ ...r.base, faces: null, value: r.base.rolled * DIE_EXPECTED });
  }
  const base = baselineFor(team);
  return {
    ok: true,
    played: team.played,
    total: teamValue(team),
    baselineTotal: base.total,
    expected: seed === undefined,
  };
}

/** "never investing would have delivered 52" (or "would be expected to deliver" after a typed total). */
function baselineWords(team: Pick<DebtTeam, "played">): string {
  const base = baselineFor(team);
  return `${base.expected ? "never investing would be expected to deliver" : "never investing would have delivered"} ${fmt(base.total)}`;
}

/** "Red delivered 61 over 10 sprints; never investing would have delivered 52." Empty before a sprint. */
export function teamLine(name: string, team: Pick<DebtTeam, "played">): string {
  if (team.played.length === 0) return "";
  return `${name} delivered ${fmt(teamValue(team))} over ${plural(team.played.length, "sprint")}; ${baselineWords(team)}.`;
}

/**
 * What changed, in a sentence: the team (of those that played) that
 * delivered the most, or every team that ties for it, against the
 * never-invests line over the same sprints. Empty before a sprint.
 */
export function debtTakeaway(teams: readonly { name: string; team: DebtTeam }[]): string {
  const played = teams.filter((t) => t.team.played.length > 0);
  if (played.length === 0) return "";
  if (played.length === 1) return teamLine(played[0].name, played[0].team);
  const best = played.reduce((a, b) => (teamValue(b.team) > teamValue(a.team) ? b : a));
  const over = (t: DebtTeam) => `over ${plural(t.played.length, "sprint")}; ${baselineWords(t)}`;
  // The dice are the same for every team, so the same choices tie.
  const tied = played.filter((t) => teamValue(t.team) === teamValue(best.team));
  if (tied.length === 1)
    return `${best.name} delivered the most: ${fmt(teamValue(best.team))} ${over(best.team)}.`;
  const same = tied.every((t) => over(t.team) === over(best.team)) ? ` ${over(best.team)}` : "";
  return `${listAnd(tied.map((t) => t.name))} delivered the most: ${fmt(teamValue(best.team))} each${same}.`;
}

/** The sprints a game can have: 6 to 12. */
export const DEBT_SPRINTS_RANGE = [6, FLOW_GAMES_LIMITS.sprints] as const;
