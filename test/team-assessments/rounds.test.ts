// @vitest-environment node
/**
 * Team Assessments' rounds (lib/team-assessments/rounds): the reader keeps
 * only the tool's checks at their own audience (the engine floors thin
 * rows), drops a pair off any check but Zombie Scrum's, and reads a stray
 * row as nothing; a write's problem in one sentence; the round a summary
 * compares with (same check, audience and example-ness, never the Compare
 * with pick); the summary's input holds scores only; and a send counts
 * only while its card or impediment is still there.
 */

import { beforeAll, describe, expect, it } from "vitest";
import type { AssessmentSummaryInput } from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound, HandoffLink } from "@/lib/stores/workspace-types";
import {
  addedLinks,
  earlierRounds,
  linkIsLive,
  linkTargetsOf,
  liveRoutes,
  previousRound,
  readTeamRounds,
  roundsLike,
  summaryInputFor,
  teamRoundProblem,
} from "@/lib/team-assessments/rounds";
import { exampleId } from "@/lib/utils/example-id";
import { check, every, teamRound } from "./fixtures";

let five: AssessmentInstrument;
let zombie: AssessmentInstrument;
let fluency: AssessmentInstrument;
beforeAll(async () => {
  five = await check("five-layers");
  zombie = await check("zombie-scrum");
  fluency = await check("fluency-zones");
});

const at = (id: string, date: string, o: Partial<AssessmentRound> = {}) =>
  teamRound(five, every(five, 3), {
    id,
    date,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...o,
  });

describe("readTeamRounds", () => {
  it("keeps the tool's team rounds, oldest first", () => {
    const rows = readTeamRounds([at("asmt_b", "2026-11-02"), at("asmt_a", "2026-10-01")]);
    expect(rows.map((r) => r.id)).toEqual(["asmt_a", "asmt_b"]);
  });

  it("drops another tool's rows, the hidden sample, junk and malformed rows", () => {
    const sample = { ...at("asmt_s", "2026-11-01"), instrumentId: "_sample", version: 2 };
    const other = { ...at("asmt_o", "2026-11-01"), toolId: "feedback-studio" as const };
    expect(readTeamRounds([sample, other, null, 7, "x", { id: "asmt_q" }])).toEqual([]);
    expect(readTeamRounds(undefined)).toEqual([]);
  });

  it("drops a one-person round and another audience's round of a team check", () => {
    const self = {
      ...at("asmt_self", "2026-11-01"),
      audience: "self" as const,
      source: "self" as const,
      responses: 1,
      minN: 1,
    };
    const stakeholders = { ...at("asmt_st", "2026-11-01"), audience: "stakeholders" as const };
    expect(readTeamRounds([self, stakeholders])).toEqual([]);
  });

  it("drops a round thinner than the check's floor, whatever minN it claims (the engine's floor)", () => {
    const thin = teamRound(five, every(five, 3), { id: "asmt_thin", minN: 3 }, 4);
    expect(readTeamRounds([thin])).toEqual([]);
    const fine = teamRound(fluency, every(fluency, 3), { id: "asmt_fine", minN: 1 }, 4);
    const [read] = readTeamRounds([fine]);
    expect(read.minN).toBe(3);
  });

  it("keeps a pair on the Zombie Scrum check only", () => {
    const paired = teamRound(zombie, every(zombie, 3), { id: "asmt_z", pairId: "pair_1" });
    const stray = at("asmt_f", "2026-11-02", { pairId: "pair_2" });
    const [f, z] = readTeamRounds([stray, { ...paired, date: "2026-11-03" }]);
    expect(z.pairId).toBe("pair_1");
    expect(f.id).toBe("asmt_f");
    expect("pairId" in f).toBe(false);
  });
});

describe("teamRoundProblem", () => {
  const ok = { instrumentId: "five-layers", audience: "team" as const, date: "2026-11-02" };
  it("passes a team round dated today or earlier", () => {
    expect(teamRoundProblem(ok, "2026-11-02")).toBeNull();
    expect(teamRoundProblem({ ...ok, pairId: "p" }, "2026-11-02")).toBe(
      "Only Zombie Scrum rounds can be paired."
    );
    expect(
      teamRoundProblem({ ...ok, instrumentId: "zombie-scrum", pairId: "p" }, "2026-11-02")
    ).toBeNull();
  });

  it("refuses another tool's check, one person, another audience and the future", () => {
    expect(teamRoundProblem({ ...ok, instrumentId: "_sample" }, "2026-11-02")).toBe(
      "That isn't one of Team Assessments' checks."
    );
    expect(teamRoundProblem({ ...ok, audience: "self" }, "2026-11-02")).toBe(
      "This check is answered by the team, not one person."
    );
    expect(teamRoundProblem({ ...ok, audience: "stakeholders" }, "2026-11-02")).toBe(
      "Stakeholder rounds belong to the stakeholders' set."
    );
    expect(teamRoundProblem(ok, "2026-11-01")).toBe("A round can't be dated in the future.");
    expect(teamRoundProblem({ ...ok, date: "2026-02-30" }, "2026-11-01")).toBe("Pick a day.");
  });
});

describe("the round before", () => {
  it("is the same check's and audience's, examples with examples, real with real", () => {
    const rounds = readTeamRounds([
      at("asmt_1", "2026-08-01"),
      teamRound(fluency, every(fluency, 3), { id: "asmt_fl", date: "2026-09-01" }),
      at(exampleId("ex"), "2026-09-15"),
      at("asmt_2", "2026-10-01"),
      at("asmt_3", "2026-11-01"),
    ]);
    const third = rounds.find((r) => r.id === "asmt_3")!;
    expect(previousRound(third, rounds)?.id).toBe("asmt_2");
    expect(earlierRounds(third, rounds).map((r) => r.id)).toEqual(["asmt_2", "asmt_1"]);
    expect(previousRound(rounds[0], rounds)).toBeNull();
    const ex = rounds.find((r) => r.id === exampleId("ex"))!;
    expect(previousRound(ex, rounds)).toBeNull();
    expect(roundsLike(third, rounds).map((r) => r.id)).toEqual(["asmt_1", "asmt_2", "asmt_3"]);
  });
});

describe("summaryInputFor", () => {
  it("holds scores only: no round name, note, date, sprint, pair or summary", () => {
    const planted = teamRound(zombie, every(zombie, 2.5), {
      id: "asmt_planted",
      name: "Planted round name",
      note: "Planted note",
      sprintId: "spr_planted",
      pairId: "pair_planted",
      summary: {
        text: "Planted summary",
        focus: [],
        source: "fallback",
        at: "2026-11-02T10:00:00.000Z",
      },
      date: "2026-11-02",
    });
    const before = teamRound(zombie, every(zombie, 3.5), {
      id: "asmt_before",
      date: "2026-10-01",
    });
    const rounds = readTeamRounds([before, planted]);
    const { input, previous } = summaryInputFor(zombie, rounds[1], rounds);
    expect(previous).not.toBeNull();
    const text = JSON.stringify(input);
    expect(text).not.toMatch(/Planted|spr_planted|pair_planted|2026-11-02/);
    const keys: (keyof AssessmentSummaryInput)[] = [
      "instrumentId",
      "version",
      "audience",
      "responses",
      "scale",
      "dimensions",
      "items",
      "compare",
    ];
    expect(Object.keys(input).sort()).toEqual([...keys].sort());
    expect(input.compare).toBe("previous");
    expect(input.dimensions.every((d) => d.delta === -1)).toBe(true);
  });

  it("compares with nothing for a check's first round, and never with the stakeholders", () => {
    const rounds = readTeamRounds([teamRound(five, every(five, 4), { id: "asmt_only" })]);
    const { input } = summaryInputFor(five, rounds[0], rounds);
    expect(input.compare).toBeUndefined();
    // The ladder's result (the top layer reached) goes in by id.
    expect(input.leading).toEqual(["results"]);
  });
});

describe("sends", () => {
  const link = (route: HandoffLink["route"], targetId: string): HandoffLink => ({
    route,
    targetId,
    at: "2026-11-02T10:00:00.000Z",
  });

  it("counts a send only while its card or impediment is there", () => {
    const targets = linkTargetsOf({
      boards: [{ id: "b1", cards: [{ id: "c1" }, { id: "c2", done: true }] }, null, { cards: 5 }],
      impediments: [{ id: "i1" }, "junk"],
    });
    expect(linkIsLive(link("retro-topic", "c1"), targets)).toBe(true);
    expect(linkIsLive(link("retro-action", "c2"), targets)).toBe(true);
    expect(linkIsLive(link("retro-topic", "gone"), targets)).toBe(false);
    expect(linkIsLive(link("impediment", "i1"), targets)).toBe(true);
    expect(linkIsLive(link("impediment", "gone"), targets)).toBe(false);
    expect(linkIsLive(link("kanban", "c1"), targets)).toBe(false);
    expect(
      liveRoutes(
        [link("retro-topic", "c1"), link("retro-topic", "c2"), link("impediment", "gone")],
        targets
      )
    ).toEqual(["retro-topic"]);
    expect(liveRoutes(undefined, targets)).toEqual([]);
  });

  it("finds the links a send added", () => {
    const a = link("retro-topic", "c1");
    const b = link("impediment", "i1");
    expect(addedLinks([a], [a, b])).toEqual([b]);
    expect(addedLinks(undefined, [a])).toEqual([a]);
    expect(addedLinks([a, b], [a])).toEqual([]);
  });
});
