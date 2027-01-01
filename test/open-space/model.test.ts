// @vitest-environment node
/**
 * Open Space's pure model (lib/open-space/model, setup): the reader that
 * repairs old or malformed rows, the agenda's board and its problems, the
 * layout suggestion (deterministic, spread across slots, convener clashes,
 * seats, placed sessions kept), merging, the live board's posts, now and
 * next, the set up's checks, and the Markdown export.
 */

import { describe, expect, it } from "vitest";
import {
  OPEN_SPACE_MAX,
  OPEN_SPACE_PRINCIPLES,
  agendaProblems,
  applyLayout,
  fitsRow,
  layoutOf,
  mergeSessions,
  nowAndNext,
  placeName,
  readOpenSpaceEvent,
  readOpenSpaceEvents,
  readSessions,
  slotTimes,
  slotsFrom,
  spacesFrom,
  suggestLayout,
  withStatus,
} from "@/lib/open-space/model";
import {
  boardPrompt,
  goingFromBoard,
  goingFromVotes,
  sessionsFromPosts,
  sessionsFromRound,
} from "@/lib/open-space/board";
import {
  blankSetup,
  setupOf,
  validateOpenSpace,
  withSetup,
  withStoredLanes,
} from "@/lib/open-space/setup";
import { layoutProblems } from "@/lib/boards/model";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { buildExample } from "@/app/(tools)/open-space/example";
import { openSpaceToMarkdown } from "@/app/(tools)/open-space/markdown";
import { OPEN_SPACE_EVENT } from "../stores/phase44-fixtures";

const AT = "2026-11-20T09:00:00.000Z";

const session = (
  id: string,
  text: string,
  over: Partial<OpenSpaceSession> = {}
): OpenSpaceSession => ({ id, text, col: null, row: null, order: 0, ...over });

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  spaces: [
    { id: "big", name: "Big room", seats: 30 },
    { id: "small", name: "Small room", seats: 8 },
  ],
  slots: [
    { id: "s1", label: "10:00", start: "10:00", minutes: 45 },
    { id: "s2", label: "11:00", start: "11:00", minutes: 45 },
  ],
  sessions: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("readOpenSpaceEvent", () => {
  it("keeps the base's fixture as it is", () => {
    const e = readOpenSpaceEvent(OPEN_SPACE_EVENT)!;
    expect(e.sessions.map((s) => [s.id, s.col, s.row])).toEqual([
      ["oss_1", "main-hall", "slot-1"],
      ["oss_2", null, null],
    ]);
    expect(e.sessions[0]).toMatchObject({
      interest: 14,
      notes: ["Feature flags first"],
      owner: "Ana",
      ref: "starter-1",
    });
    expect(e.sessions[0].actions?.[0].sentTo).toHaveLength(1);
    expect(e.status).toBe("closed");
    expect(e.closedAt).toBe(OPEN_SPACE_EVENT.closedAt);
  });

  it("repairs a malformed row rather than dropping it", () => {
    const e = readOpenSpaceEvent({
      id: "ospace_x",
      title: "  ",
      theme: 42,
      date: "2026-02-30",
      spaces: [
        { id: "ok", name: "Hall", seats: 5000 },
        { id: "ok", name: "Twin" },
        { id: "Bad Id", name: "Nope" },
        { id: "nameless" },
      ],
      slots: [
        { id: "a", label: "", start: "25:00", minutes: 5 },
        { id: "b", start: "09:30" },
      ],
      sessions: [
        { id: "x1", text: "Placed", col: "ok", row: "b", order: 3, interest: 1200.4 },
        { id: "x1", text: "Twin id", col: null, order: 0 },
        { id: "x2", text: "Lost room", col: "gone", row: "a", order: 0, notes: ["", "a", 7] },
        {
          id: "x3",
          text: "Actions",
          col: null,
          order: 1,
          actions: [
            { id: "a1", text: "Do it", sentTo: [{ route: "nowhere", targetId: "t", at: AT }] },
            { id: "a1", text: "Twin" },
            { id: "a2", text: "  " },
          ],
        },
        { text: "No id" },
      ],
      status: "running",
      proceedings: "   ",
      createdAt: AT,
    })!;
    expect(e.title).toBe("Untitled open space");
    expect(e.theme).toBe("");
    expect(e.date).toBeUndefined();
    expect(e.spaces).toEqual([
      { id: "ok", name: "Hall" },
      { id: "nameless", name: "nameless" },
    ]);
    expect(e.slots).toEqual([
      { id: "a", label: "a" },
      { id: "b", label: "09:30", start: "09:30" },
    ]);
    expect(e.sessions.map((s) => s.id)).toEqual(["x1", "x2", "x3"]);
    expect(e.sessions[0]).toMatchObject({ col: "ok", row: "b", order: 0, interest: 999 });
    // An unknown space sends a session to the tray; its blank notes go.
    expect(e.sessions[1]).toMatchObject({ col: null, row: null, notes: ["a"] });
    expect(e.sessions[2].actions).toEqual([{ id: "a1", text: "Do it" }]);
    expect(e.status).toBe("open");
    expect(e.proceedings).toBeUndefined();
    expect(e.updatedAt).toBe(AT);
  });

  it("returns null without an id, and lists each id once, newest first", () => {
    expect(readOpenSpaceEvent({ title: "x" })).toBeNull();
    expect(readOpenSpaceEvent("nope")).toBeNull();
    const list = readOpenSpaceEvents([
      event({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }),
      event({ id: "new", createdAt: "2026-06-01T00:00:00.000Z" }),
      event({ id: "old", title: "Twin" }),
      null,
    ]);
    expect(list.map((e) => e.id)).toEqual(["new", "old"]);
    expect(readOpenSpaceEvents("x")).toEqual([]);
  });

  it("caps notes and actions", () => {
    const e = readOpenSpaceEvent(
      event({
        sessions: [
          session("a", "A", {
            notes: Array.from({ length: 9 }, (_, i) => `n${i}${"x".repeat(400)}`),
            actions: Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, text: `Act ${i}` })),
          }),
        ],
      })
    )!;
    expect(e.sessions[0].notes).toHaveLength(OPEN_SPACE_MAX.notes);
    expect(e.sessions[0].notes![0]).toHaveLength(OPEN_SPACE_MAX.note);
    expect(e.sessions[0].actions).toHaveLength(OPEN_SPACE_MAX.actions);
  });
});

describe("the agenda", () => {
  it("is a sound board: one session a cell, a tray, the spaces and slots as lanes", () => {
    const layout = layoutOf(event());
    expect(layoutProblems(layout)).toEqual([]);
    expect(layout.columns.map((c) => c.max)).toEqual([1, 1]);
    expect(layout.tray?.label).toBe("Not placed yet");
    // Without a space or a slot there are no cells: every session waits.
    expect(layoutOf(event({ slots: [] })).columns).toEqual([]);
    const e = readOpenSpaceEvent(
      event({ slots: [], sessions: [session("a", "A", { col: "big", row: "s1" })] })
    )!;
    expect(e.sessions[0].col).toBeNull();
  });

  it("names a session's place", () => {
    const e = event({
      sessions: [session("a", "A", { col: "big", row: "s2" }), session("b", "B")],
    });
    expect(placeName(e, e.sessions[0])).toBe("Big room, 11:00");
    expect(placeName(e, e.sessions[1])).toBe("Not placed yet");
    expect(slotTimes(e.slots[0])).toBe("10:00–10:45");
    expect(slotTimes({ id: "x", label: "Later" })).toBeNull();
  });

  it("names each problem: a shared cell, a convener twice in a slot, seats, unplaced", () => {
    const e = event({
      sessions: [
        session("a", "Tests", { col: "big", row: "s1", owner: "Ana", interest: 5 }),
        session("b", "Docs", { col: "big", row: "s1", order: 1 }),
        session("c", "Flags", { col: "small", row: "s2", owner: "ana", interest: 2 }),
        session("d", "Ops", { col: "big", row: "s2", owner: "Ana" }),
        session("e", "Crowd", { col: "small", row: "s1", interest: 9 }),
        session("f", "Later"),
      ],
    });
    const problems = agendaProblems(e);
    expect(problems.map((p) => p.kind)).toEqual(["shared", "convener", "seats", "unplaced"]);
    expect(problems[0].text).toBe("“Tests” and “Docs” share Big room, 10:00.");
    expect(problems[1].text).toBe("ana convenes 2 sessions at 11:00: “Flags” and “Ops”.");
    expect(problems[2].text).toBe("“Crowd” has 9 going, and Small room seats 8.");
    expect(problems[3].text).toBe("1 session isn't placed yet.");
  });
});

describe("overlapping time slots", () => {
  const slots = [
    { id: "s1", label: "10", start: "10:00", minutes: 90 },
    { id: "s2", label: "11", start: "11:00", minutes: 45 },
    { id: "s3", label: "later", start: "13:30", minutes: 45 },
  ];
  const first = session("a", "Pairing", { owner: "Rita", col: "small", row: "s1" });
  it("keeps the convener and room free for the entire ninety minutes", () => {
    const e = event({ slots, sessions: [first, session("b", "Reviews", { owner: "RITA" })] });
    const suggestion = suggestLayout(e);
    expect(suggestion.placements).toEqual([{ sessionId: "b", slot: "s3", space: "small" }]);
    expect(applyLayout(e, [{ sessionId: "b", slot: "s2", space: "big" }]).placed).toBe(0);
    expect(
      agendaProblems({ ...e, sessions: applyLayout(e, suggestion.placements).sessions })
    ).toEqual([]);
  });
  it("checks both resources independently, allowing adjacent meetings", () => {
    const issues = (col: string, owner: string, minutes = 90) =>
      agendaProblems(
        event({
          slots: [{ ...slots[0], minutes }, ...slots.slice(1)],
          sessions: [first, session("b", "Reviews", { owner, row: "s2", col })],
        })
      ).map((x) => x.kind);
    expect(issues("small", "Rita")).toEqual(["shared", "convener"]);
    expect(issues("big", "RITA")).toEqual(["convener"]);
    expect(issues("small", "Jo")).toEqual(["shared"]);
    expect(issues("small", "Rita", 60)).toEqual([]);
  });
});

describe("suggestLayout", () => {
  const many = () =>
    event({
      spaces: [
        { id: "big", name: "Big room", seats: 30 },
        { id: "mid", name: "Middle room", seats: 12 },
        { id: "small", name: "Small room", seats: 8 },
      ],
      slots: [
        { id: "s1", label: "10:00" },
        { id: "s2", label: "11:00" },
        { id: "s3", label: "13:30" },
      ],
      sessions: [
        session("a", "A", { interest: 20, owner: "Ana" }),
        session("b", "B", { interest: 18, owner: "Ana" }),
        session("c", "C", { interest: 16 }),
        session("d", "D", { interest: 4, owner: "Ana" }),
        session("e", "E", { interest: 10 }),
      ],
    });

  it("spreads the most wanted one per slot, each in the smallest space that seats it", () => {
    const { placements, unplaced } = suggestLayout(many());
    expect(unplaced).toEqual([]);
    expect(placements).toEqual([
      { sessionId: "a", slot: "s1", space: "big" },
      { sessionId: "b", slot: "s2", space: "big" },
      { sessionId: "c", slot: "s3", space: "big" },
      // E (10 going) takes the 12-seat room; D, Ana's, skips 11:00 where she has B.
      { sessionId: "e", slot: "s1", space: "mid" },
      { sessionId: "d", slot: "s3", space: "small" },
    ]);
    // Deterministic: the same event gives the same layout.
    expect(suggestLayout(many())).toEqual(suggestLayout(many()));
  });

  it("keeps what the host placed, and leaves a session with no free cell", () => {
    const e = event({
      spaces: [{ id: "only", name: "Only room", seats: 5 }],
      slots: [{ id: "s1", label: "10:00" }],
      sessions: [
        session("kept", "Kept", { col: "only", row: "s1" }),
        session("left", "Left", { interest: 3 }),
      ],
    });
    const s = suggestLayout(e);
    expect(s.placements).toEqual([]);
    expect(s.unplaced).toEqual(["left"]);
    expect(s.notes).toEqual(["“Left” has no free place left."]);
  });

  it("takes the biggest free space when none seats everyone, and says so", () => {
    const e = event({ sessions: [session("x", "Crowd", { interest: 50 })] });
    const s = suggestLayout(e);
    expect(s.placements).toEqual([{ sessionId: "x", slot: "s1", space: "big" }]);
    expect(s.notes[0]).toMatch(
      /“Crowd” has 50 going, and the biggest free space at 10:00, Big room, seats 30\./
    );
  });

  it("applies a layout, skipping a cell taken since", () => {
    const e = many();
    const { placements } = suggestLayout(e);
    const taken = {
      ...e,
      sessions: [...e.sessions, session("z", "Z", { col: "big", row: "s1" })],
    };
    const { sessions, placed } = applyLayout(taken, placements);
    expect(placed).toBe(4);
    expect(sessions.find((s) => s.id === "a")?.col).toBeNull();
  });
});

describe("merging and the live board's posts", () => {
  it("rejects either merge direction before truncating notes or actions", () => {
    const make = (id: string) =>
      session(id, id, {
        actions: [1, 2, 3].map((n) => ({ id: id + n, text: "Task " + n, owner: id })),
      });
    const e = event({ sessions: [make("a"), make("b")] });
    expect(mergeSessions(e, "a", "b")).toBeNull();
    expect(mergeSessions(e, "b", "a")).toBeNull();
    expect(e.sessions.flatMap((s) => s.actions)).toHaveLength(6);
    const full = session("c", "c", { notes: Array(OPEN_SPACE_MAX.notes).fill("point") });
    expect(
      mergeSessions(event({ sessions: [full, session("d", "d", { notes: ["extra"] })] }), "c", "d")
    ).toBeNull();
  });

  it("merges: the higher Going stays, the title joins the detail, notes follow", () => {
    const e = event({
      sessions: [
        session("a", "Flaky tests", { interest: 4, note: "Our CI", notes: ["n1"] }),
        session("b", "Tests that fail at random", {
          interest: 9,
          notes: ["n2"],
          col: "big",
          row: "s1",
        }),
      ],
    });
    const merged = mergeSessions(e, "a", "b")!;
    expect(merged.map((s) => s.id)).toEqual(["a"]);
    expect(merged[0]).toMatchObject({
      interest: 9,
      note: "Our CI (also: Tests that fail at random)",
      notes: ["n1", "n2"],
    });
    expect(mergeSessions(e, "a", "a")).toBeNull();
    expect(mergeSessions(e, "a", "zz")).toBeNull();
  });

  it("keeps the merged proposal's convener and its own detail", () => {
    const e = event({
      sessions: [
        session("a", "Flaky tests", { interest: 4, owner: "Ana", note: "Our CI" }),
        session("b", "Random failures", { interest: 9, owner: "Bo", note: "Mobile\nsuite only" }),
        session("c", "CI speed", { owner: "ana" }),
        session("d", "Build times", { note: "Nightly builds" }),
      ],
    });
    // Another convener: named in the detail, with the merged one's own detail.
    expect(mergeSessions(e, "a", "b")!.find((s) => s.id === "a")).toMatchObject({
      owner: "Ana",
      interest: 9,
      note: "Our CI (also: Random failures, convened by Bo: Mobile suite only)",
    });
    // The same convener, spelt another way: not named again.
    expect(mergeSessions(e, "a", "c")!.find((s) => s.id === "a")).toMatchObject({
      owner: "Ana",
      note: "Our CI (also: CI speed)",
    });
    // No convener on the kept one: the merged one's convener becomes it.
    const kept = mergeSessions(e, "d", "b")!.find((s) => s.id === "d")!;
    expect(kept).toMatchObject({
      owner: "Bo",
      note: "Nightly builds (also: Random failures: Mobile suite only)",
    });
    expect(mergeSessions(e, "d", "a")!.find((s) => s.id === "d")!.owner).toBe("Ana");
    // Nobody convenes either: still none.
    expect(
      "owner" in
        mergeSessions(event({ sessions: [session("x", "One"), session("y", "Two")] }), "x", "y")![0]
    ).toBe(false);
  });

  it("prompts phones within the wall's cap", () => {
    expect(boardPrompt("What now?")).toBe(
      "Propose a session on “What now?”: one title per post. Upvote the ones you would go to."
    );
    expect(boardPrompt("x".repeat(400)).length).toBeLessThanOrEqual(277);
    expect(goingFromVotes(4)).toBe(5);
    expect(goingFromVotes(5000)).toBe(999);
  });

  it("adds posts not on the agenda as sessions, Going their upvotes + 1", () => {
    let n = 0;
    const e = event({ sessions: [session("a", "Flaky tests")] });
    const out = sessionsFromPosts(
      e,
      [
        { id: "p1", text: "flaky  TESTS", votes: 3, merged: [] },
        { id: "p2", text: "Docs", votes: 2, merged: ["Docs search", "Wiki"] },
        { id: "p3", text: "docs", votes: 1, merged: [] },
      ],
      () => `new${++n}`
    );
    expect(out.added).toEqual([{ sessionId: "new1", key: "docs", postId: "p2" }]);
    expect(out.sessions.at(-1)).toMatchObject({
      text: "Docs",
      interest: 3,
      note: "Also proposed: Docs search; Wiki",
      col: null,
    });
    // A full event says how many didn't fit.
    const full = event({
      sessions: Array.from({ length: OPEN_SPACE_MAX.sessions }, (_, i) =>
        session(`s${i}`, `S${i}`)
      ),
    });
    expect(sessionsFromPosts(full, [{ text: "More", votes: 0, merged: [] }]).left).toBe(1);
  });

  it("updates Going from the board's posts, and a saved round by the posts it collected", () => {
    const e = event({ sessions: [session("a", "Docs", { interest: 3 }), session("b", "Ops")] });
    const map = new Map([["p1", "a"]]);
    expect(goingFromBoard(e, map, [{ id: "p1", votes: 6 }]).sessions[0].interest).toBe(7);
    expect(goingFromBoard(e, map, [{ id: "zz", votes: 6 }]).changed).toBe(0);
    let n = 0;
    const round = sessionsFromRound(
      e,
      [
        { text: "docs", votes: 1, merged: [] },
        { text: "New one", votes: 0, merged: [] },
      ],
      new Map([["docs", "a"]]),
      () => `r${++n}`
    );
    expect(round.updated).toBe(1);
    expect(round.added).toEqual(["r1"]);
    expect(round.sessions.find((s) => s.id === "a")?.interest).toBe(2);
    expect(round.sessions.find((s) => s.id === "r1")?.interest).toBe(1);
  });

  it("never brings back a collected post whose session was merged or deleted", () => {
    // "CI speed" (a) was merged into "Build times" (b), and "Junk" (c) deleted.
    const e = event({ sessions: [session("b", "Build times", { interest: 9 })] });
    const collected = new Map([
      ["ci speed", "a"],
      ["build times", "b"],
      ["junk", "c"],
    ]);
    const round = sessionsFromRound(
      e,
      [
        { text: "CI speed", votes: 4, merged: [] },
        { text: "Build times", votes: 2, merged: [] },
        { text: "junk", votes: 0, merged: [] },
      ],
      collected,
      () => "r1"
    );
    expect(round.added).toEqual([]);
    expect(round.sessions.map((s) => s.id)).toEqual(["b"]);
    // The kept session's Going follows its own post.
    expect(round.updated).toBe(1);
    expect(round.sessions[0].interest).toBe(3);
  });

  it("leaves a session typed by hand alone when a post has its title", () => {
    const e = event({ sessions: [session("typed", "Flaky tests", { interest: 25 })] });
    const round = sessionsFromRound(e, [{ text: "flaky  TESTS", votes: 2, merged: [] }]);
    expect(round).toMatchObject({ added: [], updated: 0, left: 0 });
    expect(round.sessions).toBe(e.sessions);
    expect(round.sessions[0].interest).toBe(25);
  });
});

describe("now and next, status, setup", () => {
  it("finds the slot on now and the next one by the clock", () => {
    const e = event();
    expect(nowAndNext(e, 9 * 60)).toMatchObject({ now: null, next: { id: "s1" } });
    expect(nowAndNext(e, 10 * 60 + 30)).toMatchObject({ now: { id: "s1" }, next: { id: "s2" } });
    expect(nowAndNext(e, 10 * 60 + 50)).toMatchObject({ now: null, next: { id: "s2" } });
    expect(nowAndNext(e, 13 * 60)).toEqual({ now: null, next: null });
  });

  it("closes with a stamp and reopens without one", () => {
    const closed = withStatus(event(), "closed", "2026-11-21T10:00:00.000Z");
    expect(closed).toMatchObject({ status: "closed", closedAt: "2026-11-21T10:00:00.000Z" });
    expect(withStatus(closed, "open", AT).closedAt).toBeUndefined();
  });

  it("checks the set up, naming each field", () => {
    const blank = blankSetup();
    expect(blank.spaces.map((s) => s.name)).toEqual(["Space A", "Space B", "Space C", "Space D"]);
    expect(blank.slots.map((s) => s.start)).toEqual(["10:00", "11:00", "13:30"]);
    const bad = validateOpenSpace({
      ...blank,
      date: "2026-13-01",
      spaces: [
        { name: "Hall", seats: "0" },
        { name: "hall", seats: "" },
      ],
      slots: [{ label: "", start: "9am", minutes: "300" }],
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors).toMatchObject({
      title: "Give the event a title.",
      theme: "Write the theme as a question.",
      date: "Pick a date, or leave it empty.",
      "space-0-seats": "Seats are a whole number from 1 to 999, or empty.",
      "space-1-name": "Another space has this name.",
      "slot-0-label": "Name this slot, such as 10:00.",
      "slot-0-start": "Use a time such as 10:00, or leave it empty.",
      "slot-0-minutes": "Minutes are a whole number from 15 to 240, or empty.",
    });
    const ok = validateOpenSpace({ ...blank, title: " Guild day ", theme: "Why?" });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.values.spaces.map((s) => s.id)).toEqual(["space-1", "space-2", "space-3", "space-4"]);
    expect(ok.values.title).toBe("Guild day");
    // A year left half typed is a real day too.
    expect(validateOpenSpace({ ...blank, title: "A", theme: "B?", date: "0202-12-30" })).toEqual({
      ok: false,
      errors: { date: "Check the year." },
    });
    // An event's own lanes keep their ids.
    const again = validateOpenSpace(setupOf(event()));
    expect(again.ok && again.values.spaces.map((s) => s.id)).toEqual(["big", "small"]);
  });

  it("never hands a removed lane's id to a new one in the same save", () => {
    const e = event({
      spaces: spacesFrom(["A", "B", "C", "D"].map((n) => ({ name: `Space ${n}` }))),
      slots: slotsFrom([{ label: "10:00" }, { label: "13:30" }]),
      sessions: [
        session("d", "In space D", { col: "space-4", row: "slot-1" }),
        session("late", "At 13:30", { col: "space-1", row: "slot-2" }),
      ],
    });
    const d = setupOf(e);
    const out = validateOpenSpace({
      ...d,
      spaces: [...d.spaces.slice(0, 3), { name: "Hall", seats: "" }],
      slots: [d.slots[0], { label: "14:00", start: "", minutes: "" }],
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.values.spaces.map((s) => s.id)).toEqual([
      "space-1",
      "space-2",
      "space-3",
      "space-5",
    ]);
    expect(out.values.slots.map((s) => s.id)).toEqual(["slot-1", "slot-3"]);
    // Their sessions go back to Not placed yet, not into Hall or 14:00.
    expect(readSessions(e.sessions, out.values).map((s) => [s.id, s.col, s.row])).toEqual([
      ["d", null, null],
      ["late", null, null],
    ]);
  });

  it("never hands a lane added elsewhere while the form was open to a new one", () => {
    const e = event({
      spaces: spacesFrom([{ name: "Space A" }, { name: "Space B" }]),
      slots: slotsFrom([{ label: "10:00" }]),
    });
    // The host opens Set up; meanwhile Amr adds space-3 and places a session on it.
    const d = setupOf(e);
    const now = event({
      spaces: [...e.spaces, { id: "space-3", name: "Amr's room" }],
      slots: e.slots,
      sessions: [session("amr", "On Amr's room", { col: "space-3", row: "slot-1" })],
    });
    const draft = { ...d, spaces: [...d.spaces, { name: "Hall", seats: "" }] };
    const out = validateOpenSpace(withStoredLanes(draft, now));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.values.spaces.map((s) => s.id)).toEqual(["space-1", "space-2", "space-4"]);
    // The session goes back to Not placed yet, not under the host's Hall.
    expect(readSessions(now.sessions, out.values).map((s) => [s.id, s.col, s.row])).toEqual([
      ["amr", null, null],
    ]);
    // Without a stored event the draft is checked as it is.
    expect(withStoredLanes(draft, null)).toBe(draft);
  });

  it("keeps the lanes another tab added, changed or removed while the form was open", () => {
    const opened = event({ spaces: spacesFrom(["A", "B", "C"].map((name) => ({ name }))) });
    const [a, b] = opened.spaces;
    // Elsewhere: seats for A, C taken out, Garden and a 12:00 added, a session placed there.
    const now = event({
      spaces: [{ ...a, seats: 12 }, b, { id: "space-9", name: "Garden" }],
      slots: [...opened.slots, { id: "s9", label: "12:00", start: "12:00" }],
      sessions: [session("x", "Outside", { col: "space-9", row: "s9" })],
    });
    // In the form: A gets another name, B goes, Hall comes; the slots aren't touched.
    const d = setupOf(opened);
    const draft = {
      ...d,
      spaces: [{ ...d.spaces[0], name: "Atrium" }, d.spaces[2], { name: "Hall", seats: "" }],
    };
    const out = validateOpenSpace(withStoredLanes(draft, now));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const saved = withSetup(now, opened, out.values);
    expect(saved.spaces).toEqual([
      { id: "space-1", name: "Atrium", seats: 12 },
      { id: "space-4", name: "Hall" },
      { id: "space-9", name: "Garden" },
    ]);
    expect(saved.slots).toEqual(now.slots);
    expect(saved.sessions).toMatchObject([{ id: "x", col: "space-9", row: "s9" }]);
  });

  it("makes lanes from names, without blanks or repeats", () => {
    expect(
      spacesFrom([{ name: "A" }, { name: " a " }, { name: "" }, { name: "B", seats: 0 }])
    ).toEqual([
      { id: "space-1", name: "A" },
      { id: "space-2", name: "B" },
    ]);
    expect(slotsFrom([{ label: "09:00" }, { label: "After lunch" }])).toEqual([
      { id: "slot-1", label: "09:00", start: "09:00" },
      { id: "slot-2", label: "After lunch" },
    ]);
  });
});

describe("the example and the export", () => {
  const e = buildExample(new Date("2026-11-27T08:00:00.000Z"));

  it("has seven sessions, one not placed and one convener clash, all example ids", () => {
    expect(e.id).toMatch(/^example-/);
    expect(e.sessions).toHaveLength(7);
    expect(e.sessions.every((s) => s.id.startsWith("example-"))).toBe(true);
    expect(readOpenSpaceEvent(e)).toEqual(e);
    expect(agendaProblems(e).map((p) => p.kind)).toEqual(["convener", "unplaced"]);
    expect(fitsRow(e)).toBe(true);
    expect(OPEN_SPACE_PRINCIPLES.at(-1)).toMatch(/law of two feet/);
  });

  it("exports the agenda per slot, the unplaced, the proceedings and the credit", () => {
    const sent = {
      ...e,
      proceedings: "Two themes came up.",
      sessions: e.sessions.map((s) =>
        s.actions
          ? {
              ...s,
              actions: s.actions.map((a) => ({
                ...a,
                sentTo: [{ route: "retro-action" as const, targetId: "c1", at: AT }],
              })),
            }
          : s
      ),
    };
    const md = openSpaceToMarkdown(sent, { today: "2026-11-27" });
    expect(md).toContain("# Platform guild unconference");
    expect(md).toContain("> What would make our platform easier to build on?");
    expect(md).toContain("27 Nov 2026 · Open");
    expect(md).toContain("## 10:00 (10:00–10:45)");
    expect(md).toContain("| Garden | Self-service test environments | Priya | 18 |");
    expect(md).toContain(
      "## Not placed\n\n- What the platform team could stop doing (Sam) · 6 going"
    );
    expect(md).toContain("Two themes came up.");
    expect(md).toContain(
      "- Action: Draft templates for the three most common stacks (Priya) (sent to Retro Actions)"
    );
    expect(md).toContain("Open Space Technology was developed by Harrison Owen.");
    expect(md).toContain("Exported 27 Nov 2026.");
    expect(openSpaceToMarkdown(null, { today: "" })).toBe("# Open Space\n\nNo open space yet.\n");
    expect(openSpaceToMarkdown(e, { today: "" })).not.toContain("Exported");
  });

  it("escapes a pipe in a table cell", () => {
    const md = openSpaceToMarkdown(
      event({ sessions: [session("a", "A | B", { col: "big", row: "s1" })] }),
      { today: "" }
    );
    expect(md).toContain("| Big room | A \\| B |  | 0 |");
  });
});
