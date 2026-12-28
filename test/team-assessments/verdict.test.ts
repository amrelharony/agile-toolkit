// @vitest-environment node
/**
 * The verdict above a team check's results (lib/team-assessments/verdict):
 * the ladders walked from the base (with the too-few rule), the stage most
 * like the team or "between" two within 0.25, the lowest dimension (ties
 * to dimension order), Zombie Scrum's weakest sign of life, the
 * Manifesto's lowest statement, the fluent and not-yet zones in the
 * model's order, the Culture check's lean with its note, and nothing
 * scored. The example's rounds read as the example says.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { readTeamRounds } from "@/lib/team-assessments/rounds";
import { CULTURE_BANDS_NOTE, verdictLine } from "@/lib/team-assessments/verdict";
import { buildExample } from "@/app/(tools)/team-assessments/example";
import { check, every, teamRound } from "./fixtures";

const checks = new Map<string, AssessmentInstrument>();
beforeAll(async () => {
  for (const id of [
    "five-layers",
    "team-journey",
    "team-stage",
    "team-dynamics",
    "team-conditions",
    "ai-capabilities",
    "zombie-scrum",
    "manifesto",
    "fluency-zones",
    "westrum",
    "zombie-scrum-outside",
    "conflict-level",
  ]) {
    checks.set(id, await check(id));
  }
});

const c = (id: string) => checks.get(id)!;
const verdict = (id: string, targets: Record<string, number | null>) =>
  verdictLine(c(id), scoreRound(c(id), teamRound(c(id), targets)));

describe("ladders", () => {
  it("Five layers starts at the first layer from the base under 3.5", () => {
    expect(
      verdict("five-layers", { trust: 3.8, debate: 3.2, commit: 3, account: 2.5, results: 4 })
    ).toEqual({
      text: "Start with Open debate (3.2 of 5): it's the first layer from the base below 3.5.",
      dimensionId: "debate",
    });
  });

  it("says when every layer holds, and names layers with too few answers", () => {
    expect(verdict("five-layers", every(c("five-layers"), 4)).text).toBe(
      "Every layer is at 3.5 or more. Keep the base strong, starting with trust."
    );
    expect(
      verdict("five-layers", { trust: null, debate: 4, commit: 3, account: 2, results: 4 }).text
    ).toBe(
      "Start with Commitment (3 of 5): it's the first layer from the base below 3.5. Trust had too few answers to read."
    );
    expect(
      verdict("five-layers", { trust: null, debate: null, commit: 4, account: 4, results: 4 }).text
    ).toBe(
      "Every layer with enough answers is at 3.5 or more. Trust and Open debate had too few answers to read."
    );
  });

  it("Team journey names the first step still open", () => {
    expect(
      verdict("team-journey", {
        purpose: 4,
        trust: 3.6,
        goals: 3.4,
        commitment: 2,
        doing: 4,
        flow: 4,
        renewal: 4,
      })
    ).toEqual({ text: "First step still open: Goals (3.4 of 5).", dimensionId: "goals" });
    expect(verdict("team-journey", every(c("team-journey"), 3.5)).text).toBe(
      "Every step is at 3.5 or more."
    );
  });
});

describe("Team stage", () => {
  it("names the stage most like the team", () => {
    expect(
      verdict("team-stage", { forming: 2, storming: 4.1, norming: 3.5, performing: 2.2 })
    ).toEqual({ text: "Most like Storming (4.1 of 5).", dimensionId: "storming" });
  });

  it("says between two stages within 0.25, ties in stage order", () => {
    expect(
      verdict("team-stage", { forming: 2, storming: 3.6, norming: 3.8, performing: 2.2 }).text
    ).toBe("Between Norming and Storming: they're within 0.25 of each other.");
    expect(
      verdict("team-stage", { forming: 3.5, storming: 3.5, norming: 2, performing: 2 }).text
    ).toBe("Between Forming and Storming: they're within 0.25 of each other.");
  });
});

describe("the lowest", () => {
  it("names the lowest dimension, ties to dimension order", () => {
    expect(verdict("team-dynamics", { depend: 3, clarity: 2.4, meaning: 2.4, impact: 4 })).toEqual({
      text: "Start with Structure and clarity: it scored lowest (2.4 of 5).",
      dimensionId: "clarity",
    });
    expect(verdict("ai-capabilities", { ...every(c("ai-capabilities"), 4), data: 1.5 }).text).toBe(
      "Start with Healthy data: it scored lowest (1.5 of 5)."
    );
  });

  it("names Zombie Scrum's weakest sign of life", () => {
    expect(verdict("zombie-scrum", { needs: 3, release: 2.1, learning: 4, autonomy: 3 })).toEqual({
      text: "Weakest sign of life: Getting work to users (2.1 of 5).",
      dimensionId: "release",
    });
  });

  it("names the Manifesto check's lowest statement, in its own words", () => {
    const inst = c("manifesto");
    const round = teamRound(inst, { values: 4, principles: 4 });
    round.counts["principles-8"] = [2, 6, 2, 0, 0];
    const v = verdictLine(inst, scoreRound(inst, round));
    expect(v.text).toBe(
      "Lowest statement: “We work at a pace we could keep up for years.” (2 of 5)."
    );
    expect(v.dimensionId).toBeNull();
  });
});

describe("Fluency zones", () => {
  it("lists the fluent, usual and not-yet zones in the model's order", () => {
    expect(
      verdict("fluency-zones", {
        focusing: 3.6,
        delivering: 2.7,
        optimizing: 3,
        strengthening: 1.6,
      }).text
    ).toBe(
      "Fluent: Focusing. Usual, not yet under pressure: Optimizing. Not yet: Delivering, Strengthening."
    );
  });

  it("says all four, none, and which had too few answers", () => {
    const all = (score: number) => verdict("fluency-zones", every(c("fluency-zones"), score)).text;
    expect(all(3.5)).toBe("Fluent in all four zones.");
    // Everyone picks "Usually": a habit, but the model's fluency is under pressure.
    expect(all(3)).toBe("Usual in all four zones, not yet under pressure.");
    expect(all(3.4)).toBe("Usual in all four zones, not yet under pressure.");
    expect(all(2)).toBe("Not fluent in any zone yet.");
    expect(
      verdict("fluency-zones", {
        focusing: 3.5,
        delivering: null,
        optimizing: 2,
        strengthening: null,
      }).text
    ).toBe("Fluent: Focusing. Not yet: Optimizing. Too few answers: Delivering, Strengthening.");
    expect(all(2)).not.toMatch(/\b(up to|first|next)\b/);
  });

  it("needs every skill of a zone, and names the one that holds it back", () => {
    const inst = c("fluency-zones");
    const round = teamRound(inst, {
      focusing: 2,
      delivering: 4,
      optimizing: 2,
      strengthening: 2,
    });
    // Releases at will with few bugs, even under pressure; the code isn't easy to change.
    round.counts["delivering-3"] = [10, 0, 0, 0];
    const score = scoreRound(inst, round);
    const delivering = score.dimensions.find((d) => d.id === "delivering")!;
    expect(delivering).toMatchObject({ score: 3, level: 0, heldBy: ["delivering-3"] });
    expect(delivering.band?.label).toBe("Not yet fluent");
    expect(delivering.band?.toolId).toBe("dod-builder");
    expect(verdictLine(inst, score).text).toBe(
      "Not fluent in any zone yet. One skill holds Delivering back: “Our code stays easy to change as it grows.”"
    );
    // A zone that is low as a whole names no one skill.
    expect(score.dimensions.find((d) => d.id === "focusing")).not.toHaveProperty("heldBy");
  });

  /** Five people say "Usually" to every statement but those given. */
  const five = (over: Record<string, number[]>) => {
    const inst = c("fluency-zones");
    const round = teamRound(inst, every(inst, 3), {}, 5);
    const score = scoreRound(inst, { ...round, counts: { ...round.counts, ...over } });
    return {
      delivering: score.dimensions.find((d) => d.id === "delivering")!,
      text: verdictLine(inst, score).text,
    };
  };
  const UNDER_PRESSURE = [0, 0, 0, 5];

  it("isn't fluent while one skill never shows under pressure", () => {
    // It read "Fluent: Delivering", at 3.67 of 4.
    const { delivering, text } = five({
      "delivering-1": UNDER_PRESSURE,
      "delivering-2": UNDER_PRESSURE,
    });
    expect(delivering).toMatchObject({ level: 1, heldBy: ["delivering-3"] });
    expect(text).toBe(
      "Usual in all four zones, not yet under pressure. One skill holds Delivering back: “Our code stays easy to change as it grows.”"
    );
    // Four of five under pressure on each skill is fluent; two of five on the last one too.
    const most = [0, 0, 1, 4];
    const fluent = { "delivering-1": most, "delivering-2": most, "delivering-3": most };
    for (const last of [most, [0, 0, 3, 2]]) {
      expect(five({ ...fluent, "delivering-3": last }).text).toBe(
        "Fluent: Delivering. Usual, not yet under pressure: Focusing, Optimizing, Strengthening."
      );
    }
    expect(five({ ...fluent, "delivering-3": [0, 0, 4, 1] }).delivering.level).toBe(1);
  });

  it("names both skills when two hold a zone back", () => {
    expect(
      five({
        "delivering-1": UNDER_PRESSURE,
        "delivering-2": [0, 2, 3, 0],
        "delivering-3": [0, 3, 2, 0],
      }).text
    ).toBe(
      "Usual, not yet under pressure: Focusing, Optimizing, Strengthening. Not yet: Delivering. Two skills hold Delivering back: “Our code stays easy to change as it grows.” and “Few bugs reach the people who use our product.”"
    );
  });

  it("names no skill over one step of one person", () => {
    // Four of five say it is usual: it read "One skill holds Delivering back".
    const { delivering, text } = five({
      "delivering-1": [0, 0, 4, 1],
      "delivering-3": [0, 1, 4, 0],
    });
    expect(delivering).toMatchObject({ level: 1 });
    expect(delivering).not.toHaveProperty("heldBy");
    expect(text).toBe("Usual in all four zones, not yet under pressure.");
    // Four of five say sometimes: it holds the zone back.
    expect(
      five({ "delivering-1": UNDER_PRESSURE, "delivering-3": [0, 4, 1, 0] }).delivering
    ).toMatchObject({ level: 0, heldBy: ["delivering-3"] });
  });
});

describe("the Culture check", () => {
  it("leans to a band of ours, always with its note", () => {
    expect(verdict("westrum", every(c("westrum"), 4.2))).toEqual({
      text: "Leans rule-oriented, 4.2 of 7.",
      dimensionId: null,
      note: CULTURE_BANDS_NOTE,
    });
    expect(verdict("westrum", every(c("westrum"), 6)).text).toBe(
      "Leans performance-oriented, 6 of 7."
    );
    expect(verdict("westrum", every(c("westrum"), 2)).text).toBe("Leans power-oriented, 2 of 7.");
  });
});

describe("nothing to read", () => {
  it("says so when no dimension scores", () => {
    for (const id of ["five-layers", "team-stage", "fluency-zones", "westrum", "manifesto"]) {
      expect(verdict(id, every(c(id), null)).text).toBe(
        "Nothing in this round has enough answers to read."
      );
    }
  });
});

describe("P3.1b's checks", () => {
  /** A coach's own view: one answer (a point index) per level's three signals. */
  const viewOf = (answers: Record<string, readonly number[]>) => {
    const inst = c("conflict-level");
    const counts: Record<string, number[]> = {};
    for (const [level, picks] of Object.entries(answers)) {
      picks.forEach((p, i) => {
        const row = [0, 0, 0];
        row[p] = 1;
        counts[`${level}-${i + 1}`] = row;
      });
    }
    const round = teamRound(
      inst,
      {},
      {
        audience: "self",
        source: "self",
        responses: 1,
        minN: 1,
        counts,
      }
    );
    return verdictLine(inst, scoreRound(inst, round));
  };
  const none = [0, 0, 0];

  it("the stakeholders' set names its weakest area from outside", () => {
    expect(
      verdict("zombie-scrum-outside", { needs: 3.2, release: 2.6, learning: 3, autonomy: 3.4 })
    ).toEqual({
      text: "Weakest from outside: Getting work to users (2.6 of 5).",
      dimensionId: "release",
    });
  });

  it("Levels of conflict names the highest level whose signals show, from 2 of 3", () => {
    expect(viewOf({ l1: none, l2: [1, 2, 1], l3: [1, 1, 2], l4: [0, 1, 0], l5: none })).toEqual({
      text: "Signals reach level 3: Trying to win.",
      dimensionId: "l3",
    });
    // A level counts from "Now and then" on average: 1.67 isn't there yet.
    expect(viewOf({ l1: [1, 0, 1], l2: [1, 1, 1], l3: none, l4: none, l5: none })).toEqual({
      text: "Signals reach level 2: Protecting ourselves.",
      dimensionId: "l2",
    });
    // "Highest", not "unbroken": a high level shows even when one below it doesn't.
    expect(viewOf({ l1: none, l2: none, l3: none, l4: none, l5: [2, 2, 1] }).text).toBe(
      "Signals reach level 5: Out to harm."
    );
  });

  it("says so when no level shows clear signals", () => {
    expect(viewOf({ l1: none, l2: none, l3: none, l4: none, l5: none })).toEqual({
      text: "No level shows clear signals.",
      dimensionId: null,
    });
  });
});

describe("the example", () => {
  it("reads as the example says: Trust first, then Open debate, and Focusing fluent", () => {
    const rounds = readTeamRounds(buildExample(new Date(2026, 10, 30)));
    expect(rounds).toHaveLength(7);
    const text = (id: string) => {
      const r = rounds.find((x) => x.id === id)!;
      const inst = c(r.instrumentId);
      return verdictLine(inst, scoreRound(inst, r)).text;
    };
    expect(text("example-ta-five-layers-1")).toBe(
      "Start with Trust (3.33 of 5): it's the first layer from the base below 3.5."
    );
    expect(text("example-ta-five-layers-2")).toBe(
      "Start with Open debate (3.19 of 5): it's the first layer from the base below 3.5."
    );
    expect(text("example-ta-fluency-zones-1")).toBe(
      "Fluent: Focusing. Not yet: Delivering, Optimizing, Strengthening."
    );
    // P3.1b: the Zombie Scrum pair, and a coach's two views of one conflict.
    expect(text("example-ta-zombie-scrum-1")).toBe(
      "Weakest sign of life: Learning as we go (3 of 5)."
    );
    expect(text("example-ta-zombie-scrum-outside-1")).toBe(
      "Weakest from outside: Getting work to users (2.6 of 5)."
    );
    expect(text("example-ta-conflict-1")).toBe("Signals reach level 3: Trying to win.");
    expect(text("example-ta-conflict-2")).toBe("Signals reach level 2: Protecting ourselves.");
  });

  it("pairs the Zombie Scrum rounds, whose views differ on getting work to users", () => {
    const rounds = readTeamRounds(buildExample(new Date(2026, 10, 30)));
    const team = rounds.find((r) => r.id === "example-ta-zombie-scrum-1")!;
    const outside = rounds.find((r) => r.id === "example-ta-zombie-scrum-outside-1")!;
    expect(team.pairId).toBe(outside.pairId);
    expect(outside.audience).toBe("stakeholders");
    expect(outside.source).toBe("room");
    // The optional statement only two answered is held back.
    expect(outside.counts["learning-s2"]).toBeUndefined();
    const teamScore = scoreRound(c("zombie-scrum"), team);
    const outsideScore = scoreRound(c("zombie-scrum-outside"), outside);
    const release = (s: typeof teamScore) => s.dimensions.find((d) => d.id === "release")!.score;
    expect(release(teamScore)).toBeCloseTo(3.92, 2);
    expect(release(outsideScore)).toBeCloseTo(2.6, 5);
    // The newest team round still shows first: the views stay out of Results.
    const teamish = rounds.filter((r) => r.audience !== "self");
    expect(teamish[teamish.length - 1].id).toBe("example-ta-five-layers-2");
  });
});
