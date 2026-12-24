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
  defaultPartner,
  earlierRounds,
  isConflictView,
  linkIsLive,
  linkTargetsOf,
  liveRoutes,
  otherHalf,
  pairCandidates,
  pairIdFor,
  pairOf,
  pairProblem,
  previousRound,
  readTeamRounds,
  roundsLike,
  summaryInputFor,
  teamRoundProblem,
} from "@/lib/team-assessments/rounds";
import { exampleId } from "@/lib/utils/example-id";
import { check, conflictView, every, stakeholdersRound, teamRound } from "./fixtures";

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

  it("counts an action sent while a copy of it is open on a later retro", () => {
    // The retro it was first sent to was deleted: the Send button follows the copy too.
    const targets = linkTargetsOf({ boards: [{ cards: [{ id: "c2", carriedFrom: "c1" }] }] });
    expect(liveRoutes([link("retro-action", "c1")], targets)).toEqual(["retro-action"]);
  });

  it("finds the links a send added", () => {
    const a = link("retro-topic", "c1");
    const b = link("impediment", "i1");
    expect(addedLinks([a], [a, b])).toEqual([b]);
    expect(addedLinks(undefined, [a])).toEqual([a]);
    expect(addedLinks([a, b], [a])).toEqual([]);
  });
});

/* ── P3.1b: the stakeholders' set, a coach's own views and pairs ─────── */

describe("P3.1b rounds", () => {
  let outside: AssessmentInstrument;
  let conflict: AssessmentInstrument;
  beforeAll(async () => {
    outside = await check("zombie-scrum-outside");
    conflict = await check("conflict-level");
  });

  const team = (id: string, date: string, o: Partial<AssessmentRound> = {}) =>
    teamRound(zombie, every(zombie, 3), {
      id,
      date,
      createdAt: `${date}T10:00:00.000Z`,
      updatedAt: `${date}T10:00:00.000Z`,
      ...o,
    });
  const out = (id: string, date: string, o: Partial<AssessmentRound> = {}) =>
    stakeholdersRound(outside, every(outside, 3), {
      id,
      date,
      createdAt: `${date}T11:00:00.000Z`,
      updatedAt: `${date}T11:00:00.000Z`,
      ...o,
    });

  it("reads a stakeholders' round of the outside set, never of a team check, and never a team round of it", () => {
    const ok = out("asmt_o", "2026-11-01");
    const wrongCheck = { ...ok, id: "asmt_w", instrumentId: "zombie-scrum" };
    const teamOfOutside = { ...ok, id: "asmt_t", audience: "team" as const };
    expect(readTeamRounds([ok, wrongCheck, teamOfOutside]).map((r) => r.id)).toEqual(["asmt_o"]);
  });

  it("reads a coach's own view as one answer per statement, and drops any summary or send", () => {
    const view = conflictView(
      conflict,
      { l3: [1, 1, 1] },
      {
        summary: {
          text: "Stray.",
          focus: [],
          source: "fallback",
          at: "2026-11-02T10:00:00.000Z",
        },
        sentTo: [{ route: "retro-topic", targetId: "c1", at: "2026-11-02T10:00:00.000Z" }],
        pairId: "pair_x",
      }
    );
    const [read] = readTeamRounds([view]);
    expect(read.id).toBe("asmt_view001");
    expect(isConflictView(read)).toBe(true);
    expect("summary" in read).toBe(false);
    expect("sentTo" in read).toBe(false);
    expect("pairId" in read).toBe(false);
  });

  it("drops a conflict round that isn't one person's own", () => {
    const view = conflictView(conflict, {});
    const many = { ...view, id: "asmt_m", audience: "team" as const, responses: 5, minN: 3 };
    const twice = { ...view, id: "asmt_2", counts: { ...view.counts, "l1-1": [2, 0, 0] } };
    const byRoom = { ...view, id: "asmt_r", source: "room" as const };
    const read = readTeamRounds([view, many, twice, byRoom]);
    // An answer counted twice can't be one person's: that statement is dropped, the view kept.
    expect(read.map((r) => r.id)).toEqual(["asmt_view001", "asmt_2"]);
    expect(read[1].counts["l1-1"]).toBeUndefined();
    expect(read[1].counts["l1-2"]).toEqual([1, 0, 0]);
  });

  it("refuses a conflict round of more than one person, and a view without its situation", () => {
    const view = { instrumentId: "conflict-level", audience: "self" as const, date: "2026-11-02" };
    expect(teamRoundProblem({ ...view, name: "Office move" }, "2026-11-02")).toBeNull();
    expect(teamRoundProblem({ ...view, audience: "team" }, "2026-11-02")).toBe(
      "Levels of conflict is answered by one person."
    );
    expect(teamRoundProblem({ ...view, name: "  " }, "2026-11-02")).toBe(
      "Name the situation first."
    );
    expect(
      teamRoundProblem(
        { instrumentId: "zombie-scrum-outside", audience: "stakeholders", date: "2026-11-02" },
        "2026-11-02"
      )
    ).toBeNull();
    expect(
      teamRoundProblem(
        { instrumentId: "zombie-scrum-outside", audience: "team", date: "2026-11-02" },
        "2026-11-02"
      )
    ).toBe("The stakeholders' set is answered by stakeholders, not the team.");
    expect(
      teamRoundProblem(
        {
          instrumentId: "zombie-scrum-outside",
          audience: "stakeholders",
          date: "2026-11-02",
          pairId: "p",
        },
        "2026-11-02"
      )
    ).toBeNull();
  });

  it("pairs a team round with its stakeholders' round through a shared pairId, newest partner first", () => {
    const t = team("asmt_t", "2026-10-01", { pairId: "pair_1" });
    const o1 = out("asmt_o1", "2026-10-02", { pairId: "pair_1" });
    const o2 = out("asmt_o2", "2026-10-03", { pairId: "pair_1" });
    const rounds = readTeamRounds([t, o1, o2]);
    expect(pairOf(rounds[0], rounds)?.id).toBe("asmt_o2");
    expect(pairOf(rounds[1], rounds)?.id).toBe("asmt_t");
    expect(otherHalf("zombie-scrum")).toBe("zombie-scrum-outside");
    expect(otherHalf("zombie-scrum-outside")).toBe("zombie-scrum");
    expect(otherHalf("five-layers")).toBeNull();
  });

  it("reads a deleted partner, another check, the same audience or an example as unpaired", () => {
    const t = team("asmt_t", "2026-10-01", { pairId: "pair_1" });
    const alone = readTeamRounds([t]);
    expect(pairOf(alone[0], alone)).toBeNull();
    const sameAudience = team("asmt_t2", "2026-10-02", { pairId: "pair_1" });
    const both = readTeamRounds([t, sameAudience]);
    expect(pairOf(both[0], both)).toBeNull();
    const ex = out(exampleId("o"), "2026-10-02", { pairId: "pair_1" });
    const mixed = readTeamRounds([t, ex]);
    expect(pairOf(mixed[0], mixed)).toBeNull();
    const f = at("asmt_f", "2026-10-02");
    expect(pairOf(f, [f])).toBeNull();
  });

  it("says why two rounds can't be paired", () => {
    const t = team("asmt_t", "2026-10-01");
    const o = out("asmt_o", "2026-10-02");
    const rounds = readTeamRounds([t, o]);
    expect(pairProblem(rounds[0], rounds[1], rounds)).toBeNull();
    expect(pairProblem(rounds[0], undefined, rounds)).toBe("That round isn't there any more.");
    expect(pairProblem(rounds[0], rounds[0], rounds)).toBe("A round can't be paired with itself.");
    const f = at("asmt_f", "2026-10-02");
    expect(pairProblem(rounds[0], f, rounds)).toBe(
      "Only a team round and a stakeholders' round of the Zombie Scrum check can be paired."
    );
    const ex = out(exampleId("o"), "2026-10-02");
    expect(pairProblem(rounds[0], ex, rounds)).toBe("Example rounds can't be paired.");

    // Already paired with a third round that still exists, on either side.
    const t2 = team("asmt_t2", "2026-10-05", { pairId: "pair_9" });
    const o9 = out("asmt_o9", "2026-10-06", { pairId: "pair_9" });
    const taken = readTeamRounds([t, o, t2, o9]);
    const get = (id: string) => taken.find((r) => r.id === id)!;
    expect(pairProblem(get("asmt_t"), get("asmt_o9"), taken)).toBe(
      "That round is already paired with another."
    );
    expect(pairProblem(get("asmt_t2"), get("asmt_o"), taken)).toBe(
      "This round is already paired with another. Unpair it first."
    );
    expect(pairProblem(get("asmt_t2"), get("asmt_o9"), taken)).toBeNull();
  });

  it("gives both rows the partner's pairId, else the round's, else a new one", () => {
    expect(pairIdFor({ pairId: "pair_r" }, { pairId: "pair_p" })).toBe("pair_p");
    expect(pairIdFor({ pairId: "pair_r" }, {})).toBe("pair_r");
    expect(pairIdFor({}, {})).toMatch(/^pair_[A-Za-z0-9_-]{8}$/);
  });

  it("offers the other half's real, unpaired rounds, newest first, and the newest of 60 days by default", () => {
    const old = team("asmt_old", "2026-08-01");
    const t1 = team("asmt_t1", "2026-10-01");
    const t2 = team("asmt_t2", "2026-10-20", { pairId: "pair_2" });
    const o2 = out("asmt_o2", "2026-10-21", { pairId: "pair_2" });
    const ex = team(exampleId("t"), "2026-10-25");
    const rounds = readTeamRounds([old, t1, t2, o2, ex]);
    expect(pairCandidates("zombie-scrum-outside", rounds).map((r) => r.id)).toEqual([
      "asmt_t1",
      "asmt_old",
    ]);
    expect(pairCandidates("zombie-scrum", rounds)).toEqual([]);
    expect(pairCandidates("five-layers", rounds)).toEqual([]);
    expect(defaultPartner(rounds, "2026-11-02")?.id).toBe("asmt_t1");
    expect(defaultPartner(rounds, "2027-01-15")).toBeNull();
    expect(defaultPartner(rounds, "")).toBeNull();
  });
});
