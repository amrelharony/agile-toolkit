// @vitest-environment node
/**
 * lib/management-kit/live.ts — the motivators' and the values' rounds on the
 * kit's vote room: the ten cards as a rank sheet and the change round as a
 * scale on three points, both passing the room's own checks with ids the
 * wire accepts; a revealed rank round as the team's view (points only); the
 * change round's counts on a team view (a withheld card kept out); the
 * shortlist as a rank sheet at its caps, and its points on the set, the
 * counted hands dropped. Nothing per person is written.
 */

import { describe, expect, it } from "vitest";
import {
  MOTIVATOR_CHANGE_ID,
  MOTIVATOR_SHEET_ID,
  applyChangeResult,
  applyValuesRank,
  motivatorChangeQuestionnaire,
  motivatorRankSheet,
  teamSortFromRank,
  valuesRankSheet,
  valuesSheetId,
} from "@/lib/management-kit/live";
import { valueMeaning, valueName } from "@/lib/management-kit/sorts";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { VOTE_LIMITS, questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import { rankSheetProblem, type RankRoundResult } from "@/lib/realtime/vote-room/rank";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import {
  MOTIVATOR_IDS,
  VALUES_DECK_IDS,
  type MotivatorSort,
  type TeamValueSet,
} from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";

const rank = (over: Partial<RankRoundResult>): RankRoundResult => ({
  kind: "rank",
  roundId: "round_1",
  tool: "management-kit",
  sheetId: MOTIVATOR_SHEET_ID,
  title: "t",
  closedAt: AT,
  minN: 3,
  ballots: 4,
  source: "live",
  options: [],
  ...over,
});

describe("the motivators' rounds", () => {
  it("asks the ten cards in a rank sheet the room accepts, each meaning as its hint", () => {
    const sheet = motivatorRankSheet();
    expect(sheet.options).toHaveLength(VOTE_LIMITS.maxRankOptions);
    expect(sheet.options.map((o) => o.id)).toEqual([...MOTIVATOR_IDS]);
    expect(sheet.options.every((o) => o.hint && ID_RE.test(o.id))).toBe(true);
    expect(rankSheetProblem(sheet)).toBeNull();
    expect(JSON.stringify(sheet).length).toBeLessThan(4_000);
  });

  it("asks the change round on three points, titled with the change cut to 120", () => {
    expect(motivatorChangeQuestionnaire("  ")).toBeNull();
    const q = motivatorChangeQuestionnaire("x".repeat(300))!;
    expect(q.id).toBe(MOTIVATOR_CHANGE_ID);
    expect(q.title.length).toBeLessThanOrEqual(VOTE_LIMITS.maxTitleChars);
    expect(q.scale.points).toEqual([
      { value: -1, label: "Less of it" },
      { value: 0, label: "No change" },
      { value: 1, label: "More of it" },
    ]);
    expect(q.questions.map((x) => x.id)).toEqual([...MOTIVATOR_IDS]);
    expect([q.id, q.scale.id, ...q.questions.map((x) => x.id)].every((id) => ID_RE.test(id))).toBe(
      true
    );
    expect(questionnaireProblem(q)).toBeNull();
  });

  it("makes the team's view from a revealed rank round: points, ballots, the order", () => {
    const options = MOTIVATOR_IDS.map((id, i) => ({ id, text: id, points: i === 3 ? 36 : i }));
    const team = teamSortFromRank(rank({ options }), "mot_t", AT, "2026-11-20")!;
    expect(team).toMatchObject({ kind: "team", source: "room", ballots: 4 });
    expect(team.order[0]).toBe("mastery");
    expect(team.points).toEqual(options.map((o) => o.points));
    expect(JSON.stringify(team)).not.toMatch(/person|teamMemberId/);
    expect(teamSortFromRank(rank({ options, sheetId: "other" }), "x", AT, "d")).toBeNull();
    expect(teamSortFromRank(rank({ options: options.slice(1) }), "x", AT, "d")).toBeNull();
  });

  it("adds the change round's less, same and more to a team view, a withheld card kept out", () => {
    const base: MotivatorSort = {
      id: "mot_t",
      kind: "team",
      date: "2026-11-20",
      order: [...MOTIVATOR_IDS],
      createdAt: AT,
      updatedAt: AT,
    };
    const q = motivatorChangeQuestionnaire("New office")!;
    const result: VoteRoundResult = {
      roundId: "r",
      tool: "management-kit",
      questionnaireId: q.id,
      title: q.title,
      scale: q.scale,
      closedAt: AT,
      minN: 3,
      ballots: 4,
      source: "facilitator",
      questions: q.questions.map((x, i) => ({
        id: x.id,
        text: x.text,
        responses: i === 0 ? 2 : 4,
        distribution: i === 0 ? null : [1, 2, 1],
      })),
    };
    const out = applyChangeResult(base, result, "New office, from May", AT)!;
    expect(out.withheld).toBe(1);
    expect(out.sort.change).toBe("New office, from May");
    expect(out.sort.changeBallots).toBe(4);
    expect(out.sort.changeCounts?.curiosity).toBeUndefined();
    expect(out.sort.changeCounts?.honour).toEqual([1, 2, 1]);
    const none = {
      ...result,
      questions: result.questions.map((x) => ({ ...x, distribution: null })),
    };
    expect(applyChangeResult(base, none, "x", AT)).toBeNull();
    expect(applyChangeResult(base, { ...result, questionnaireId: "dlg:x" }, "x", AT)).toBeNull();
  });
});

describe("the values' round", () => {
  const set = (shortlist: string[]): TeamValueSet => ({
    id: "tvs_abcdefgh",
    title: "Ours",
    date: "2026-11-20",
    shortlist,
    agreed: [],
    counts: { openness: 3 },
    ballots: 5,
    source: "hands",
    createdAt: AT,
    updatedAt: AT,
  });
  const describeValue = (id: string) => ({
    name: valueName(id, []),
    meaning: valueMeaning(id, []),
  });

  it("asks the shortlist at its caps in a rank sheet the room accepts", () => {
    const ten = valuesRankSheet(set(VALUES_DECK_IDS.slice(0, 10)), describeValue)!;
    expect(ten.id).toBe(valuesSheetId("tvs_abcdefgh"));
    expect(ten.options).toHaveLength(10);
    expect(ten.options[0]).toMatchObject({ id: "openness", text: "Openness" });
    expect(rankSheetProblem(ten)).toBeNull();
    expect(valuesRankSheet(set(["openness"]), describeValue)).toBeNull();
    expect(ID_RE.test(ten.id)).toBe(true);
  });

  it("writes the room's points to the set, dropping counted hands", () => {
    const s = set(["openness", "focus", "fun"]);
    const result = rank({
      sheetId: valuesSheetId(s.id),
      ballots: 3,
      options: [
        { id: "fun", text: "Fun", points: 1 },
        { id: "openness", text: "Openness", points: 5 },
        { id: "focus", text: "Focus", points: 3 },
      ],
    });
    const out = applyValuesRank(s, result, AT)!;
    expect(out).toMatchObject({
      points: { openness: 5, focus: 3, fun: 1 },
      ballots: 3,
      source: "room",
    });
    expect(out).not.toHaveProperty("counts");
    expect(applyValuesRank({ ...s, id: "tvs_other" }, result, AT)).toBeNull();
  });

  it("saves nothing when the shortlist changed while the room was open", () => {
    const asked = set(["openness", "focus", "trust"]);
    const result = rank({
      sheetId: valuesSheetId(asked.id),
      ballots: 4,
      options: [
        { id: "openness", text: "Openness", points: 7 },
        { id: "focus", text: "Focus", points: 4 },
        { id: "trust", text: "Trust", points: 1 },
      ],
    });
    expect(applyValuesRank(asked, result, AT)).not.toBeNull();
    // Amr swapped trust for fun: fun, which nobody ranked, would read as voted last.
    expect(applyValuesRank(set(["openness", "focus", "fun"]), result, AT)).toBeNull();
    // A value added, or one taken off.
    expect(applyValuesRank(set(["openness", "focus", "trust", "fun"]), result, AT)).toBeNull();
    expect(applyValuesRank(set(["openness", "focus"]), result, AT)).toBeNull();
  });
});
