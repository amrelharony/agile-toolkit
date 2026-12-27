/**
 * lib/management-kit/model.ts — the delegation board's rules the page and
 * Amr's verbs share: the board's form, adding and editing areas, agreeing a
 * level (history kept, twelve at most), the check-again day, a round's
 * spread and "talk about this first", the size check, and what an agreed
 * area sends; and the board's Markdown.
 */

import { describe, expect, it } from "vitest";
import {
  AREA_NEEDS_LEVEL,
  BOARD_DEFAULTS,
  EXAMPLE_BOARD_NOT_SENT,
  addAreas,
  agreedCount,
  allAgreed,
  areaEditOf,
  areaRuleDescription,
  areaRuleTitle,
  areaSendProblem,
  areaTextProblem,
  areasText,
  boardDraftOf,
  dayLabel,
  fitsBoardRow,
  isCalendarDay,
  isOverdue,
  newAreaId,
  newBoard,
  newBoardId,
  readDelegationBoards,
  reviewIn,
  roundCounts,
  roundPicksText,
  spreadOf,
  stillToTalk,
  talkAbout,
  talkFirst,
  validateBoard,
  withAreaEdit,
  withBoardDetails,
  withLevel,
  withLevelFrom,
  withoutArea,
} from "@/lib/management-kit/model";
import {
  ENTITY_ROW_MAX_BYTES,
  MANAGEMENT_KIT_MAX,
  type DelegationArea,
  type DelegationBoard,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { exampleId } from "@/lib/utils/example-id";
import { creditLine, delegationMarkdown, slug } from "@/app/(tools)/management-kit/markdown";
import { buildExample } from "@/app/(tools)/management-kit/example";
import { PRACTICE_NAMES } from "@/lib/management-kit/credit";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-25T09:00:00.000Z";

const area = (id: string, text: string, over: Partial<DelegationArea> = {}): DelegationArea => ({
  id,
  text,
  ...over,
});
const board = (areas: DelegationArea[] = [], over: Partial<DelegationBoard> = {}) =>
  ({
    id: "dlg_1",
    title: "Checkout",
    leader: "Manager",
    team: "Team",
    areas,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }) as DelegationBoard;
let n = 0;
const ids = () => `area_${++n}`;

describe("the board's form", () => {
  it("needs a title, a leader and a team, and trims what it keeps", () => {
    const ok = validateBoard({
      title: "  Checkout  ",
      note: " For us ",
      leader: " PO ",
      team: "Squad",
    });
    expect(ok).toEqual({
      ok: true,
      values: { title: "Checkout", note: "For us", leader: "PO", team: "Squad" },
    });
    const bad = validateBoard({ title: " ", note: "x".repeat(1001), leader: "", team: "" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toEqual({
        title: "Give the board a title.",
        note: "Keep the note to 1,000 characters.",
        leader: "Name the leader's role.",
        team: "Name the team.",
      });
    }
    expect(validateBoard({ title: "x", note: "", leader: "y".repeat(61), team: "T" }).ok).toBe(
      false
    );
  });

  it("starts a board with Manager and Team when nobody names them", () => {
    const b = newBoard({ title: "A", note: "", leader: "", team: "" }, "dlg_x", AT);
    expect(b).toEqual({
      id: "dlg_x",
      title: "A",
      leader: BOARD_DEFAULTS.leader,
      team: BOARD_DEFAULTS.team,
      areas: [],
      createdAt: AT,
      updatedAt: AT,
    });
    const edited = withBoardDetails(
      { ...b, note: "old" },
      { title: "B", note: "", leader: "PO", team: "Squad" },
      LATER
    );
    expect(edited).toMatchObject({ title: "B", leader: "PO", team: "Squad", updatedAt: LATER });
    expect(edited.note).toBeUndefined();
  });

  it("saves only what the form changed since it opened, so another tab's save stays", () => {
    const b = board([area("a1", "Tools")], { note: "Old" });
    const opened = boardDraftOf(b);
    const meanwhile = { ...b, leader: "Product Owner", note: "New" };
    expect(
      withBoardDetails(meanwhile, { ...opened, title: "Payments" }, LATER, opened)
    ).toMatchObject({ title: "Payments", leader: "Product Owner", note: "New" });

    const row = areaEditOf(b.areas[0]);
    const agreed = withAreaEdit(b, "a1", { ...row, note: "Ask first" }, LATER);
    const next = withAreaEdit(agreed, "a1", { ...row, text: "New tools" }, LATER, row);
    expect(next.areas[0]).toMatchObject({ text: "New tools", note: "Ask first" });
  });

  it("makes ids the vote room and the CRUD can carry", () => {
    expect(newBoardId()).toMatch(/^dlg_[A-Za-z0-9_-]{8}$/);
    expect(newAreaId()).toMatch(/^area_[A-Za-z0-9_-]{8}$/);
  });
});

describe("decision areas", () => {
  it("adds areas in order, skipping blanks, repeats and those past 40", () => {
    const b = board([area("a1", "The release date")]);
    const r = addAreas(
      b,
      [
        { text: "  Who joins   the team " },
        { text: "the RELEASE date" },
        { text: "   " },
        { text: "Who joins the team" },
        { text: "Our desks", situation: "  A new floor  " },
      ],
      ids,
      LATER
    );
    expect(r.added.map((a) => a.text)).toEqual(["Who joins the team", "Our desks"]);
    expect(r.added[1].situation).toBe("A new floor");
    expect(r.repeated).toBe(2);
    expect(r.board.updatedAt).toBe(LATER);
    const fullBoard = board(
      Array.from({ length: MANAGEMENT_KIT_MAX.areas - 1 }, (_, i) => area(`x${i}`, `Area ${i}`))
    );
    const f = addAreas(fullBoard, [{ text: "One more" }, { text: "Two more" }], ids, LATER);
    expect(f.added).toHaveLength(1);
    expect(f.full).toBe(1);
    expect(addAreas(b, [{ text: " " }], ids, LATER).board).toBe(b);
  });

  it("says why an area's text can't be saved", () => {
    const b = board([area("a1", "The release date")]);
    expect(areaTextProblem(b, " ")).toBe("Name the decision area.");
    expect(areaTextProblem(b, "the release  DATE")).toBe(
      "That decision area is on the board already."
    );
    expect(areaTextProblem(b, "The release date", "a1")).toBeNull();
    expect(areaTextProblem(b, "x".repeat(201))).toBe("Keep it to 200 characters.");
  });

  it("edits an area's text, situation and note, dropping blank ones", () => {
    const b = board([area("a1", "Tools", { situation: "Old", note: "Old note" })]);
    const e = withAreaEdit(b, "a1", { text: " New tools ", situation: " ", note: "Why" }, LATER);
    expect(e.areas[0]).toEqual({ id: "a1", text: "New tools", note: "Why" });
    expect(withAreaEdit(b, "missing", { text: "x", situation: "", note: "" }, LATER)).toBe(b);
    expect(withoutArea(b, "a1", LATER).areas).toEqual([]);
    expect(withoutArea(b, "missing", LATER)).toBe(b);
  });
});

describe("agreeing a level", () => {
  it("dates it and keeps the level before in the history, the newest twelve", () => {
    let b = board([area("a1", "Tools")]);
    b = withLevel(b, "a1", 3, AT);
    expect(b.areas[0]).toMatchObject({ level: 3, agreedAt: AT });
    expect(b.areas[0].history).toBeUndefined();
    b = withLevel(b, "a1", 5, LATER);
    expect(b.areas[0]).toMatchObject({
      level: 5,
      agreedAt: LATER,
      history: [{ at: AT, level: 3 }],
    });
    // The same level again changes nothing.
    expect(withLevel(b, "a1", 5, "2026-12-01T00:00:00.000Z").areas[0].agreedAt).toBe(LATER);
    for (let i = 0; i < 20; i++) {
      b = withLevel(
        b,
        "a1",
        (i % 2 ? 6 : 7) as 6 | 7,
        `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`
      );
    }
    expect(b.areas[0].history).toHaveLength(MANAGEMENT_KIT_MAX.areaHistory);
  });

  it("agrees several quick changes from the level before them, so only that one is kept", () => {
    const start = board([
      area("a1", "Tools", { level: 3, agreedAt: AT, history: [{ at: AT, level: 2 }] }),
      area("a2", "Hours"),
    ]);
    const old = start.areas[0];
    let b = start;
    for (const level of [4, 5, 6] as const) {
      b = withLevel(withLevelFrom(b, old), "a1", level, LATER);
    }
    expect(b.areas[0]).toEqual({
      id: "a1",
      text: "Tools",
      level: 6,
      agreedAt: LATER,
      history: [
        { at: AT, level: 2 },
        { at: AT, level: 3 },
      ],
    });
    // Back to the level it started at: as it was.
    expect(withLevel(withLevelFrom(b, old), "a1", 3, LATER).areas[0]).toEqual(old);
    // Other fields stay as they are now; an area with no level before goes back to none.
    const noted = { ...b, areas: [{ ...b.areas[0], note: "Kept" }, b.areas[1]] };
    expect(withLevelFrom(noted, old).areas[0]).toMatchObject({ level: 3, note: "Kept" });
    const agreed = withLevel(b, "a2", 5, LATER);
    expect(withLevelFrom(agreed, start.areas[1]).areas[1]).toEqual({ id: "a2", text: "Hours" });
    expect(withLevelFrom(b, area("gone", "Gone"))).toBe(b);
  });

  it("clears a level into the history, with its check-again day", () => {
    let b = board([area("a1", "Tools", { level: 4, agreedAt: AT, reviewBy: "2027-01-01" })]);
    b = withLevel(b, "a1", null, LATER);
    expect(b.areas[0]).toEqual({ id: "a1", text: "Tools", history: [{ at: AT, level: 4 }] });
  });

  it("sets, keeps and removes the check-again day, only on an agreed area", () => {
    let b = board([area("a1", "Tools", { level: 4, agreedAt: AT })]);
    b = withLevel(b, "a1", 4, LATER, "2027-02-01");
    expect(b.areas[0].reviewBy).toBe("2027-02-01");
    b = withLevel(b, "a1", 5, LATER);
    expect(b.areas[0].reviewBy).toBe("2027-02-01");
    b = withLevel(b, "a1", 5, LATER, null);
    expect(b.areas[0].reviewBy).toBeUndefined();
    const open = withLevel(board([area("a2", "Hours")]), "a2", null, LATER, "2027-02-01");
    expect(open.areas[0].reviewBy).toBeUndefined();
  });

  it("counts a month or three ahead, and reads days the British way", () => {
    expect(reviewIn("2026-11-30", 1)).toBe("2026-12-30");
    expect(reviewIn("2027-01-31", 1)).toBe("2027-02-28");
    expect(reviewIn("2026-11-16", 3)).toBe("2027-02-16");
    expect(reviewIn("", 1)).toBe("");
    expect(dayLabel("2026-11-16")).toBe("16 Nov 2026");
    expect(dayLabel(undefined)).toBe("");
    expect(dayLabel("not a day")).toBe("");
    expect(isCalendarDay("2026-02-30")).toBe(false);
    expect(isCalendarDay("2026-02-28")).toBe(true);
  });

  it("marks an agreed area overdue once its day has passed, never while prerendering", () => {
    const a = area("a1", "Tools", { level: 5, agreedAt: AT, reviewBy: "2026-11-30" });
    expect(isOverdue(a, "2026-12-01")).toBe(true);
    expect(isOverdue(a, "2026-11-30")).toBe(false);
    expect(isOverdue(a, "")).toBe(false);
    expect(isOverdue({ ...a, level: undefined }, "2026-12-01")).toBe(false);
  });

  it("counts agreed areas, and knows when every area has one", () => {
    const b = board([area("a1", "A", { level: 2 }), area("a2", "B")]);
    expect(agreedCount(b)).toBe(1);
    expect(allAgreed(b)).toBe(false);
    expect(allAgreed(withLevel(b, "a2", 6, LATER))).toBe(true);
    expect(allAgreed(board([]))).toBe(false);
  });
});

describe("a round's totals", () => {
  it("reads the spread and marks three levels or more to talk about", () => {
    expect(spreadOf([0, 0, 1, 3, 1, 0, 0])).toEqual({ low: 3, high: 5 });
    expect(talkAbout([0, 0, 1, 3, 1, 0, 0])).toBe(true);
    expect(talkAbout([0, 0, 0, 3, 2, 0, 0])).toBe(false);
    expect(spreadOf([0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(talkAbout([0, 0, 0, 0, 0, 0, 0])).toBe(false);
    expect(
      roundCounts({ at: AT, source: "room", responses: 5, counts: [0, 1, 1, 0, 2, 1, 0] })
    ).toBe("1:0 2:1 3:1 4:0 5:2 6:1 7:0");
    expect(
      roundPicksText({ at: AT, source: "room", responses: 5, counts: [0, 1, 1, 0, 2, 1, 0] })
    ).toBe("1 picked 2, 1 picked 3, 2 picked 5, 1 picked 6");
  });

  it("lists the areas to talk about first, the widest spread first", () => {
    const round = (counts: number[]) => ({ at: AT, source: "room" as const, responses: 5, counts });
    const b = board([
      area("a1", "Narrow", { lastRound: round([0, 0, 1, 1, 1, 0, 0]) }),
      area("a2", "Agreed", { lastRound: round([0, 0, 0, 5, 0, 0, 0]) }),
      area("a3", "Wide", { lastRound: round([1, 0, 0, 0, 0, 0, 4]) }),
      area("a4", "None"),
    ]);
    expect(talkFirst(b).map((a) => a.text)).toEqual(["Wide", "Narrow"]);
  });

  it("leaves out an area agreed since its round, keeping one agreed before it or undated", () => {
    const wide = { at: AT, source: "room" as const, responses: 5, counts: [1, 0, 0, 0, 0, 0, 4] };
    const b = board([
      area("a1", "Agreed since", { lastRound: wide, level: 6, agreedAt: LATER }),
      area("a2", "Agreed before", { lastRound: { ...wide, at: LATER }, level: 3, agreedAt: AT }),
      area("a3", "Agreed, no date", { lastRound: wide, level: 4 }),
      area("a4", "Open", { lastRound: wide }),
    ]);
    expect(talkFirst(b).map((a) => a.text)).toEqual(["Agreed before", "Agreed, no date", "Open"]);
    expect(b.areas.map(stillToTalk)).toEqual([false, true, true, true]);
    // Agreeing it after the round settles it.
    expect(stillToTalk(withLevel(b, "a4", 5, LATER).areas[3])).toBe(false);
    expect(stillToTalk(area("a5", "No round"))).toBe(false);
  });
});

describe("saving and sending", () => {
  it("checks a board fits one row", () => {
    expect(fitsBoardRow(board([area("a1", "x")]))).toBe(true);
    const huge = board(
      Array.from({ length: 40 }, (_, i) =>
        area(`a${i}`, "€".repeat(200), { note: "€".repeat(4000), situation: "€".repeat(500) })
      )
    );
    expect(jsonBytes(huge)).toBeGreaterThan(ENTITY_ROW_MAX_BYTES);
    expect(fitsBoardRow(huge)).toBe(false);
  });

  it("sends an agreed area with its meaning and dates, and no practice's name", () => {
    const a = area("a1", "The release date", {
      level: 5,
      agreedAt: "2026-11-16T10:00:00.000Z",
      reviewBy: "2027-02-16",
      note: "Marketing books the slot.",
    });
    expect(areaRuleTitle(a)).toBe(
      "The release date: The team decides after hearing the leader's advice (level 5 of 7)"
    );
    const description = areaRuleDescription(a);
    expect(description).toBe(
      "Agreed as a delegation level on 16 Nov 2026. Check again by 16 Feb 2027. Marketing books the slot."
    );
    expect(description).not.toMatch(/Poker|Management 3\.0/);
    expect(areaRuleTitle(area("a2", "Open"))).toBe("");
    expect(areaRuleDescription(area("a3", "x", { level: 2 }))).toBe(
      "Agreed as a delegation level."
    );
  });

  it("says why an area can't be sent: no level yet, or an example board", () => {
    const real = board([area("a1", "A"), area("a2", "B", { level: 3 })]);
    expect(areaSendProblem(real, real.areas[0])).toBe(AREA_NEEDS_LEVEL);
    expect(areaSendProblem(real, real.areas[1])).toBeNull();
    const ex = board(real.areas, { id: exampleId("dlg") });
    expect(areaSendProblem(ex, ex.areas[1])).toBe(EXAMPLE_BOARD_NOT_SENT);
    expect(areasText(1)).toBe("1 area");
    expect(areasText(3)).toBe("3 areas");
  });
});

describe("the example", () => {
  it("is one example board that reads as it is, every id an example's", () => {
    const { delegationBoards } = buildExample(new Date("2026-11-20T09:00:00.000Z"));
    expect(delegationBoards).toHaveLength(1);
    const b = delegationBoards[0];
    expect(readDelegationBoards([b])).toEqual([b]);
    expect([b.id, ...b.areas.map((a) => a.id)].every((id) => id.startsWith("example-"))).toBe(true);
    expect(b.areas).toHaveLength(6);
    // Two agreed after their round: only the one still open is listed to talk about.
    expect(talkFirst(b).map((a) => a.text)).toEqual(["How we spend the training budget"]);
    expect(fitsBoardRow(b)).toBe(true);
  });
});

describe("the board's Markdown", () => {
  it("holds the areas, the levels' key, overdue checks and the credit line", () => {
    const b = board(
      [
        area("a1", "Tools | stack", {
          level: 6,
          agreedAt: "2026-11-01T10:00:00.000Z",
          reviewBy: "2026-11-15",
          lastRound: { at: AT, source: "room", responses: 5, counts: [0, 0, 0, 0, 1, 3, 1] },
        }),
        area("a2", "Hours", { situation: "Line one\nline two" }),
      ],
      { note: "Why we\nmet" }
    );
    const md = delegationMarkdown(b, { today: "2026-11-20" });
    expect(md).toContain("# Checkout");
    expect(md).toContain("Why we met");
    expect(md).toContain("Leader: Manager · Team: Team");
    expect(md).toContain("| Tools \\| stack | 6 Inquire | 1 Nov 2026 | 15 Nov 2026 (due) |");
    expect(md).toContain("| Hours | Not agreed | – | – |");
    expect(md).toContain("- Tools | stack: 1:0 2:0 3:0 4:0 5:1 6:3 7:1 (5 answered, 20 Nov 2026)");
    expect(md).toContain("- Hours: Line one line two");
    expect(md).toContain(
      "7. **Delegate**: The team decides; the leader doesn't need to hear about it."
    );
    expect(md.trim().endsWith(creditLine(PRACTICE_NAMES.delegation))).toBe(true);
    expect(creditLine(PRACTICE_NAMES.delegation)).toBe(
      "Delegation Poker is a Management 3.0 practice, © Management 3.0, management30.com. · https://management30.com/"
    );
    expect(delegationMarkdown(board([]), { today: "" })).toContain("No decision areas yet.");
    expect(slug("Checkout squad & its manager!")).toBe("checkout-squad-its-manager");
    expect(slug("***")).toBe("board");
  });
});
