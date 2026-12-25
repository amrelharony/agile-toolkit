// @vitest-environment node
/**
 * The debt dice game's rules: dice from debt with a floor of 1, what each
 * choice costs, automating once, rushing, rush refused with an investment,
 * a choice refused when no die would be left, the faces replayed from the
 * seed (the same for every team), typed totals from N to 6N, the
 * never-invests line, and the expected totals over 10 sprints (133, 168,
 * 157.5 and 105).
 */

import { describe, expect, it } from "vitest";
import {
  ALL_SPRINTS,
  ALREADY_AUTOMATED,
  NOT_ENOUGH_DICE,
  NO_CHOICE,
  RUSH_NO_INVEST,
  baselineFor,
  choiceProblem,
  choiceStates,
  computeDebt,
  debtAfterSprint,
  debtTakeaway,
  diceFromDebt,
  diceLine,
  diceRolled,
  playSprint,
  sprintFaces,
  standing,
  teamLine,
  typedRange,
  type DebtChoice,
} from "@/lib/flow-games/dice-of-debt";
import type { DebtTeam } from "@/lib/flow-games/state";

const c = (over: Partial<DebtChoice> = {}): DebtChoice => ({ ...NO_CHOICE, ...over });

/** A team that played `n` sprints with no choices, from seed 5. */
function plain(n: number): DebtTeam {
  const team: DebtTeam = { played: [] };
  for (let i = 0; i < n; i++) {
    const r = playSprint(team, 12, c(), { kind: "seeded", seed: 5 });
    if (!r.ok) throw new Error(r.reason);
    team.played.push(r.sprint);
  }
  return team;
}

describe("the dice and the debt", () => {
  it("takes a die for every full 3 points of debt, never below 1", () => {
    expect([0, 2, 3, 5, 6, 9, 12, 15, 40].map(diceFromDebt)).toEqual([5, 5, 4, 4, 3, 2, 1, 1, 1]);
  });

  it("charges each choice: tidy 1 die, automate 2, rush gives 1", () => {
    expect(diceRolled(5, c())).toBe(5);
    expect(diceRolled(5, c({ tidy: true }))).toBe(4);
    expect(diceRolled(5, c({ automate: true }))).toBe(3);
    expect(diceRolled(5, c({ tidy: true, automate: true }))).toBe(2);
    expect(diceRolled(5, c({ rush: true }))).toBe(6);
  });

  it("grows debt by 1 until automated, tidy takes 3 off (to 0), rush adds 2", () => {
    expect(debtAfterSprint(4, c(), false)).toBe(5);
    expect(debtAfterSprint(4, c(), true)).toBe(4);
    expect(debtAfterSprint(2, c({ tidy: true }), false)).toBe(1);
    expect(debtAfterSprint(4, c({ rush: true }), false)).toBe(7);
  });

  it("says the dice in words", () => {
    expect(diceLine(0, c())).toBe("5 dice");
    expect(diceLine(3, c({ tidy: true }))).toBe("5 dice − 1 for debt − 1 to tidy up = 3 dice");
    expect(diceLine(0, c({ rush: true }))).toBe("5 dice + 1 to rush = 6 dice");
    expect(diceLine(14, c())).toBe("5 dice − 4 for debt = 1 die");
  });
});

describe("the choices", () => {
  it("refuses rush with tidy or automate, a second automate, and no die left", () => {
    expect(choiceProblem(5, false, c({ rush: true, tidy: true }))).toBe(RUSH_NO_INVEST);
    expect(choiceProblem(5, false, c({ rush: true, automate: true }))).toBe(RUSH_NO_INVEST);
    expect(choiceProblem(5, true, c({ automate: true }))).toBe(ALREADY_AUTOMATED);
    expect(choiceProblem(2, false, c({ automate: true }))).toBe(NOT_ENOUGH_DICE);
    expect(choiceProblem(1, false, c({ tidy: true }))).toBe(NOT_ENOUGH_DICE);
    expect(choiceProblem(3, false, c({ tidy: true, automate: true }))).toBe(NOT_ENOUGH_DICE);
    expect(choiceProblem(4, false, c({ tidy: true, automate: true }))).toBeNull();
  });

  it("disables each box the page can't tick, with its reason, and never a ticked one", () => {
    expect(choiceStates(5, false, c())).toEqual({ tidy: null, automate: null, rush: null });
    expect(choiceStates(5, false, c({ rush: true }))).toEqual({
      tidy: RUSH_NO_INVEST,
      automate: RUSH_NO_INVEST,
      rush: null,
    });
    expect(choiceStates(5, false, c({ tidy: true })).rush).toBe(RUSH_NO_INVEST);
    expect(choiceStates(2, false, c())).toEqual({
      tidy: null,
      automate: NOT_ENOUGH_DICE,
      rush: null,
    });
    expect(choiceStates(3, false, c({ tidy: true })).automate).toBe(NOT_ENOUGH_DICE);
    expect(choiceStates(5, true, c()).automate).toBe(ALREADY_AUTOMATED);
  });
});

describe("a sprint", () => {
  it("rolls 6 faces from the seed, the same for every team, and uses the first N", () => {
    const faces = sprintFaces(5, 1);
    expect(faces).toHaveLength(6);
    expect(faces.every((f) => Number.isInteger(f) && f >= 1 && f <= 6)).toBe(true);
    expect(sprintFaces(5, 1)).toEqual(faces);
    const team: DebtTeam = { played: [] };
    const r = playSprint(team, 10, c({ tidy: true }), { kind: "seeded", seed: 5 });
    expect(r.ok && r.sprint).toMatchObject({
      n: 1,
      diceBefore: 5,
      rolled: 4,
      faces,
      value: faces.slice(0, 4).reduce((t, f) => t + f, 0),
      debtAfter: 1,
      automated: false,
    });
  });

  it("takes a typed total from N to 6N for N dice", () => {
    expect(typedRange(3)).toEqual([3, 18]);
    const team: DebtTeam = { played: [] };
    expect(playSprint(team, 10, c(), { kind: "typed", total: 4 })).toEqual({
      ok: false,
      reason: "With 5 dice the total is a whole number from 5 to 30.",
    });
    expect(playSprint(team, 10, c(), { kind: "typed", total: 31 }).ok).toBe(false);
    const r = playSprint(team, 10, c(), { kind: "typed", total: 21 });
    expect(r.ok && r.sprint).toMatchObject({ faces: null, typedTotal: 21, value: 21 });
  });

  it("automates once, stopping the debt from that sprint on", () => {
    const team: DebtTeam = { played: [] };
    const first = playSprint(team, 10, c({ automate: true }), { kind: "seeded", seed: 1 });
    expect(first.ok && first.sprint).toMatchObject({ rolled: 3, debtAfter: 0, automated: true });
    if (first.ok) team.played.push(first.sprint);
    expect(standing(team)).toMatchObject({ next: 2, debt: 0, automated: true, automatedIn: 1 });
    expect(playSprint(team, 10, c({ automate: true }), { kind: "seeded", seed: 1 })).toEqual({
      ok: false,
      reason: ALREADY_AUTOMATED,
    });
    const second = playSprint(team, 10, c(), { kind: "seeded", seed: 1 });
    expect(second.ok && second.sprint).toMatchObject({ debtAfter: 0, automated: true });
  });

  it("refuses a sprint past the game's last", () => {
    expect(playSprint(plain(6), 6, c(), { kind: "seeded", seed: 5 })).toEqual({
      ok: false,
      reason: ALL_SPRINTS,
    });
  });
});

describe("never investing, and the expected totals", () => {
  it("replays the same faces with the never-invests dice", () => {
    const team: DebtTeam = { played: [] };
    for (let n = 0; n < 4; n++) {
      const r = playSprint(team, 10, c({ rush: true }), { kind: "seeded", seed: 9 });
      if (r.ok) team.played.push(r.sprint);
    }
    const base = baselineFor(team);
    expect(base.expected).toBe(false);
    expect(base.sprints.map((s) => s.dice)).toEqual([5, 5, 5, 4]);
    expect(base.sprints[3].value).toBe(
      sprintFaces(9, 4)
        .slice(0, 4)
        .reduce((t, f) => t + f, 0)
    );
    // A plain team is its own never-invests line.
    const same = plain(5);
    expect(baselineFor(same).total).toBe(same.played.reduce((t, s) => t + s.value, 0));
  });

  it("expects 3.5 a die once a team typed a total", () => {
    const team: DebtTeam = { played: [] };
    const r = playSprint(team, 10, c(), { kind: "typed", total: 20 });
    if (r.ok) team.played.push(r.sprint);
    expect(baselineFor(team)).toMatchObject({ expected: true, total: 17.5 });
    expect(teamLine("Red", team)).toBe(
      "Red delivered 20 over 1 sprint; never investing would be expected to deliver 17.5."
    );
  });

  it("works out 133, 168, 157.5 and 105 over 10 sprints at 3.5 a die", () => {
    const total = (plan: Parameters<typeof computeDebt>[1]) => {
      const r = computeDebt(10, plan);
      return r.ok ? [r.total, r.baselineTotal, r.expected] : r.reason;
    };
    expect(total([])).toEqual([133, 133, true]);
    expect(total([{ sprint: 1, automate: true }])).toEqual([168, 133, true]);
    expect(
      total([
        { sprint: 3, tidy: true },
        { sprint: 6, tidy: true },
        { sprint: 9, tidy: true },
      ])
    ).toEqual([157.5, 133, true]);
    expect(total(Array.from({ length: 10 }, (_, i) => ({ sprint: i + 1, rush: true })))).toEqual([
      105,
      133,
      true,
    ]);
  });

  it("refuses a plan that breaks the rules, with the page's words", () => {
    expect(computeDebt(10, [{ sprint: 2, rush: true, tidy: true }])).toEqual({
      ok: false,
      reason: `Sprint 2: ${RUSH_NO_INVEST}`,
    });
    expect(
      computeDebt(10, [
        { sprint: 1, automate: true },
        { sprint: 2, automate: true },
      ])
    ).toEqual({ ok: false, reason: `Sprint 2: ${ALREADY_AUTOMATED}` });
    expect(computeDebt(6, [{ sprint: 7 }])).toEqual({
      ok: false,
      reason: "Sprint 7 isn't in a game of 6 sprints.",
    });
    expect(computeDebt(6, [{ sprint: 1 }, { sprint: 1 }])).toEqual({
      ok: false,
      reason: "Sprint 1 is planned twice.",
    });
    // Seeded: real faces, and the same never-invests line for the same seed.
    const a = computeDebt(10, [{ sprint: 1, automate: true }], 4);
    const b = computeDebt(10, [], 4);
    expect(a.ok && b.ok && a.baselineTotal).toBe(b.ok && b.total);
    expect(a.ok && a.expected).toBe(false);
  });

  it("says which team delivered the most against never investing", () => {
    const red = plain(3);
    const blue: DebtTeam = { played: [] };
    expect(
      debtTakeaway([
        { name: "Red", team: red },
        { name: "Blue", team: blue },
      ])
    ).toBe(teamLine("Red", red));
    expect(debtTakeaway([{ name: "Blue", team: blue }])).toBe("");
  });

  it("names every team that ties for the most", () => {
    const line = debtTakeaway([
      { name: "Red", team: plain(3) },
      { name: "Blue", team: plain(3) },
      { name: "Green", team: plain(2) },
    ]);
    expect(line).toMatch(
      /^Red and Blue delivered the most: \d+ each over 3 sprints; never investing would/
    );
  });
});
