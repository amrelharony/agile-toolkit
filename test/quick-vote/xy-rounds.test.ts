import { describe, expect, it } from "vitest";
import { toPairResult, type PairSheet, type RevealedPair } from "@/lib/realtime/vote-room/pair";
import { wireSpec } from "@/lib/realtime/vote-room/kinds";
import { pairLayoutOf } from "@/lib/realtime/vote-room/pair-layout";
import {
  averageText,
  gridItemSummary,
  gridMeans,
  gridResultsVerdict,
  gridRoundSummary,
  gridTop,
  pairGridMarkdown,
  pictureSpot,
  spotName,
  spotText,
} from "@/lib/quick-vote/grid";
import { PRESET_IDS, XY_AXES, presetAnswers, presetById, xyAxesOf } from "@/lib/quick-vote/presets";
import {
  axesErrorOn,
  currentDraft,
  draftEdited,
  draftFromPreset,
  normalizeDraft,
  validateRoundDraft,
  type RoundDraft,
} from "@/lib/quick-vote/draft";
import { readSheetId, roundFor, sheetIdFor } from "@/lib/quick-vote/sheets";
import {
  PIN_BACKDROP_IDS,
  backdropName,
  isPinBackdrop,
  pinnedOnLine,
} from "@/lib/quick-vote/backdrop-ids";
import { backdropById } from "@/lib/quick-vote/backdrops";
import {
  normalizeRoundResult,
  normalizeSavedResult,
  resultKind,
  resultSummary,
  type SavedResult,
  type StoredPairResult,
} from "@/lib/quick-vote/results";
import { normalizeQuickVoteState } from "@/lib/quick-vote/state";
import {
  resultHandoff,
  resultTitle,
  savedFromRound,
  savedResultMarkdown,
} from "@/app/(tools)/quick-vote/model";

/**
 * Quick Vote's 2×2 and XY plot and pin on a picture (P3.8d): two formats
 * on the kit's pair round with no wire change. The draft and its check,
 * the sheet id that carries the layout, the layout reader, saved results
 * read back, their sentences and their Markdown.
 */

const draftOf = (id: "xy" | "pin", over: Partial<RoundDraft> = {}): RoundDraft => ({
  ...draftFromPreset(presetById(id)!),
  ...over,
});

function grid(
  sheet: PairSheet,
  revealed: RevealedPair[],
  over: Partial<{ ballots: number; source: "live" | "facilitator" }> = {}
) {
  return toPairResult(sheet, revealed, {
    tool: "quick-vote",
    roundId: "round_1234567",
    closedAt: "2026-11-30T10:00:00.000Z",
    minN: 3,
    ballots: over.ballots ?? 6,
    source: over.source ?? "live",
  });
}

/** A 2×2 on value and effort: Search filters mostly high value, low effort; one item withheld. */
const XY_SHEET: PairSheet = {
  id: "qv:xy",
  title: "Where does each item sit?",
  prompts: { first: XY_AXES[0].across, second: XY_AXES[0].up },
  answers: ["Low", "High"],
  items: [
    { id: "i1", text: "Search filters" },
    { id: "i2", text: "Dark mode" },
    { id: "i3", text: "CSV export" },
  ],
};
// joint[across × 2 + up]: (0,0) (0,1) (1,0) (1,1)
const XY_REVEALED: RevealedPair[] = [
  { responses: 6, joint: [0, 1, 4, 1] },
  { responses: 6, joint: [3, 1, 1, 1] },
  { responses: 2, joint: null },
];

const PIN_SHEET: PairSheet = {
  id: "qv:pin:own",
  title: "Where are we?",
  prompts: { first: "Across", second: "Up" },
  answers: ["1", "2", "3", "4", "5"],
  items: [{ id: "i1", text: "Where are we now?" }],
};
const pinJoint = () => {
  const j = new Array<number>(25).fill(0);
  j[3 * 5 + 3] = 5; // column 4, row 2
  j[0] = 4; // column 1, row 5
  return j;
};

const saved = (result: StoredPairResult, presetId: "xy" | "pin"): SavedResult => ({
  id: "qvr-1",
  presetId,
  savedAt: "2026-11-30T10:05:00.000Z",
  result,
});

describe("the formats", () => {
  it("appends the two grid formats, so every existing format keeps its place", () => {
    expect(PRESET_IDS.indexOf("xy")).toBe(16);
    expect(PRESET_IDS.indexOf("pin")).toBe(17);
    expect(presetById("xy")).toMatchObject({ kind: "pair", editable: "axes", cards: false });
    expect(presetById("pin")).toMatchObject({ kind: "pair", editable: "picture", cards: false });
    // A 2×2 offers its starting answers; a picture's are spots, so none.
    expect(presetAnswers(presetById("xy")!)).toEqual(["Low", "High"]);
    expect(presetAnswers(presetById("pin")!)).toEqual([]);
  });

  it("has five ready-made pairs of questions, each two different questions", () => {
    expect(XY_AXES.map((a) => a.name)).toEqual([
      "Value and effort",
      "Impact and effort",
      "Urgent and important",
      "Known and unknown",
      "Confidence and importance",
    ]);
    for (const a of XY_AXES) expect(a.across).not.toBe(a.up);
    expect(xyAxesOf(` ${XY_AXES[2].across} `, XY_AXES[2].up)?.id).toBe("urgent-important");
    expect(xyAxesOf("Typed", XY_AXES[2].up)).toBeUndefined();
  });

  it("has six drawings of our own, each named and described, and the host's own picture", () => {
    expect([...PIN_BACKDROP_IDS]).toEqual(["grid", "target", "road", "mountain", "weather", "sea"]);
    for (const id of PIN_BACKDROP_IDS) {
      const d = backdropById(id)!;
      expect(d.name).toBe(backdropName(id));
      expect(d.description).toMatch(/\.$/);
      // At most 2 KB of path data each.
      expect(new TextEncoder().encode(d.paths.join("")).length, id).toBeLessThanOrEqual(2048);
    }
    expect(backdropById("own")).toBeUndefined();
    expect(backdropById("toString")).toBeUndefined();
    expect(isPinBackdrop("own")).toBe(true);
    expect(backdropName("own")).toBe("Your own picture");
    expect(pinnedOnLine("own")).toBe("Pinned on your own picture (not saved).");
    expect(pinnedOnLine("road")).toBe("Pinned on the road picture.");
    expect(pinnedOnLine("nope")).toBeNull();
  });
});

describe("drafts and the round check", () => {
  it("runs a fresh 2×2 as it is: value and effort, Low and High, three items", () => {
    const check = validateRoundDraft(draftOf("xy"));
    expect(check).toEqual({
      ok: true,
      values: {
        kind: "pair",
        presetId: "xy",
        title: "Where does each item sit?",
        prompts: { first: XY_AXES[0].across, second: XY_AXES[0].up },
        answers: ["Low", "High"],
        items: ["First item", "Second item", "Third item"],
        minN: 3,
      },
    });
  });

  it("runs a fresh pin on the plain grid: five steps each way, one question", () => {
    const check = validateRoundDraft(draftOf("pin"));
    expect(check.ok && check.values).toEqual({
      kind: "pair",
      presetId: "pin",
      title: "Where are we?",
      prompts: { first: "Across", second: "Up" },
      answers: ["1", "2", "3", "4", "5"],
      items: ["Where are we now?"],
      minN: 3,
      backdrop: "grid",
    });
  });

  it("says what's wrong with the questions, one plain message", () => {
    const err = (over: Partial<RoundDraft>) => {
      const c = validateRoundDraft(draftOf("xy", over));
      return c.ok ? null : c.errors.axes;
    };
    expect(err({ acrossText: " ", upText: "" })).toBe(
      "Type the two questions: one across, one up."
    );
    expect(err({ acrossText: "" })).toBe("Type the question across.");
    expect(err({ upText: "  " })).toBe("Type the question up.");
    expect(err({ acrossText: "Worth it?", upText: "worth it?" })).toBe(
      "Ask two different questions, one across and one up."
    );
    // Where the form shows it: under the blank box, or under both.
    expect(axesErrorOn({ acrossText: "", upText: "Hard?" })).toBe("across");
    expect(axesErrorOn({ acrossText: "Worth it?", upText: "  " })).toBe("up");
    expect(axesErrorOn({ acrossText: " ", upText: "" })).toBe("both");
    expect(axesErrorOn({ acrossText: "Worth it?", upText: "worth it?" })).toBe("both");
  });

  it("takes 2 to 5 answers on each scale, each once", () => {
    const err = (pointsText: string) => {
      const c = validateRoundDraft(draftOf("xy", { pointsText }));
      return c.ok ? null : c.errors.points;
    };
    expect(err("Low")).toBe("Give at least 2 answers, one per line, lowest first.");
    expect(err("1\n2\n3\n4\n5\n6")).toBe("Each scale can have at most 5 answers.");
    expect(err("Low\nMid\nlow")).toBe("“low” is on the scale twice.");
    expect(err("Low\nMedium\nHigh")).toBeNull();
  });

  it("places 1 to 12 items (a picture asks 1 to 4 questions), each once", () => {
    const err = (id: "xy" | "pin", itemsText: string) => {
      const c = validateRoundDraft(draftOf(id, { itemsText }));
      return c.ok ? null : c.errors.items;
    };
    expect(err("xy", "")).toBe("Give at least 1 item to place, one per line.");
    const thirteen = Array.from({ length: 13 }, (_, i) => `Item ${i + 1}`).join("\n");
    expect(err("xy", thirteen)).toBe("A round places at most 12 items: you have 13.");
    expect(err("xy", "- One\n- one")).toBe("“one” is in the list twice.");
    expect(err("pin", "")).toBe("Give at least 1 question to pin an answer to.");
    expect(err("pin", "a\nb\nc\nd\ne")).toBe("A round asks at most 4 questions: you have 5.");
  });

  it("reads drafts stored before the grid formats with their defaults", () => {
    // A poll stored before: the new fields are blank, so nothing changes for it.
    const poll = normalizeDraft({ presetId: "poll", question: "Which?", optionsText: "A\nB" })!;
    expect(poll).toMatchObject({ acrossText: "", upText: "", pointsText: "", itemsText: "" });
    expect(poll.backdrop).toBe("");
    expect(validateRoundDraft(poll).ok).toBe(true);
    // A 2×2 missing its grid fields takes the format's own; a stray picture is dropped.
    const xy = normalizeDraft({ presetId: "xy", question: "Where?", backdrop: "road" })!;
    expect(xy).toMatchObject({
      acrossText: XY_AXES[0].across,
      pointsText: "Low\nHigh",
      itemsText: "First item\nSecond item\nThird item",
      backdrop: "",
    });
    // A picture that isn't one is read as the plain grid; the host's own stays.
    expect(normalizeDraft({ presetId: "pin", backdrop: "moon" })!.backdrop).toBe("grid");
    expect(normalizeDraft({ presetId: "pin", backdrop: "own" })!.backdrop).toBe("own");
    // Saved formats and the stored draft go through the same reader.
    const state = normalizeQuickVoteState({
      draft: { presetId: "pin", question: "Where?", itemsText: "Now?", backdrop: "sea" },
    });
    expect(state.draft).toMatchObject({ presetId: "pin", itemsText: "Now?", backdrop: "sea" });
    expect(currentDraft(null).presetId).toBe("fist-of-five");
  });

  it("counts a changed question, answer, item or picture as typing", () => {
    const base = draftOf("pin");
    expect(draftEdited(base, base)).toBe(false);
    expect(draftEdited({ ...base, backdrop: "road" }, base)).toBe(true);
    const xy = draftOf("xy");
    expect(draftEdited({ ...xy, itemsText: "Other" }, xy)).toBe(true);
    expect(draftEdited({ ...xy, acrossText: ` ${xy.acrossText} ` }, xy)).toBe(false);
  });
});

describe("the sheet and its layout", () => {
  it("files a 2×2 as qv:xy and a pin under its picture, which the kit carries", () => {
    for (const [draft, id] of [
      [draftOf("xy"), "qv:xy"],
      [draftOf("pin"), "qv:pin:grid"],
      [draftOf("pin", { backdrop: "own" }), "qv:pin:own"],
    ] as const) {
      const check = validateRoundDraft(draft);
      expect(check.ok).toBe(true);
      if (!check.ok || check.values.kind !== "pair") continue;
      expect(sheetIdFor(check.values)).toBe(id);
      const round = roundFor(check.values);
      expect(round.kind).toBe("pair");
      if (round.kind !== "pair") continue;
      expect(round.sheet.id).toBe(id);
      expect(round.sheet.items.map((x) => x.id)).toEqual(
        check.values.items.map((_, i) => `i${i + 1}`)
      );
      const wire = wireSpec("pair", round.sheet);
      expect(wire.ok ? null : wire.problem).toBeNull();
    }
  });

  it("reads the picture back from the sheet id", () => {
    expect(readSheetId("qv:pin:road")).toEqual({
      presetId: "pin",
      backlogItemId: null,
      backdrop: "road",
    });
    expect(readSheetId("qv:xy")).toEqual({ presetId: "xy", backlogItemId: null, backdrop: null });
  });

  it("draws Quick Vote's sheets on a grid and everyone else's as two questions", () => {
    expect(pairLayoutOf({ id: "qv:xy" })).toEqual({ kind: "grid" });
    expect(pairLayoutOf({ id: "qv:pin:mountain" })).toEqual({
      kind: "picture",
      backdrop: "mountain",
    });
    expect(pairLayoutOf({ id: "qv:pin:own" })).toEqual({ kind: "picture", backdrop: "own" });
    // Kano's sheets, a pin without a picture, and any other id: two questions.
    for (const id of ["kano-survey", "kano:round", "qv:pin:", "qv:poll", "qv:xy:more"]) {
      expect(pairLayoutOf({ id }), id).toEqual({ kind: "questions" });
    }
  });
});

describe("reading a joint as a grid", () => {
  it("names each spot once on its grid: across and up, or column and row from the top", () => {
    const names = new Set<string>();
    for (let a = 0; a < 2; a++)
      for (let u = 0; u < 2; u++) {
        names.add(spotName("grid", ["Low", "High"], { across: a, up: u }));
      }
    expect(names.size).toBe(4);
    expect(spotName("grid", ["Low", "High"], { across: 1, up: 0 })).toBe("Across: High, up: Low");
    expect(spotName("picture", PIN_SHEET.answers, { across: 3, up: 3 })).toBe(
      "Column 4 of 5, row 2 of 5"
    );
    expect(pictureSpot({ across: 0, up: 4 }, 5)).toEqual({ column: 1, row: 1 });
    expect(spotText("picture", PIN_SHEET.answers, { across: 3, up: 3 })).toBe("row 2, column 4");
  });

  it("finds the average spot and the busiest ones", () => {
    const m = gridMeans([0, 1, 4, 1], 2)!;
    expect(averageText(m.across)).toBe("1.8");
    expect(averageText(m.up)).toBe("1.3");
    expect(gridMeans([0, 0, 0, 0], 2)).toBeNull();
    expect(gridTop([0, 1, 4, 1], 2)).toEqual([{ across: 1, up: 0, count: 4 }]);
    expect(gridTop([1, 1, 0, 0], 2)).toHaveLength(2);
    expect(gridTop([0, 0, 0, 0], 2)).toEqual([]);
  });

  it("says one item in a sentence, ties too", () => {
    expect(gridItemSummary("grid", ["Low", "High"], [0, 1, 4, 1], 6)).toBe(
      "Most put it at High across and Low up (4 of 6)."
    );
    expect(gridItemSummary("grid", ["Low", "High"], [2, 2, 1, 1], 6)).toBe(
      "Most put it at Low across and High up or Low across and Low up (2 each, of 6)."
    );
    expect(gridItemSummary("picture", PIN_SHEET.answers, pinJoint(), 9)).toBe(
      "Most taps: row 2, column 4 (5 of 9)."
    );
    expect(gridItemSummary("grid", ["Low", "High"], [0, 0, 0, 0], 0)).toBe("No answers.");
  });

  it("says the round in a sentence: a 2×2's clearest item, an XY plot's highest, a picture's taps", () => {
    const items = XY_SHEET.items.map((x, i) => ({ text: x.text, ...XY_REVEALED[i] }));
    expect(gridRoundSummary("grid", ["Low", "High"], items)).toBe(
      "Most put “Search filters” at High across and Low up (4 of 6)."
    );
    const three = ["Low", "Medium", "High"];
    const at = (across: number, up: number) => {
      const j = new Array<number>(9).fill(0);
      j[across * 3 + up] = 3;
      return j;
    };
    expect(
      gridRoundSummary("grid", three, [
        { text: "A", responses: 3, joint: at(2, 2) },
        { text: "B", responses: 3, joint: at(1, 0) },
      ])
    ).toBe("Highest on both: A.");
    expect(
      gridRoundSummary("grid", three, [
        { text: "X", responses: 3, joint: at(2, 0) },
        { text: "Y", responses: 3, joint: at(0, 2) },
      ])
    ).toBe("Highest across: X; highest up: Y.");
    expect(
      gridRoundSummary("picture", PIN_SHEET.answers, [
        { text: "Where are we now?", responses: 9, joint: pinJoint() },
      ])
    ).toBe("Most taps: row 2, column 4 (5 of 9).");
    expect(
      gridRoundSummary("grid", ["Low", "High"], [{ text: "A", responses: 2, joint: null }])
    ).toBeNull();
  });

  it("gives the round's verdict about its items, or a picture's questions", () => {
    const shown = { joint: [1, 1, 1, 1] };
    const withheld = { joint: null };
    expect(gridResultsVerdict("grid", [shown, shown], 6, 3)).toBe(
      "6 people answered; every item has enough answers to show."
    );
    expect(gridResultsVerdict("grid", [shown, withheld], 6, 3)).toBe(
      "6 people answered; 1 of 2 items have enough answers to show (3 or more)."
    );
    expect(gridResultsVerdict("picture", [shown, shown], 6, 3)).toBe(
      "6 people answered; every question has enough answers to show."
    );
    expect(gridResultsVerdict("picture", [shown, withheld, shown], 4, 3)).toBe(
      "4 people answered; 2 of 3 questions have enough answers to show (3 or more)."
    );
    expect(gridResultsVerdict("picture", [withheld, withheld], 2, 3)).toBe(
      "2 people answered, but no question has the 3 answers it needs to show."
    );
    expect(gridResultsVerdict("picture", [shown], 1, 3)).toBe("1 person answered.");
  });
});

describe("saved results", () => {
  const xyResult = grid(XY_SHEET, XY_REVEALED);
  const pinResult = grid(PIN_SHEET, [{ responses: 9, joint: pinJoint() }], { ballots: 9 });

  it("reads a saved grid round back field by field", () => {
    const back = normalizeRoundResult(JSON.parse(JSON.stringify(xyResult)));
    expect(back).toEqual(xyResult);
    expect(resultKind(back!)).toBe("pair");
    // The withheld item stays withheld.
    expect((back as StoredPairResult).items[2]).toEqual({
      id: "i3",
      text: "CSV export",
      responses: 2,
      joint: null,
    });
  });

  it("refuses a joint of the wrong size, counts that don't add up, or a repeated answer", () => {
    const bad = (patch: (r: Record<string, unknown>) => void) => {
      const r = JSON.parse(JSON.stringify(xyResult));
      patch(r);
      return normalizeRoundResult(r);
    };
    expect(bad((r) => ((r.items as { joint: number[] }[])[0].joint = [1, 2, 3]))).toBeNull();
    expect(bad((r) => ((r.items as { responses: number }[])[0].responses = 7))).toBeNull();
    expect(bad((r) => (r.answers = ["Low", "Low"]))).toBeNull();
    expect(bad((r) => (r.prompts = { first: "Only one" }))).toBeNull();
    expect(bad((r) => (r.items = []))).toBeNull();
    expect(bad((r) => (r.tool = "kano-model"))).toBeNull();
  });

  it("files a round under the format its sheet id names, the host's own picture included", () => {
    const pin = savedFromRound(pinResult, "fist-of-five", new Date("2026-11-30T10:05:00Z"))!;
    expect(pin.presetId).toBe("pin");
    const xy = savedFromRound(xyResult, "poll")!;
    expect(xy.presetId).toBe("xy");
    // A grid round under another format reads back as a 2×2.
    expect(
      normalizeSavedResult({ ...saved(xyResult as StoredPairResult, "xy"), presetId: "poll" })
        ?.presetId
    ).toBe("xy");
    // Kano's pair round isn't Quick Vote's to keep.
    expect(savedFromRound({ ...xyResult, tool: "kano-model" }, "xy")).toBeNull();
  });

  it("says each round in one line", () => {
    expect(resultSummary(saved(xyResult as StoredPairResult, "xy"))).toBe(
      "6 people answered. Most put “Search filters” at High across and Low up (4 of 6)."
    );
    expect(resultSummary(saved(pinResult as StoredPairResult, "pin"))).toBe(
      "9 people answered. Most taps: row 2, column 4 (5 of 9)."
    );
    const none = grid(
      XY_SHEET,
      XY_SHEET.items.map(() => ({ responses: 2, joint: null })),
      {
        ballots: 2,
      }
    );
    expect(resultSummary(saved(none as StoredPairResult, "xy"))).toBe(
      "2 people answered; too few to show any item."
    );
    expect(resultTitle(saved(pinResult as StoredPairResult, "pin"))).toBe(
      "Where are we? Most taps: row 2, column 4 (5 of 9)"
    );
  });

  it("sends the title and the summary, with no decision options", () => {
    const src = resultHandoff(saved(xyResult as StoredPairResult, "xy"));
    expect(src.title).toBe(
      "Where does each item sit? Most put “Search filters” at High across and Low up (4 of 6)"
    );
    expect(src.description).toMatch(/^2×2 and XY plot\. 6 people answered\./);
    expect(src.decision).toBeUndefined();
    expect(src.sourceRef).toEqual({ tool: "quick-vote", id: "qvr-1" });
  });

  it("exports a 2×2 with each item's averages and its grid, as the screen shows it", () => {
    const md = savedResultMarkdown(saved(xyResult as StoredPairResult, "xy"));
    expect(md).toMatch(/^## 2×2 and XY plot: Where does each item sit\?/);
    expect(md).toContain(
      `| Item | ${XY_AXES[0].across} (average) | ${XY_AXES[0].up} (average) | Most common |`
    );
    expect(md).toContain(
      "| Search filters | 1.8 of 2 | 1.3 of 2 | High across and Low up (4 of 6) |"
    );
    expect(md).toContain("| CSV export | Withheld | Withheld | 2 answers, fewer than 3 |");
    // Each item a level under the round, its grid highest up first.
    expect(md).toContain("### 1. Search filters");
    expect(md).toContain(
      "| Up ↓ / across → | Low | High |\n| --- | ---: | ---: |\n| High | 1 | 1 |\n| Low | 0 | 4 |"
    );
    expect(md).toContain("Withheld: 2 answers, fewer than 3.");
  });

  it("exports a pin by row and column, and says the host's own picture wasn't kept", () => {
    const md = savedResultMarkdown(saved(pinResult as StoredPairResult, "pin"));
    expect(md).toContain("Pinned on your own picture (not saved).");
    expect(md).toContain("| Row / column | 1 | 2 | 3 | 4 | 5 |");
    expect(md).toContain("| 2 | 0 | 0 | 0 | 5 | 0 |");
    expect(md).toContain("| 5 | 4 | 0 | 0 | 0 | 0 |");
    expect(md).not.toContain("Withheld");
  });

  it("writes the kit's own Markdown for a phone the same way", () => {
    const md = pairGridMarkdown(pinResult, "picture", { picture: pinnedOnLine("road")! });
    expect(md).toMatch(
      /^# Where are we\?\n\n9 people answered anonymously in a live round, 2026-11-30\. A question shows its results from 3 answers\./
    );
    expect(md).toContain("Pinned on the road picture.");
    expect(md).toContain("## 1. Where are we now?");
  });
});
