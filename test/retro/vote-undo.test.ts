import { describe, expect, it } from "vitest";
import { retroFormats } from "@/lib/constants/retro-formats";
import { removalVotes, restoreVotes, type VoteRecord } from "@/app/(tools)/retro/vote-undo";
import type { BoardState, RetroCard } from "@/app/(tools)/retro/types";

const card = (id: string, votes: number): RetroCard => ({
  id,
  text: id,
  columnKey: "start",
  votes,
  groupedWith: id === "child" ? "parent" : null,
  isActionItem: false,
  assignee: "",
  discussing: false,
});
const base: BoardState = {
  format: retroFormats[0],
  phase: "vote",
  userVotes: 0,
  cards: [],
  timerSeconds: 300,
  timerRunning: false,
  discussingIndex: 0,
};
const removed = new Set(["parent", "child"]);

describe("a two-person retro with grouped votes", () => {
  it("keeps voter balances, cards and take-back controls in agreement for every three-vote split and re-spend", () => {
    let runs = 0;
    for (let me = 0; me <= 3; me++)
      for (let sam = 0; sam <= 3; sam++)
        for (let p = 0; p <= me; p++)
          for (let q = 0; q <= sam; q++)
            for (let again = 0; again <= 3; again++)
              for (let extra = 0; extra <= 3; extra++) {
                const before = {
                  ...base,
                  userVotes: me,
                  votesBy: { Sam: sam },
                  cards: [card("parent", p + q), card("child", me + sam - p - q)],
                };
                const record: VoteRecord = {
                  "": { parent: p, child: me - p },
                  sam: { parent: q, child: sam - q },
                };
                const { freed, ambiguous } = removalVotes(before, removed, record);
                const now = {
                  ...base,
                  userVotes: again,
                  votesBy: { Sam: extra },
                  cards: [card("other", extra + again)],
                };
                const { restored, updateRecord } = restoreVotes(
                  now,
                  before,
                  removed,
                  record,
                  freed,
                  false
                );
                const receipt = updateRecord({ "": { other: again }, sam: { other: extra } });
                const total = (v: string) => Object.values(receipt[v]).reduce((n, m) => n + m, 0);
                if (
                  ambiguous ||
                  restored.userVotes !== Math.min(3, me + again) ||
                  restored.votesBy?.Sam !== Math.min(3, sam + extra) ||
                  total("") !== restored.userVotes ||
                  total("sam") !== restored.votesBy.Sam ||
                  restored.cards.some(
                    (c) => c.votes !== (receipt[""][c.id] ?? 0) + (receipt.sam[c.id] ?? 0)
                  )
                )
                  throw new Error(JSON.stringify({ before, now, receipt, restored }));
                runs++;
              }
    expect(runs).toBe(1600);
  });
  it("cannot bring back an ambiguous round over new votes, a reduced budget, or repeat Undo", () => {
    const before = {
      ...base,
      userVotes: 5,
      votesPerPerson: 5 as const,
      cards: [card("parent", 5)],
    };
    for (const now of [base, { ...base, userVotes: 1, cards: [card("other", 1)] }]) {
      const { restored } = restoreVotes(now, before, removed, {}, new Map([["", 5]]), true);
      expect(restored.cards[0].votes).toBe(0);
      expect(restored.userVotes).toBe(now.userVotes);
      expect(
        restoreVotes(restored, before, removed, {}, new Map([["", 5]]), true).restored
      ).toEqual(restored);
    }
  });
});
