import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { makeBlobAdapter } from "@/lib/sync/blob-adapter";
import {
  RESTORED_BLOBS_KEY,
  isRestoredBlob,
  rememberRestoredBlobs,
} from "@/lib/sync/restored-blobs";

/**
 * A blob an owner's restore wrote into this browser without sending (no tool
 * had registered it, and the account had no row): its first pull after the
 * reload sends it when the account still has nothing for the key, and
 * leaves it be when the account has a row of its own by then. The whole
 * restore is replayed in owner-restore.test.ts.
 */

const KEY = "agile-toolkit:restored-test";

type Row = { payload: unknown; updated_at: string; client_id: string };

function fakeSupabase(rows: Record<string, Row>) {
  const upserts: Array<{ store_key: string; payload: unknown }> = [];
  const client = {
    from: () => {
      const filters: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return query;
        },
        maybeSingle: async () => ({ data: rows[filters.store_key] ?? null, error: null }),
        upsert: (row: { store_key: string; payload: unknown }) => {
          upserts.push({ store_key: row.store_key, payload: row.payload });
          rows[row.store_key] = {
            payload: row.payload,
            updated_at: "2026-12-16T12:00:00.000Z",
            client_id: "me",
          };
          return {
            select: () => ({
              single: async () => ({
                data: { updated_at: "2026-12-16T12:00:00.000Z" },
                error: null,
              }),
            }),
          };
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
  return { client, upserts };
}

function adapter(initial: unknown) {
  let value = initial;
  const a = makeBlobAdapter({
    storeKey: KEY,
    getSnapshot: () => value,
    setSnapshot: (next) => {
      value = next;
    },
  });
  return { a, value: () => value };
}

describe("a blob a restore wrote here without sending", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("goes to the account on its first pull when the account has no row, then leaves the list", async () => {
    rememberRestoredBlobs([KEY]);
    const { client, upserts } = fakeSupabase({});
    const { a } = adapter(["restored"]);
    await a.pull(client, "owner-1");
    expect(a.hasPendingWrites()).toBe(true);
    await a.push(client, "owner-1");
    expect(upserts).toEqual([{ store_key: KEY, payload: ["restored"] }]);
    expect(isRestoredBlob(KEY)).toBe(false);
    expect(localStorage.getItem(RESTORED_BLOBS_KEY)).toBeNull();
  });

  it("takes the account's row when one has appeared since, and leaves the list", async () => {
    rememberRestoredBlobs([KEY, "agile-toolkit:other"]);
    const { client, upserts } = fakeSupabase({
      [KEY]: { payload: ["newer"], updated_at: "2026-12-16T11:00:00.000Z", client_id: "peer" },
    });
    const { a, value } = adapter(["restored"]);
    await a.pull(client, "owner-1");
    expect(value()).toEqual(["newer"]);
    expect(a.hasPendingWrites()).toBe(false);
    expect(upserts).toEqual([]);
    expect(isRestoredBlob(KEY)).toBe(false);
    expect(isRestoredBlob("agile-toolkit:other")).toBe(true);
  });

  it("keeps an unlisted key with no row local and sends nothing (control)", async () => {
    const { client, upserts } = fakeSupabase({});
    const { a } = adapter(["local default"]);
    await a.pull(client, "owner-1");
    expect(a.hasPendingWrites()).toBe(false);
    await a.push(client, "owner-1");
    expect(upserts).toEqual([]);
  });

  it("replaces the list for a whole backup and adds to it for a partial one", () => {
    rememberRestoredBlobs(["a", "b"]);
    rememberRestoredBlobs(["c"], { add: true });
    expect(JSON.parse(localStorage.getItem(RESTORED_BLOBS_KEY) ?? "[]")).toEqual(["a", "b", "c"]);
    rememberRestoredBlobs(["d"]);
    expect(JSON.parse(localStorage.getItem(RESTORED_BLOBS_KEY) ?? "[]")).toEqual(["d"]);
    rememberRestoredBlobs([]);
    expect(localStorage.getItem(RESTORED_BLOBS_KEY)).toBeNull();
  });
});
