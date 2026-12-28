import { describe, expect, it } from "vitest";
import { carriedOverCard } from "@/app/(tools)/retro/archive";
import { retroActionsVerdict } from "@/app/(tools)/retro-actions/verdict";
import { actionsToMarkdown } from "@/app/(tools)/retro-actions/markdown";
import {
  RETRO_CURRENT_ID,
  collectRetroActions,
  rateRetros,
  summarizeRetroActions,
  withActionPatch,
} from "@/lib/retro/actions";
import { carryText } from "@/lib/retro/carried";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";

/**
 * Carry over dropped the due date: one click turned an action a month late
 * into one that isn't overdue and can't become it. The copy now keeps its
 * date until someone sets a new one, and the row says how often the action
 * was carried and when it was first agreed.
 */

const TODAY = "2026-12-28";
const card = (id: string, extra: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  text: "Fix the staging sandbox",
  votes: 0,
  groupedWith: null,
  isActionItem: true,
  assignee: "Sam",
  discussing: false,
  ...extra,
});
const board = (day: string | null, cards: RetroCard[]): RetroBoard => ({
  id: day ? `retro:${day}` : RETRO_CURRENT_ID,
  phase: "actions",
  cards,
  userVotes: 0,
  timerSeconds: 0,
  timerRunning: false,
  discussingIndex: 0,
  format: { id: "start-stop", name: "Start Stop", description: "", columns: [] },
  ...(day ? { archivedAt: `${day}T12:00:00.000Z` } : {}),
});
const carry = (from: RetroCard, id: string) => carriedOverCard(from, ["start"], id);
const read = (boards: RetroBoard[]) => collectRetroActions(boards, { today: TODAY });
const verdict = (boards: RetroBoard[]) => {
  return retroActionsVerdict(summarizeRetroActions(read(boards)), rateRetros(boards).settled);
};

const first = card("a", { dueDate: "2026-11-27" });
const once = carry(first, "b");
const twice = carry(once, "c");
const chain = [board(null, [twice]), board("2026-12-11", [once]), board("2026-11-13", [first])];

describe("an overdue action carried over", () => {
  it("is still overdue after one and two carry-overs", () => {
    expect(verdict([board(null, [once]), board("2026-11-13", [first])])).toMatch(
      /^1 action open, 1 overdue; /
    );
    expect(verdict(chain)).toMatch(/^1 action open, 1 overdue; /);
    expect(read(chain)).toMatchObject([{ id: "c", dueDate: "2026-11-27", overdue: true }]);
  });

  it("until someone sets a new date", () => {
    const moved = withActionPatch(chain[0], "c", { dueDate: "2027-01-15" })!;
    expect(verdict([moved, ...chain.slice(1)])).toMatch(/^1 action open; /);
  });

  it("an action without a date carries over as before", () => {
    expect(carry(card("x"), "y")).not.toHaveProperty("dueDate");
    expect(carry(card("x"), "y")).not.toHaveProperty("done");
  });
});

describe("how often it was carried", () => {
  const text = (boards: RetroBoard[]) => {
    return read(boards)[0].carry?.text ?? null;
  };

  it("counts the retros and names the first one's day", () => {
    expect(text(chain)).toBe("Carried over twice, from the retro closed on 13 Nov");
    expect(text(chain.slice(1))).toBe("Carried over, from the retro closed on 13 Nov");
    expect(text(chain.slice(2))).toBeNull();
    const thrice = [
      board(null, [carry(twice, "d")]),
      board("2026-12-25", [twice]),
      ...chain.slice(1),
    ];
    expect(text(thrice)).toBe("Carried over 3 times, from the retro closed on 13 Nov");
    expect(carryText({ times: 1, atLeast: false, firstAgreed: "2025-11-13" }, TODAY)).toBe(
      "Carried over, from the retro closed on 13 Nov 2025"
    );
  });

  it("doesn't guess past a retro that was deleted, or round a loop", () => {
    expect(text(chain.slice(0, 2))).toBe("Carried over at least twice");
    expect(text(chain.slice(0, 1))).toBe("Carried over");
    const loop = [
      board(null, [
        { ...twice, carriedFrom: "b" },
        { ...once, carriedFrom: "c", id: "b" },
      ]),
    ];
    expect(() => read(loop)).not.toThrow();
  });

  it("goes into the Markdown", () => {
    const actions = read(chain);
    const md = actionsToMarkdown(actions, summarizeRetroActions(actions));
    expect(md).toContain("overdue · carried over twice, from the retro closed on 13 Nov");
  });
});
