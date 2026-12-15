// @vitest-environment node
/**
 * The pages' reads of a story's counts (migration 0036): summed in the
 * database, one story or all, and soft, so a page shows no counts rather than
 * failing before the migration runs or in an outage.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  calls: [] as unknown[][],
  data: null as unknown,
  error: null as { message: string } | null,
  orders: [] as string[],
  ranges: [] as [number, number][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/squads/server", () => ({
  getSquadAdminClient: () => ({
    rpc: (...args: unknown[]) => {
      h.calls.push(args);
      let page: [number, number] | null = null;
      const chain = {
        abortSignal: () => chain,
        order: (column: string) => {
          h.orders.push(column);
          return chain;
        },
        // PostgREST's cap: 1000 rows at most, whatever the range.
        range: (from: number, to: number) => {
          h.ranges.push([from, to]);
          page = [from, Math.min(to, from + 999)];
          return chain;
        },
        then: (resolve: (value: unknown) => unknown) =>
          resolve({
            data: page && Array.isArray(h.data) ? h.data.slice(page[0], page[1] + 1) : h.data,
            error: h.error,
          }),
      };
      return chain;
    },
  }),
}));

import { getStoryTotals, listStoryTotals } from "@/lib/comics/store";
import { NO_TOTALS } from "@/lib/comics/stats";

beforeEach(() => {
  h.calls = [];
  h.data = null;
  h.error = null;
  h.orders = [];
  h.ranges = [];
});

describe("getStoryTotals", () => {
  it("asks the database for one story's sums", async () => {
    h.data = [
      { ep: 30, views: "12", visitors: 9, readers: 7, loves: 3, shares: 1, retros: 0, tools: 2 },
    ];
    expect(await getStoryTotals(30)).toEqual({
      views: 12,
      visitors: 9,
      readers: 7,
      loves: 3,
      shares: 1,
      retros: 0,
      tools: 2,
    });
    expect(h.calls).toEqual([["comic_story_totals", { p_ep: 30 }]]);
  });

  it("is no counts for a story nobody has read, or when the read fails", async () => {
    h.data = [];
    expect(await getStoryTotals(31)).toEqual(NO_TOTALS);
    h.error = { message: "function comic_story_totals(integer) does not exist" };
    expect(await getStoryTotals(31)).toEqual(NO_TOTALS);
  });
});

describe("listStoryTotals", () => {
  it("maps every story's sums by number", async () => {
    h.data = [
      { ep: 30, loves: 6 },
      { ep: "31", loves: "2" },
    ];
    const totals = await listStoryTotals();
    expect(totals.get(30)?.loves).toBe(6);
    expect(totals.get(31)?.loves).toBe(2);
    expect(h.calls).toEqual([["comic_story_totals"]]);
  });

  it("reads every story's sums past 1000, in number order a page at a time", async () => {
    h.data = Array.from({ length: 1626 }, (_, i) => ({ ep: 27 + i, loves: i }));
    const totals = await listStoryTotals();
    expect(totals.size).toBe(1626);
    expect(totals.get(1652)?.loves).toBe(1625);
    expect(h.orders).toEqual(["ep", "ep"]);
    expect(h.ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("is empty when the read fails", async () => {
    h.error = { message: "down" };
    expect((await listStoryTotals()).size).toBe(0);
  });
});
