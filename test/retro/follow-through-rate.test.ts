/**
 * One follow-through for the team, wherever it is read (rateRetros): a
 * carried action once, overall retros left out, an action finished where it
 * was sent counted as done, and the retros before compared at the same
 * point, so a steady team doesn't read as slipping.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HandoffLink,
  Impediment,
  RetroBoard,
  RetroCard,
  Workspace,
} from "@/lib/stores/workspace-types";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { fisherMidP } from "@/lib/analytics/fisher";
import { blankRetroBoard } from "@/lib/retro/board";
import {
  RETRO_CURRENT_ID,
  collectRetroActions,
  followThroughByRetro,
  rateRetros,
  summarizeRetroActions,
  targetDoneIn,
  targetDoneOnIn,
} from "@/lib/retro/actions";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";
import { createRng } from "@/lib/utils/random";
import { retroActionsVerdict } from "@/app/(tools)/retro-actions/verdict";
import { retroFollowThrough } from "@/app/(tools)/sprint-metrics/view";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 14, 10).getTime();
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const card = (id: string, over: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  // Short ids share no word, so no recurring problem is read into them.
  text: id,
  votes: 0,
  groupedWith: null,
  isActionItem: true,
  assignee: "Sam",
  discussing: false,
  ...over,
});
const done = (daysAgo: number) => ({ done: true, doneAt: iso(daysAgo) });
const past = (daysAgo: number, cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(retroFormats[0]),
  id: `retro:${iso(daysAgo)}`,
  archivedAt: iso(daysAgo),
  cards,
  ...over,
});
const current = (cards: RetroCard[] = []): RetroBoard => ({
  ...blankRetroBoard(retroFormats[0]),
  id: RETRO_CURRENT_ID,
  cards,
});
const overall = (daysAgo: number, cards: RetroCard[]): RetroBoard => ({
  ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: ["Checkout", "Payments"] }),
  id: `retro:${iso(daysAgo)}`,
  archivedAt: iso(daysAgo),
  cards,
});
const sentToImpediment = (targetId: string): { sentTo: HandoffLink[] } => ({
  sentTo: [{ route: "impediment", targetId, at: iso(20) }],
});
const impediment = (id: string, resolvedDaysAgo?: number): Impediment => ({
  id,
  title: id,
  severity: "high",
  raisedAt: iso(20).slice(0, 10),
  ...(resolvedDaysAgo === undefined ? {} : { resolvedAt: iso(resolvedDaysAgo).slice(0, 10) }),
});

/** The sentence above the page's list. */
const verdict = (boards: RetroBoard[], impediments: Impediment[] = []) => {
  const data = { impediments };
  const targetDone = targetDoneIn(data);
  const { settled } = rateRetros(boards, { targetDone, targetDoneOn: targetDoneOnIn(data) });
  const today = iso(0).slice(0, 10);
  const summary = summarizeRetroActions(collectRetroActions(boards, { today, targetDone }));
  return retroActionsVerdict(summary, settled, NOW);
};
const nextSteps = (boards: RetroBoard[], impediments: Impediment[] = []) => {
  const rule = getNextStepRule("retro-actions")!;
  const ws = { retroBoards: boards, impediments, kanbanBoards: [], stories: [] };
  return rule.steps(rule.select(ws as unknown as Workspace)).map((s) => `${s.label} | ${s.detail}`);
};

beforeAll(loadAllNextStepRules);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("the next step and the page", () => {
  it("agree that an action finished where it was sent isn't overdue", () => {
    const boards = [
      past(10, [card("a", { dueDate: iso(5).slice(0, 10), ...sentToImpediment("imp") })]),
      current(),
    ];
    expect(nextSteps(boards, [impediment("imp")])[0]).toMatch(/^Raise the 1 overdue action/);
    const fixed = [impediment("imp", 3)];
    expect(verdict(boards, fixed)).toBe(
      "Nothing open: the one action is done; the last retro got 1 of 1 action done."
    );
    expect(nextSteps(boards, fixed)).toEqual([]);
  });

  it("agree that the newest retro isn't rated until the next one starts", () => {
    const agreed = (key: string, finished: number, daysAgo: number) =>
      Array.from({ length: 4 }, (_, i) =>
        card(`${key}${i}`, i < finished ? done(daysAgo) : undefined)
      );
    const boards = [
      past(29, agreed("a", 3, 20)),
      past(15, agreed("b", 2, 8)),
      past(1, agreed("c", 0, 0)),
    ];
    expect(verdict(boards)).toBe(
      "7 actions open; the last 2 retros got 5 of 8 actions done (63%)."
    );
    // Before: "Agree fewer…: The last 3 retros got 5 of 12 actions done."
    expect(nextSteps(boards)).toEqual([]);
    // The next retro has started, so all three are rated, and they are low.
    expect(nextSteps([...boards, current()])).toEqual([
      "Agree fewer, owned actions at the next retro | The last 3 retros got 5 of 12 actions done.",
    ]);
  });

  it("agree when every action was sent on and finished there", () => {
    const boards = [43, 29, 15].map((daysAgo, i) =>
      past(daysAgo, [
        card(`${i}a`, sentToImpediment(`imp${i}a`)),
        card(`${i}b`, sentToImpediment(`imp${i}b`)),
      ])
    );
    const impediments = [0, 1, 2].flatMap((i) => [
      impediment(`imp${i}a`, 5),
      impediment(`imp${i}b`, 5),
    ]);
    const all = [...boards, current()];
    expect(verdict(all, impediments)).toBe(
      "Nothing open: all 6 actions are done; the last 3 retros got 6 of 6 actions done (100%)."
    );
    expect(nextSteps(all, impediments)).toEqual([]);
  });
});

describe("a carried action", () => {
  // Agreed five retros ago, carried onto each later board, done at last.
  const boards = [
    past(57, [card("a")]),
    past(43, [card("a2", { carriedFrom: "a" })]),
    past(29, [card("a3", { carriedFrom: "a2" })]),
    past(15, [card("a4", { carriedFrom: "a3", ...done(16) })]),
    current(),
  ];

  it("counts once, on the retro that agreed it", () => {
    // Before: "the last 3 retros got 3 of 3 actions done (100%)".
    expect(verdict(boards)).toBe(
      "Nothing open: the one action is done; the last retro got 1 of 1 action done."
    );
    const { settled } = rateRetros(boards);
    expect(settled.map((r) => [r.agreed, r.done])).toEqual([
      [1, 1],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    // Done 41 days after that retro closed, on a copy three boards later.
    expect(settled[0].doneAfter).toEqual([41]);
    expect(retroFollowThrough(boards, 3)).toMatchObject({ retros: 1, agreed: 1, done: 1 });
  });

  it("counts on the first copy left once the retro that agreed it is gone", () => {
    const { settled } = rateRetros(boards.slice(1));
    expect(settled.map((r) => [r.agreed, r.done])).toEqual([
      [1, 1],
      [0, 0],
      [0, 0],
    ]);
  });

  it("still shows on every board it passed, for the retro's own list", () => {
    expect(followThroughByRetro(boards).map((r) => [r.agreed, r.done])).toEqual([
      [1, 1],
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
    // The first retro agreed it, the others got it from there: Retro Actions
    // counts it once, so the board says how many of its actions those are.
    expect(followThroughByRetro(boards).map((r) => r.fromEarlier)).toEqual([undefined, 1, 1, 1]);
    // With the retro that agreed it gone, the first copy left is where it counts.
    expect(followThroughByRetro(boards.slice(1)).map((r) => r.fromEarlier)).toEqual([
      undefined,
      1,
      1,
    ]);
  });
});

describe("an overall retro", () => {
  const team = [
    past(29, [card("a", done(20)), card("b", done(20)), card("c", done(20))]),
    past(15, [card("d"), card("e"), card("f"), card("g")]),
  ];
  const shared = Array.from({ length: 5 }, (_, i) => card(`o${i}`));

  it("keeps its actions in the list, and out of the team's rate", () => {
    const boards = [...team, overall(0, shared)];
    // Before: "the last 3 retros got 3 of 12 actions done (25%)".
    expect(verdict(boards)).toBe("9 actions open; the last retro got 3 of 3 actions done (100%).");
    // Holding one doesn't settle the team's newest retro either.
    expect(rateRetros(boards).pending).toMatchObject({ agreed: 4, done: 0 });
    expect(retroFollowThrough(boards, 3)).toMatchObject({ retros: 1, agreed: 3, done: 3 });
  });

  it("gives the team an action it carried from there", () => {
    const boards = [
      overall(29, [card("o")]),
      past(15, [card("o2", { carriedFrom: "o", ...done(12) })]),
      current(),
    ];
    expect(rateRetros(boards).settled.map((r) => [r.agreed, r.done])).toEqual([[1, 1]]);
  });
});

describe("the comparison with the retros before", () => {
  /** A team that finishes one of four actions by the next retro, and one more by each later one. */
  const steady = (retros: number) =>
    Array.from({ length: retros }, (_, i) => {
      const daysAgo = 14 * (retros - i);
      return past(
        daysAgo,
        Array.from({ length: 4 }, (_, k) => {
          const finished = daysAgo - 14 * (k + 1) + 4;
          return card(`${i}-${k}`, finished > 0 ? done(finished) : undefined);
        })
      );
    });

  it("doesn't call a steady team down: each side is counted at the same age", () => {
    // Before: "…6 of 12 actions done (50%), down from 100% in the 3 before."
    expect(verdict([...steady(6), current()])).toBe(
      "6 actions open; the last 3 retros got 6 of 12 actions done (50%); the 3 before had 6 of 12 at the same point."
    );
  });

  it("compares nothing when an action was done on an unknown day", () => {
    const boards = steady(6).map((b) => ({
      ...b,
      cards: b.cards.map((c, k) => (k === 3 && c.done ? { ...c, doneAt: undefined } : c)),
    }));
    const { settled } = rateRetros([...boards, current()]);
    expect(settled.map((r) => [r.agreed, r.done, r.undated])).toEqual([
      [4, 4, 1],
      [4, 4, 1],
      [4, 4, 1],
      [4, 3, 0],
      [4, 2, 0],
      [4, 1, 0],
    ]);
    expect(verdict([...boards, current()])).toBe(
      "6 actions open; the last 3 retros got 6 of 12 actions done (50%)."
    );
  });

  it("never says down from 67% to 67%", () => {
    // 4 of 6 done in each of six retros, the newer ones without the day: their
    // done actions counted in the share and not in the comparison beside it.
    const boards = [98, 84, 70, 56, 42, 28].map((daysAgo, i) =>
      past(
        daysAgo,
        Array.from({ length: 6 }, (_, k) =>
          card(
            `${i}-${k}`,
            k > 3 ? undefined : daysAgo > 60 ? done(daysAgo - 5) : { done: true, doneAt: undefined }
          )
        )
      )
    );
    expect(verdict([...boards, current()])).toBe(
      "12 actions open; the last 3 retros got 12 of 18 actions done (67%)."
    );
  });

  it("rarely calls a steady team up or down, and names most real changes", () => {
    const rng = createRng(7);
    const share = (per: number, byNext: (retro: number) => number, later: number) => {
      const said = { up: 0, down: 0 };
      const RUNS = 400;
      for (let run = 0; run < RUNS; run++) {
        const boards = Array.from({ length: 6 }, (_, i) => {
          const daysAgo = 14 * (6 - i);
          return past(
            daysAgo,
            Array.from({ length: per }, (_, k) => {
              for (let at = daysAgo - 7, first = true; at > 0; at -= 14, first = false) {
                if (rng() < (first ? byNext(i) : later)) return card(`${i}-${k}`, done(at));
              }
              return card(`${i}-${k}`);
            })
          );
        });
        const text = verdict([...boards, current()]);
        if (/, up from/.test(text)) said.up++;
        if (/, down from/.test(text)) said.down++;
      }
      return { up: said.up / RUNS, down: said.down / RUNS };
    };
    // A quarter by the next retro and a little more each time after.
    const slow = share(4, () => 0.25, 0.075);
    expect(slow.up + slow.down).toBeLessThan(0.12);
    const quick = share(5, () => 0.6, 0.25);
    expect(quick.up + quick.down).toBeLessThan(0.12);
    // From 30% to 80% by the next retro, and the other way round.
    const better = share(5, (i) => (i < 3 ? 0.3 : 0.8), 0.075);
    expect(better.up).toBeGreaterThan(0.7);
    expect(better.down).toBe(0);
    const worse = share(5, (i) => (i < 3 ? 0.8 : 0.3), 0.075);
    expect(worse.down).toBeGreaterThan(0.7);
    // 1,600 made-up teams take 3 to 6 seconds on a busy machine.
  }, 15_000);
});

describe("when a target was finished", () => {
  const link = (route: HandoffLink["route"], targetId: string): HandoffLink => ({
    route,
    targetId,
    at: iso(20),
  });

  it("is the impediment's resolved day, or the card's or story's done stamp", () => {
    const on = targetDoneOnIn({
      impediments: [impediment("i", 3), impediment("open")],
      kanbanBoards: [
        {
          id: "kanban",
          cards: [
            { id: "k", column: "done", completedAt: iso(4) },
            { id: "wip", column: "in-progress", completedAt: iso(9) },
          ],
        },
      ] as never,
      stories: [
        { id: "s", status: "done", doneAt: iso(6) },
        { id: "old", status: "done" },
      ] as never,
    });
    expect(on(link("impediment", "i"))).toBe(iso(3).slice(0, 10));
    expect(on(link("impediment", "open"))).toBeUndefined();
    expect(on(link("kanban", "k"))).toBe(iso(4));
    // Moved back out of Done: not finished, whatever stamp is left.
    expect(on(link("kanban", "wip"))).toBeUndefined();
    expect(on(link("backlog-story", "s"))).toBe(iso(6));
    expect(on(link("backlog-story", "old"))).toBeUndefined();
    expect(on(link("backlog-story", "gone"))).toBeUndefined();
  });
});

describe("Fisher's mid-P", () => {
  it("matches worked values, and is the same from both sides", () => {
    // 12 of 15 against 6 of 15: the split itself has chance 0.026329 and the
    // rarer ones 0.003888 on each side, so 0.0604 plain and 0.0341 mid-P.
    expect(fisherMidP(12, 15, 6, 15)).toBeCloseTo(0.034104, 5);
    expect(fisherMidP(6, 15, 12, 15)).toBeCloseTo(fisherMidP(12, 15, 6, 15), 12);
    // 3 of 3 against 0 of 3: 2 of the 20 equally likely splits, counted half.
    expect(fisherMidP(3, 3, 0, 3)).toBeCloseTo(0.05, 10);
    expect(fisherMidP(5, 10, 5, 10)).toBeGreaterThan(0.6);
    expect(fisherMidP(0, 5, 0, 5)).toBe(0.5);
    expect(fisherMidP(900, 1000, 100, 1000)).toBeLessThan(1e-100);
  });

  it("isn't a number for counts that can't be", () => {
    expect(fisherMidP(4, 3, 1, 3)).toBeNaN();
    expect(fisherMidP(1.5, 3, 1, 3)).toBeNaN();
    expect(fisherMidP(-1, 3, 1, 3)).toBeNaN();
  });
});
