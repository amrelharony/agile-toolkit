import { describe, expect, it, vi } from "vitest";
import { retroFormats } from "@/lib/constants/retro-formats";
import { VISITOR_LIMITS } from "@/lib/realtime/visitor-rooms";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";
import { createIntentLedger, retireIds } from "@/app/(tools)/retro/room/intents";
import { lockOf } from "@/app/(tools)/retro/room/protocol";
import { toRoomSnapshot } from "@/app/(tools)/retro/room/snapshot";
import {
  applyReturn,
  inParts,
  planReturn,
  readHandOver,
  type HandOver,
} from "@/app/(tools)/retro/room/host-return";

/** The hand-over to a host who comes back to their own room, and what their board makes of it. */

const PAT = "pathost000000001";
const ANA = "ana0000000000001";
const BEN = "ben0000000000001";

function card(id: string, over: Partial<RetroCard> = {}): RetroCard {
  return {
    id,
    columnKey: "start",
    text: `Card ${id}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  };
}

function board(cards: RetroCard[], over: Partial<BoardState> = {}): BoardState {
  return {
    format: retroFormats[0],
    phase: "write",
    cards,
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
    ...over,
  };
}

/** What Ana hands Pat, through the wire. */
function handed(cards: RetroCard[], over: Partial<HandOver> = {}): HandOver {
  const members = [ANA, BEN].map((id) => ({ id, name: id.slice(0, 3) }));
  return JSON.parse(
    JSON.stringify({
      v: 2,
      to: PAT,
      whole: true,
      state: toRoomSnapshot(board(cards), {
        by: ANA,
        seq: 9,
        endsAt: Date.now() + 1_000_000,
        members,
        votesUsed: {},
        timer: { running: false, remaining: 300 },
        now: Date.now(),
        hideWhileWriting: false,
        votesPerPerson: 3,
      }),
      cards: cards.map((c) => ({ id: c.id, by: BEN, lock: lockOf(`key_${c.id}_0123456789`) })),
      votes: [],
      before: { phase: "write", texts: [], votes: [], spent: [] },
      ...over,
    } satisfies HandOver)
  ) as HandOver;
}

const context = () => ({
  selfId: PAT,
  waiting: true,
  counted: new Set<string>(),
});

describe("reading a hand-over", () => {
  it("reads its own, and refuses anything out of shape", () => {
    const good = handed([card("b1")]);
    expect(readHandOver(good)).toEqual(good);
    const vote = { cardId: "b1", by: BEN, lock: lockOf("a_key_0123456789") };
    expect(readHandOver({ ...good, undone: [vote] })).toEqual({ ...good, undone: [vote] });
    const bad: unknown[] = [
      null,
      "x",
      { ...good, v: 1 },
      { ...good, to: "nobody!" },
      { ...good, whole: "yes" },
      { ...good, state: { ...good.state, hostId: BEN } },
      { ...good, state: { ...good.state, cards: [card("b1", { text: "\u202Eevil" })] } },
      // Someone's card, or a vote, that isn't in it.
      { ...good, cards: [{ id: "b2", by: BEN, lock: null }] },
      { ...good, cards: [{ id: "b1", by: "x", lock: null }] },
      { ...good, cards: [{ id: "b1", by: BEN, lock: "short" }] },
      { ...good, votes: [{ cardId: "b2", by: BEN, lock: lockOf("a_key_0123456789") }] },
      { ...good, undone: "x" },
      { ...good, undone: [{ ...vote, cardId: "b2" }] },
      { ...good, undone: [{ ...vote, lock: "short" }] },
      { ...good, before: {} },
      { ...good, before: { ...good.before, votes: [["b1", -1]] } },
      { ...good, before: { ...good.before, texts: [["__proto__", "x"]] } },
      { ...good, before: { ...good.before, spent: [[BEN, 99]] } },
    ];
    for (const raw of bad) expect(readHandOver(raw)).toBeNull();
  });

  it("goes in parts when it is too big for one message, with no card left out", () => {
    const cards = Array.from({ length: 200 }, (_, i) =>
      card(`big_${i}`, { text: `${i} ${"word ".repeat(94)}`.trim() })
    );
    const parts = inParts(handed(cards));
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(JSON.stringify(p).length).toBeLessThanOrEqual(VISITOR_LIMITS.maxPayloadChars);
      expect(readHandOver(p)).not.toBeNull();
    }
    let mine = board([]);
    let ledger = createIntentLedger();
    const ctx = context();
    for (const p of parts) {
      const back = planReturn(mine, ledger, p, ctx);
      mine = applyReturn(mine, back.plan);
      ledger = back.ledger;
    }
    expect(mine.cards.map((c) => c.id)).toEqual(cards.map((c) => c.id));
  });
});

describe("the host's board and the room's become one", () => {
  it("adds what it lacks, keeps what it has, and says whose the new cards are", () => {
    const mine = board([card("p1"), card("b1", { groupedWith: "p1" })]);
    const h = handed([card("b1"), card("b2", { groupedWith: "b1" })]);
    const { plan, ledger } = planReturn(mine, createIntentLedger(), h, context());
    const joined = applyReturn(mine, plan);
    expect(joined.cards.map((c) => [c.id, c.groupedWith])).toEqual([
      ["p1", null],
      ["b1", "p1"],
      ["b2", null],
    ]);
    expect(ledger.ownerOf).toEqual({ b2: BEN });
    expect(ledger.cardLocks).toEqual({ b2: h.cards[1].lock });
    expect(ledger.cardsBy).toEqual({ [BEN]: 1 });
    // The same again changes nothing.
    const again = planReturn(joined, ledger, h, context());
    expect(applyReturn(joined, again.plan).cards).toEqual(joined.cards);
  });

  it("never names the host as the sender of a card: its screen would show it", () => {
    const h = handed([card("b2")], { cards: [{ id: "b2", by: PAT, lock: null }] });
    const { ledger } = planReturn(board([]), createIntentLedger(), h, context());
    expect(ledger.ownerOf).toEqual({ b2: ANA });
  });

  it("leaves a card the host took off the board off it", () => {
    const ledger = retireIds(createIntentLedger(), ["b1"]);
    const { plan } = planReturn(board([]), ledger, handed([card("b1"), card("b2")]), context());
    expect(plan.add.map((c) => c.id)).toEqual(["b2"]);
  });

  it("puts a card of a column the host has dropped meanwhile where it can be seen", () => {
    const h = handed([card("b1", { columnKey: "gone" })]);
    const { plan } = planReturn(board([]), createIntentLedger(), h, context());
    expect(plan.add.map((c) => c.columnKey)).toEqual([retroFormats[0].columns[0].key]);
  });

  it("adds the votes cast meanwhile once, whoever hands them over again", () => {
    const mine = board([card("p1", { votes: 2 })], { phase: "vote" });
    // The room had one vote on it when Pat was last heard, and has three now.
    const h = handed([card("p1", { votes: 3 })], {
      before: { phase: "vote", texts: [], votes: [["p1", 1]], spent: [[BEN, 1]] },
    });
    h.state.votesUsed = { [BEN]: 3 };
    const ctx = context();
    const start = { ...createIntentLedger(), votesUsed: { [BEN]: 1 } };
    const { plan, ledger } = planReturn(mine, start, h, ctx);
    const joined = applyReturn(mine, plan);
    expect(joined.cards[0].votes).toBe(4);
    expect(ledger.votesUsed).toEqual({ [BEN]: 3 });
    const again = planReturn(joined, ledger, h, ctx);
    expect(applyReturn(joined, again.plan).cards[0].votes).toBe(4);
    expect(again.ledger.votesUsed).toEqual({ [BEN]: 3 });
  });

  it("a vote the stand-in took back comes off once, whether the host heard it or not", () => {
    const lock = lockOf("a_key_0123456789");
    for (const heard of [true, false]) {
      // Ana's and Ben's when Pat was last heard; Ana takes hers back as Pat goes.
      const mine = board([card("p1", { votes: heard ? 1 : 2 })], { phase: "vote" });
      const h = handed([card("p1", { votes: 1 })], {
        before: {
          phase: "vote",
          texts: [],
          votes: [["p1", 2]],
          spent: [
            [ANA, 1],
            [BEN, 1],
          ],
        },
        undone: [{ cardId: "p1", by: ANA, lock }],
      });
      h.state.votesUsed = { [BEN]: 1 };
      const start = {
        ...createIntentLedger(),
        votesUsed: { [BEN]: 1, [ANA]: heard ? 0 : 1 },
        voteLocks: { [ANA]: { p1: heard ? [] : [lock] } },
      };
      const { plan, ledger } = planReturn(mine, start, h, context());
      expect(applyReturn(mine, plan).cards[0].votes).toBe(1);
      expect(ledger.votesUsed).toEqual({ [BEN]: 1, [ANA]: 0 });
      expect(ledger.voteLocks[ANA].p1).toEqual([]);
    }
  });

  it("a vote both heard isn't added when the card's count ends as it was", () => {
    const lock = lockOf("a_key_0123456789");
    // Pat heard Ben's vote and couldn't say so. Under Ana one more was taken back.
    const mine = board([card("p1", { votes: 2 })], { phase: "vote" });
    const h = handed([card("p1", { votes: 1 })], {
      votes: [{ cardId: "p1", by: BEN, lock }],
      before: { phase: "vote", texts: [], votes: [], spent: [[BEN, 1]] },
    });
    h.state.votesUsed = { [BEN]: 1 };
    const start = {
      ...createIntentLedger(),
      votesUsed: { [BEN]: 2 },
      voteLocks: { [BEN]: { p1: [lockOf("the_first_0123456"), lock] } },
    };
    const { plan, ledger } = planReturn(mine, start, h, context());
    expect(applyReturn(mine, plan).cards[0].votes).toBe(1);
    expect(ledger.votesUsed).toEqual({ [BEN]: 1 });
  });

  it("a vote taken back by a stand-in who was cut off comes off after the next one's hand-over", () => {
    const lock = lockOf("a_key_0123456789");
    // Ben stood in after Ana, and handed the room over with her vote still in it.
    const mine = board([card("p1", { votes: 2 })], { phase: "vote" });
    const start = {
      ...createIntentLedger(),
      votesUsed: { [ANA]: 1, [BEN]: 1 },
      voteLocks: { [ANA]: { p1: [lock] } },
    };
    const h = handed([card("p1")], { undone: [{ cardId: "p1", by: ANA, lock }] });
    const ctx = { ...context(), counted: new Set(["card:p1", `member:${ANA}`, `member:${BEN}`]) };
    const { plan, ledger } = planReturn(mine, start, h, ctx);
    const joined = applyReturn(mine, plan);
    expect(joined.cards[0].votes).toBe(1);
    expect(ledger.votesUsed).toEqual({ [ANA]: 0, [BEN]: 1 });
    // Handed over again, it comes off once.
    const again = planReturn(joined, ledger, h, ctx);
    expect(applyReturn(joined, again.plan).cards[0].votes).toBe(1);
  });

  it("nor does it come off twice when the next one had gone on from their count", () => {
    const [gone, kept] = [lockOf("gone_key_0123456"), lockOf("kept_key_0123456")];
    // Ana moved a vote; Ben followed her, stood in next, and handed that over.
    const mine = board([card("p1"), card("p2", { votes: 1 })], { phase: "vote" });
    const start = {
      ...createIntentLedger(),
      votesUsed: { [ANA]: 1 },
      voteLocks: { [ANA]: { p1: [gone] } },
    };
    const h = handed([card("p1"), card("p2", { votes: 1 })], {
      votes: [{ cardId: "p2", by: ANA, lock: kept }],
      undone: [{ cardId: "p1", by: ANA, lock: gone }],
    });
    h.state.votesUsed = { [ANA]: 1 };
    const ctx = { ...context(), counted: new Set(["card:p1", "card:p2", `member:${ANA}`]) };
    const { plan, ledger } = planReturn(mine, start, h, ctx);
    expect(applyReturn(mine, plan).cards.map((c) => c.votes)).toEqual([0, 1]);
    expect(ledger.votesUsed).toEqual({ [ANA]: 1 });
  });

  it("a vote cast by a stand-in who was cut off counts after the next one's hand-over", () => {
    const [bens, anas] = [lockOf("bens_key_0123456"), lockOf("anas_key_0123456")];
    // Ben stood in after Ana, and handed the room over with his vote in it.
    const mine = board([card("p1", { votes: 1 })], { phase: "vote" });
    const start = {
      ...createIntentLedger(),
      votesUsed: { [BEN]: 1 },
      voteLocks: { [BEN]: { p1: [bens] } },
    };
    const h = handed([card("p1", { votes: 2 })], {
      votes: [
        { cardId: "p1", by: BEN, lock: bens },
        { cardId: "p1", by: ANA, lock: anas },
      ],
    });
    h.state.votesUsed = { [ANA]: 1, [BEN]: 1 };
    const ctx = { ...context(), counted: new Set(["card:p1", `member:${BEN}`]) };
    const { plan, ledger } = planReturn(mine, start, h, ctx);
    const joined = applyReturn(mine, plan);
    expect(joined.cards[0].votes).toBe(2);
    expect(ledger.votesUsed).toEqual({ [ANA]: 1, [BEN]: 1 });
    // Handed over again, it is there once.
    const again = planReturn(joined, ledger, h, ctx);
    expect(applyReturn(joined, again.plan).cards[0].votes).toBe(2);
  });

  it("a second hand-over brings no lock for a vote taken back since", () => {
    const [kept, gone] = [lockOf("kept_key_0123456"), lockOf("gone_key_0123456")];
    const h = handed([card("p1", { votes: 1 })], {
      votes: [{ cardId: "p1", by: BEN, lock: gone }],
    });
    h.state.votesUsed = { [BEN]: 1 };
    const mine = board([card("p1", { votes: 1 })], { phase: "vote" });
    const counted = { ...context(), counted: new Set(["card:p1", `member:${BEN}`]) };
    const start = { ...createIntentLedger(), votesUsed: { [BEN]: 1 } };
    const all = { ...start, voteLocks: { [BEN]: { p1: [kept] } } };
    expect(planReturn(mine, all, h, counted).ledger.voteLocks[BEN].p1).toEqual([kept]);
    // One it counts without knowing whose key opens it gets its lock.
    expect(planReturn(mine, start, h, counted).ledger.voteLocks[BEN].p1).toEqual([gone]);
  });

  it("takes the bigger count from someone who joined after the host had gone", () => {
    const mine = board([card("p1", { votes: 2 }), card("p2", { votes: 1 })], { phase: "vote" });
    const h = handed([card("p1", { votes: 3 }), card("p2")], { before: null });
    const { plan } = planReturn(mine, createIntentLedger(), h, context());
    expect(applyReturn(mine, plan).cards.map((c) => c.votes)).toEqual([3, 1]);
  });

  it("the host's own countdown stays when nobody touched the room's, a new one too", () => {
    const own = board([], { phase: "write", timerRunning: true, timerSeconds: 420 });
    const h = (was: unknown, now: { running: boolean; remaining: number }): HandOver => {
      const base = handed([]);
      return JSON.parse(
        JSON.stringify({
          ...base,
          state: { ...base.state, timer: { ...base.state.timer, ...now } },
          before: { ...base.before, timer: was },
        })
      ) as HandOver;
    };
    const timerFrom = (raw: HandOver) =>
      planReturn(own, createIntentLedger(), readHandOver(raw)!, context()).plan.round?.timer;
    const left = { running: true, remaining: 100 };
    // As it was, give or take the way between two devices, or run out meanwhile.
    expect(timerFrom(h(left, { running: true, remaining: 98 }))).toBeNull();
    expect(
      timerFrom(h({ running: true, remaining: 0 }, { running: false, remaining: 0 }))
    ).toBeNull();
    // Paused, or set again: that is the room's countdown now.
    for (const now of [
      { running: false, remaining: 100 },
      { running: true, remaining: 300 },
    ]) {
      expect(timerFrom(h(left, now))).toMatchObject(now);
    }
    // A stand-in on an older build doesn't say what it was.
    expect(timerFrom(h(undefined, left))).toMatchObject(left);
    for (const bad of [null, "x", { running: 1, remaining: 5 }, { running: true, remaining: -1 }]) {
      expect(readHandOver(h(bad, left))).toBeNull();
    }
  });

  it("the room's countdown goes on from what the hand-over says is left", () => {
    vi.useFakeTimers({ now: 2_000_000, toFake: ["Date"] });
    try {
      const plan = (timer: { running: boolean; remaining: number }) => ({
        add: [],
        votes: new Map<string, number>(),
        texts: new Map<string, { was: string; text: string }>(),
        round: { phase: "vote" as const, timer },
      });
      const mine = board([], { timerRunning: true, timerEndsAt: 1_990_000 });
      expect(applyReturn(mine, plan({ running: true, remaining: 60 }))).toMatchObject({
        timerSeconds: 60,
        timerRunning: true,
        timerEndsAt: 2_060_000,
      });
      const paused = applyReturn(mine, plan({ running: false, remaining: 45 }));
      expect(paused).toMatchObject({ timerSeconds: 45, timerRunning: false });
      expect(paused).not.toHaveProperty("timerEndsAt");
    } finally {
      vi.useRealTimers();
    }
  });

  it("only cards come late: the phase stays where the host has gone on to", () => {
    const mine = board([], { phase: "vote", timerSeconds: 60 });
    const { plan } = planReturn(mine, createIntentLedger(), handed([card("b1")]), {
      ...context(),
      waiting: false,
    });
    expect(applyReturn(mine, plan)).toMatchObject({ phase: "vote", timerSeconds: 60 });
    expect(plan.add).toHaveLength(1);
  });
});
