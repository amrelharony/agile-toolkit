// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AdkarGroup, AdkarInitiative, ChangeCurveReading } from "@/lib/stores/workspace-types";
import {
  CHANGE_CURVE_STAGES,
  CURVE_LABEL,
  CURVE_SHEET_ID,
  CURVE_TOO_OLD,
  WHAT_HELPS,
  curveChartText,
  curveDayError,
  curveSheet,
  curveText,
  latestReading,
  readingFromRoom,
  readingKept,
  stageFromCounts,
  withReading,
  withoutReading,
} from "@/lib/adkar/curve";
import { readCurve } from "@/lib/adkar/read";
import { adkarLensSteps } from "@/lib/adkar/next-step";
import { choiceSheetProblem, type ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";

/**
 * ADKAR's change curve (P3.10): seven stages in our own words, never
 * Kübler-Ross's; typed readings and a room's totals, the latest 24 kept; the
 * room's sheet as Quick Vote's kit shares it; and the two lens next steps.
 */

const TODAY = "2026-11-30";

const reading = (
  id: string,
  stage: ChangeCurveReading["stage"],
  on: string
): ChangeCurveReading => ({
  id,
  stage,
  on,
  source: "typed",
});
const group = (curve?: ChangeCurveReading[]): AdkarGroup => ({
  id: "g1",
  name: "Support",
  scores: {},
  ...(curve ? { curve } : {}),
});

describe("the stages", () => {
  it("are our own seven labels, each with what helps", () => {
    expect(CHANGE_CURVE_STAGES.map((s) => CURVE_LABEL[s])).toEqual([
      "Surprised",
      "Pushing back",
      "Frustrated",
      "Low point",
      "Trying it out",
      "Deciding",
      "Making it ours",
    ]);
    for (const s of CHANGE_CURVE_STAGES) expect(WHAT_HELPS[s].length).toBeGreaterThan(20);
    expect(JSON.stringify({ CURVE_LABEL, WHAT_HELPS })).not.toMatch(
      /Kübler|Kubler|denial|anger|bargaining/i
    );
  });
});

describe("readings", () => {
  it("keep the latest 24, oldest first, a back-dated one in its place", () => {
    let g = group();
    for (let k = 0; k < 26; k++) {
      g = withReading(g, reading(`r${k}`, "trying", `2026-10-${String(k + 1).padStart(2, "0")}`));
    }
    expect(g.curve).toHaveLength(24);
    expect(g.curve?.[0].id).toBe("r2");
    g = withReading(g, reading("late", "low", "2026-10-10"));
    expect(g.curve).toHaveLength(24);
    expect(g.curve?.map((r) => r.id)).toContain("late");
    expect(latestReading(g.curve)?.id).toBe("r25");
    expect(withoutReading(g, "late").curve?.map((r) => r.id)).not.toContain("late");
    expect(withoutReading(group([reading("a", "low", TODAY)]), "a")).not.toHaveProperty("curve");
  });

  it("say when a reading older than all 24 kept ones would drop off at once", () => {
    const full = group(
      Array.from({ length: 24 }, (_, k) =>
        reading(`r${k}`, "trying", `2025-12-${String(k + 2).padStart(2, "0")}`)
      )
    );
    const older = reading("old", "low", "2025-12-01");
    // withReading cuts it straight away: the curve is unchanged.
    expect(withReading(full, older).curve?.map((r) => r.id)).toEqual(full.curve?.map((r) => r.id));
    expect(readingKept(full, older)).toBe(false);
    // The oldest kept day itself, or any later day, is kept (the oldest goes).
    expect(readingKept(full, reading("same", "low", "2025-12-02"))).toBe(true);
    expect(readingKept(full, reading("new", "low", TODAY))).toBe(true);
    // Below the cap, any day is kept.
    expect(readingKept(group(full.curve?.slice(1)), older)).toBe(true);
    expect(CURVE_TOO_OLD).toBe(
      "This group already keeps 24 later readings, so one from that day wouldn't be kept."
    );
  });

  it("refuse an impossible or future day", () => {
    expect(curveDayError("2026-13-01", TODAY)).toBe("Pick a real day.");
    expect(curveDayError("2026-12-01", TODAY)).toBe("A reading can't be in the future.");
    expect(curveDayError(TODAY, TODAY)).toBeNull();
  });

  it("read back valid rows only, sorted, the latest 24", () => {
    expect(
      readCurve([
        {
          id: "b",
          stage: "low",
          on: "2026-11-02",
          source: "room",
          counts: [0, 0, 1, 4, 0, 0, 0],
          answers: 5,
        },
        { id: "a", stage: "resisting", on: "2026-11-01" },
        { id: "c", stage: "anger", on: "2026-11-03" },
        { id: "d", stage: "low", on: "2026-02-31" },
        { id: "e", stage: "low", on: "2026-11-04", counts: [1, 2], answers: -1 },
        { id: "a", stage: "low", on: "2026-11-05" },
      ])
    ).toEqual([
      { id: "a", stage: "resisting", on: "2026-11-01", source: "typed" },
      {
        id: "b",
        stage: "low",
        on: "2026-11-02",
        source: "room",
        counts: [0, 0, 1, 4, 0, 0, 0],
        answers: 5,
      },
      { id: "e", stage: "low", on: "2026-11-04", source: "typed" },
    ]);
    expect(readCurve("no")).toBeUndefined();
  });

  it("say where a group has been, in words and a table", () => {
    const curve = [
      reading("a", "resisting", "2026-11-12"),
      reading("b", "frustrated", "2026-11-26"),
    ];
    expect(curveText("Support", curve)).toBe(
      "Support: Pushing back on 12 Nov 2026, Frustrated on 26 Nov 2026"
    );
    expect(curveText("Support", [])).toBe("Support: no readings yet");
    expect(curveChartText("Support", curve).table.rows).toEqual([
      ["12 Nov 2026", "Pushing back", "Typed"],
      ["26 Nov 2026", "Frustrated", "Typed"],
    ]);
  });
});

describe("the room", () => {
  const result = (totals: number[], over: Partial<ChoiceRoundResult> = {}): ChoiceRoundResult => ({
    kind: "choice",
    roundId: "r",
    tool: "quick-vote",
    sheetId: CURVE_SHEET_ID,
    title: "t",
    mode: "single",
    limit: 1,
    closedAt: "2026-11-30T10:00:00.000Z",
    minN: 5,
    ballots: totals.reduce((a, b) => a + b, 0),
    source: "live",
    options: CHANGE_CURVE_STAGES.map((s, k) => ({
      id: s,
      text: CURVE_LABEL[s],
      total: totals[k],
      backers: null,
    })),
    ...over,
  });

  it("asks one stage of seven, a sheet Quick Vote's kit can share", () => {
    const sheet = curveSheet("Trunk-based development");
    expect(sheet).toMatchObject({ id: "adkar-curve", mode: "single", limit: 1 });
    expect(sheet.title).toBe("Where are you now with “Trunk-based development”?");
    expect(sheet.options.map((o) => o.id)).toEqual([...CHANGE_CURVE_STAGES]);
    expect(choiceSheetProblem(sheet)).toBeNull();
    const long = curveSheet("x".repeat(300));
    expect(long.title.length).toBeLessThanOrEqual(120);
    expect(choiceSheetProblem(long)).toBeNull();
  });

  it("saves the counts, the answers and the most picked stage, ties to the earlier one", () => {
    expect(readingFromRoom(result([0, 1, 3, 3, 0, 0, 0]), "x", TODAY)).toEqual({
      id: "x",
      stage: "frustrated",
      on: TODAY,
      source: "room",
      counts: [0, 1, 3, 3, 0, 0, 0],
      answers: 7,
    });
    expect(stageFromCounts([0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(readingFromRoom(result([0, 0, 0, 0, 0, 0, 0]), "x", TODAY)).toBeNull();
    expect(
      readingFromRoom(result([5, 0, 0, 0, 0, 0, 0], { sheetId: "other" }), "x", TODAY)
    ).toBeNull();
  });
});

describe("the lens next steps", () => {
  const initiative = (over: Partial<AdkarInitiative> = {}): AdkarInitiative => ({
    id: "i1",
    name: "Trunk-based development",
    startDate: "2026-09-01",
    currentStage: "ability",
    stageHistory: [{ stage: "awareness", enteredAt: "2026-09-01" }],
    ...over,
  });

  it("looks back on the experiment waiting longest past its day, not a done one", () => {
    const steps = adkarLensSteps(
      [
        initiative({
          leanChange: {
            insights: [],
            options: [],
            experiments: [
              { id: "e1", text: "Flags on billing", stage: "introduce", reviewOn: "2026-11-25" },
              { id: "e2", text: "Older", stage: "review", reviewOn: "2026-11-20" },
              { id: "e3", text: "Done", stage: "done", reviewOn: "2026-11-01" },
              { id: "e4", text: "Later", stage: "introduce", reviewOn: "2026-12-05" },
            ],
          },
        }),
      ],
      TODAY
    );
    expect(steps).toEqual([
      {
        id: "adkar-experiment-review",
        label: "Look back on “Older”",
        detail:
          "Its look-back day for “Trunk-based development” was 20 Nov 2026. Note what you learned, then keep, adapt or drop it.",
        href: "/adkar",
      },
    ]);
  });

  it("checks in with a group whose latest reading is the low point", () => {
    const low = initiative({
      groups: [
        {
          ...group([reading("a", "low", "2026-11-01"), reading("b", "trying", "2026-11-20")]),
          id: "g0",
          name: "Devs",
        },
        group([reading("c", "resisting", "2026-11-01"), reading("d", "low", "2026-11-20")]),
      ],
    });
    expect(adkarLensSteps([low], TODAY).map((s) => [s.id, s.label, s.href])).toEqual([
      ["adkar-curve-low", "Check in with Support on “Trunk-based development”", "/adkar"],
    ]);
  });

  it("leaves example initiatives out, and says nothing without a day", () => {
    const ex = initiative({ id: "example-i", groups: [group([reading("a", "low", TODAY)])] });
    expect(adkarLensSteps([ex], TODAY)).toEqual([]);
    expect(adkarLensSteps([{ ...ex, id: "i1" }], "")).toEqual([]);
  });
});
