// @vitest-environment node
/**
 * allRows, the owner routes' paged read: every page until a short one, a row
 * met on two pages kept once, and nothing at all when a page fails. And the
 * story list built on it, which the Unused art sweep trusts to be whole.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-user", () => ({ requireAuthorizedUser: async () => ({}) }));
vi.mock("@/lib/squads/server", () => ({ getSquadAdminClient: () => null }));

import { allRows, loadStories, loadSummaries } from "@/app/api/comics/_owner";

type Row = { id: number };
const rows = (from: number, count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({ id: from + i }));

describe("allRows", () => {
  it("reads page after page until a short one, keeping a row seen twice once", async () => {
    const asked: [number, number][] = [];
    const page = async (from: number, to: number) => {
      asked.push([from, to]);
      // A full first page; then the last row again (a row that moved), plus 9 new.
      return from === 0
        ? { data: rows(0, 1000), error: null }
        : { data: rows(999, 10), error: null };
    };
    const all = await allRows<Row>(page, (r) => String(r.id));
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(all).toHaveLength(1009);
    expect(new Set(all?.map((r) => r.id)).size).toBe(1009);
  });

  it("stops after one page that isn't full", async () => {
    const page = vi.fn(async () => ({ data: rows(0, 3), error: null }));
    expect(await allRows<Row>(page, (r) => String(r.id))).toHaveLength(3);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("is nothing, and says why, when a later page fails", async () => {
    const onError = vi.fn();
    const failure = { code: "57014", message: "statement timeout" };
    const page = async (from: number) =>
      from === 0 ? { data: rows(0, 1000), error: null } : { data: null, error: failure };
    expect(await allRows<Row>(page, (r) => String(r.id), onError)).toBeNull();
    expect(onError).toHaveBeenCalledWith(failure);
  });
});

/** PostgREST's cap, for real: whatever a read asks for, 1000 rows at most come back. */
function cappedAdmin(rows: Record<string, unknown>[], calls: string[]) {
  return {
    from: () => {
      let ordered = false;
      let range: [number, number] = [0, Number.MAX_SAFE_INTEGER];
      const chain = {
        select: () => chain,
        order: (column: string) => {
          ordered = true;
          calls.push(`order:${column}`);
          return chain;
        },
        range: (from: number, to: number) => {
          range = [from, to];
          calls.push(`range:${from}-${to}`);
          return chain;
        },
        returns: () => chain,
        then: (resolve: (value: unknown) => unknown) => {
          const sorted = ordered ? [...rows].sort((a, b) => Number(a.ep) - Number(b.ep)) : rows;
          const page = sorted.slice(range[0], Math.min(range[1] + 1, range[0] + 1000));
          return resolve({ data: page, error: null });
        },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const storyRow = (ep: number) => ({
  ep,
  collection: "weekly",
  source_id: `AAW-${ep}`,
  title: `Story ${ep}`,
  lesson: "",
  squad_question: "",
  cast_names: [],
  themes: [],
  panels: [{ pathFull: `full-${ep}`, pathSmall: `small-${ep}`, alt: "Shown." }],
  share_path: `share-${ep}`,
  book_page: null,
  release_at: null,
  first_released_at: null,
  updated_at: "2026-12-01T00:00:00.000Z",
});

describe("loadStories", () => {
  it("reads every story past PostgREST's 1000, so no live art looks unused", async () => {
    // Out of order on purpose: only the read's own order makes the pages line up.
    const rows = Array.from({ length: 1626 }, (_, i) => storyRow(1626 - i));
    const calls: string[] = [];
    const stories = await loadStories(cappedAdmin(rows, calls));
    expect(stories).toHaveLength(1626);
    expect(stories?.map((s) => s.ep)).toEqual(Array.from({ length: 1626 }, (_, i) => i + 1));
    expect(stories?.at(-1)?.panels[0].pathSmall).toBe("small-1626");
    expect(calls).toEqual(["order:ep", "range:0-999", "order:ep", "range:1000-1999"]);
  });

  it("is null rather than a short list when a page fails", async () => {
    const admin = {
      from: () => {
        const chain = {
          select: () => chain,
          order: () => chain,
          range: (from: number) => ({
            returns: async () =>
              from === 0
                ? { data: Array.from({ length: 1000 }, (_, i) => storyRow(i + 1)), error: null }
                : { data: null, error: { message: "timeout" } },
          }),
        };
        return chain;
      },
    } as unknown as SupabaseClient;
    expect(await loadStories(admin)).toBeNull();
  });

  it("makes the list's summaries from the same whole read", async () => {
    const summaries = await loadSummaries(cappedAdmin([storyRow(27)], []));
    expect(summaries).toEqual([
      expect.objectContaining({ ep: 27, sourceId: "AAW-27", panelCount: 1, cover: "small-27" }),
    ]);
    expect(summaries?.[0]).not.toHaveProperty("panels");
  });
});
