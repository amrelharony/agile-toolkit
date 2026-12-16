/**
 * A tool store syncs from the moment its module loads, but it reads this
 * browser's saved copy only when its tool opens (skipHydration). The owner
 * assistant loads every tool's module (register-all) before those tools are
 * opened, so a store can sync while it still holds its starting state.
 *
 * Its push and its reconcile read that starting state, not the saved copy:
 *   - a tool an owner's restore wrote here without sending (on the
 *     restored-blobs list, no row in the account) went to the account
 *     empty, and the list was cleared. Opening the tool sent the restored
 *     value only because loading counted as an edit; once loading stops
 *     counting as one, the account keeps the empty tool;
 *   - a tool edited while signed out was merged from empty with the
 *     account's row, and the result written over its saved copy.
 *
 * Now a store that hasn't read its copy yet syncs that copy. Team Mixer is
 * the tool here; the cloud is the only double.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MIXER_INITIAL, type MixerState } from "@/lib/team-mixer/state";

const KEY = "agile-toolkit:team-mixer";
const RESTORED_LIST = "agile-toolkit:sync:restored-blobs";
const UNSYNCED_LIST = "agile-toolkit:sync:unsynced-blobs";

type Row = { payload: unknown; updated_at: string; client_id: string };

function fakeCloud(rows: Map<string, Row>) {
  const upserts: Array<{ store_key: string; payload: unknown }> = [];
  let clock = 0;
  const client = {
    from: () => {
      const filters: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return query;
        },
        maybeSingle: async () => ({ data: rows.get(filters.store_key) ?? null, error: null }),
        upsert: (row: { store_key: string; payload: unknown; client_id: string }) => {
          clock += 1;
          const updated_at = new Date(Date.UTC(2026, 11, 16, 12) + clock * 1000).toISOString();
          upserts.push({ store_key: row.store_key, payload: row.payload });
          rows.set(row.store_key, { payload: row.payload, updated_at, client_id: row.client_id });
          return {
            select: () => ({ single: async () => ({ data: { updated_at }, error: null }) }),
          };
        },
      };
      return query;
    },
    getChannels: () => [],
    removeChannel: async () => "ok",
    channel: () => {
      const ch = { topic: "realtime:user-sync:owner-1", on: () => ch, subscribe: () => ch };
      return ch;
    },
  } as unknown as SupabaseClient;
  return { client, upserts };
}

const saved = (state: MixerState) => JSON.stringify({ state, version: 0 });
const stored = () =>
  (JSON.parse(localStorage.getItem(KEY) ?? "null") as { state: MixerState } | null)?.state;
const settle = () => new Promise((r) => setTimeout(r, 20));

let stop: (() => void) | null = null;

/**
 * A page load with sync running and Team Mixer's store loaded by another
 * module (register-all), not by its tool: it registers and pulls, and its
 * saved copy is still unread.
 */
async function pageWithToolNotOpened(rows: Map<string, Row>) {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const cloud = fakeCloud(rows);
  await syncEngine.start(cloud.client, "owner-1");
  stop = () => syncEngine.stop();
  const mixer = await import("@/lib/team-mixer/store");
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  await settle();
  expect(mixer.useTeamMixerStore.persist.hasHydrated()).toBe(false);
  return { syncEngine, mixer, cloud };
}

describe("a tool store syncing before its tool opens", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    stop?.();
    stop = null;
  });

  it("sends the saved copy a restore wrote here, and nothing more once the tool opens", async () => {
    const restored: MixerState = { ...MIXER_INITIAL, title: "Restored mix", hosts: ["Ana"] };
    localStorage.setItem(KEY, saved(restored));
    localStorage.setItem(RESTORED_LIST, JSON.stringify([KEY]));
    const rows = new Map<string, Row>();
    const { syncEngine, mixer, cloud } = await pageWithToolNotOpened(rows);

    await syncEngine.flushAllNow();
    expect(cloud.upserts).toEqual([{ store_key: KEY, payload: restored }]);
    expect(localStorage.getItem(RESTORED_LIST)).toBeNull();
    expect(stored()).toEqual(restored);

    // The owner opens the tool: it shows the restored copy, which the
    // account already has.
    await mixer.loadMixer();
    expect(mixer.readMixer().title).toBe("Restored mix");
    await settle();
    await syncEngine.flushAllNow();
    expect(cloud.upserts).toHaveLength(1);
    expect(rows.get(KEY)?.payload).toEqual(restored);
  });

  it("merges a tool edited while signed out from its saved copy, not its starting state", async () => {
    localStorage.setItem(KEY, saved({ ...MIXER_INITIAL, title: "Offline title", hosts: ["Ana"] }));
    localStorage.setItem(UNSYNCED_LIST, JSON.stringify([KEY]));
    const rows = new Map<string, Row>([
      [
        KEY,
        {
          payload: { ...MIXER_INITIAL, title: "Cloud title", hosts: ["Bo"] },
          updated_at: "2026-12-16T11:00:00.000Z",
          client_id: "peer",
        },
      ],
    ]);
    const { syncEngine, mixer, cloud } = await pageWithToolNotOpened(rows);

    await syncEngine.flushAllNow();
    const merged = { ...MIXER_INITIAL, title: "Offline title", hosts: ["Ana", "Bo"] };
    expect(cloud.upserts).toEqual([{ store_key: KEY, payload: merged }]);
    // The saved copy holds the merge, not the starting state's.
    expect(stored()).toEqual(merged);

    await mixer.loadMixer();
    expect(mixer.readMixer().title).toBe("Offline title");
    expect(mixer.readMixer().hosts).toEqual(["Ana", "Bo"]);
    await settle();
    await syncEngine.flushAllNow();
    expect(cloud.upserts).toHaveLength(1);
  });

  it("still takes the account's row into a store that hasn't read its copy (control)", async () => {
    localStorage.setItem(KEY, saved({ ...MIXER_INITIAL, title: "Old here" }));
    const rows = new Map<string, Row>([
      [
        KEY,
        {
          payload: { ...MIXER_INITIAL, title: "Newer in the account" },
          updated_at: "2026-12-16T11:00:00.000Z",
          client_id: "peer",
        },
      ],
    ]);
    const { syncEngine, mixer, cloud } = await pageWithToolNotOpened(rows);

    await syncEngine.flushAllNow();
    expect(cloud.upserts).toEqual([]);
    await mixer.loadMixer();
    expect(mixer.readMixer().title).toBe("Newer in the account");
  });
});
