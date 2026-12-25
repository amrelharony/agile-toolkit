/**
 * The owner's tool data syncs from every page, whether or not the tool has
 * been opened: once sync runs, the provider loads the tool stores
 * (sync/tool-stores.ts) and each registers itself.
 *
 * They used to come with the owner's AI chat, which loaded every action file
 * on every page. When the chat went, a tool edited while signed out was sent
 * only if its page was opened again, and signing out before that cleared the
 * only copy while saying the work was saved in the account.
 *
 * The cloud is the only double.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SERVER_WRITABLE_BLOB_KEYS } from "@/lib/actions/server-store";
import { MIXER_INITIAL, type MixerState } from "@/lib/team-mixer/state";

const KEYS = [
  "audience-wall",
  "card-decks",
  "estimation-guide",
  "feedback-studio",
  "flow-games",
  "icebreaker",
  "icebreaker-games",
  "know-each-other",
  "picker",
  "quick-vote",
  "relative-sizing",
  "team-mixer",
].map((name) => `agile-toolkit:${name}`);

const MIXER = "agile-toolkit:team-mixer";
const UNSYNCED_LIST = "agile-toolkit:sync:unsynced-blobs";

type Row = { payload: unknown; updated_at: string; client_id: string };

/** `user_state` in memory. `pullsWait` holds every read until it resolves. */
function fakeCloud(rows: Map<string, Row>, pullsWait: Promise<void> = Promise.resolve()) {
  const upserts: string[] = [];
  const client = {
    from: () => {
      const filters: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return query;
        },
        maybeSingle: async () => {
          await pullsWait;
          return { data: rows.get(filters.store_key) ?? null, error: null };
        },
        upsert: (row: { store_key: string; payload: unknown; client_id: string }) => {
          const updated_at = new Date(Date.UTC(2026, 11, 16, 12, 0, upserts.length)).toISOString();
          upserts.push(row.store_key);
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

let stop: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  stop?.();
  stop = null;
});

describe("the tool stores that sync without their tools open", () => {
  it("has all twelve registered by the time the load resolves", async () => {
    const { loadToolStores } = await import("@/lib/sync/load-tool-stores");
    const { _debugListAdapters } = await import("@/lib/sync/register");
    expect(_debugListAdapters().blobs).toEqual([]);
    await loadToolStores();
    expect(_debugListAdapters().blobs.sort()).toEqual(KEYS);
  });

  it("covers every tool store a connected AI agent may write", () => {
    expect(SERVER_WRITABLE_BLOB_KEYS.filter((key) => !KEYS.includes(key))).toEqual([]);
  });

  // Facilitator Timers' settings are left out: its action file imports the
  // store only when a verb asks for it.
  it("covers every tool store an action file imports", () => {
    const listed = readFileSync(path.join(process.cwd(), "src/lib/sync/tool-stores.ts"), "utf8");
    const dir = path.join(process.cwd(), "src/lib/actions/tools");
    const missing = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      const source = readFileSync(path.join(dir, file), "utf8");
      const imports = source.matchAll(
        /^(?!import type).*\bfrom "(@\/(?:lib|app)\/[^"]*\/(?:[a-z]+-)?store)"/gm
      );
      for (const [, spec] of Array.from(imports)) {
        const store = readFileSync(path.join(process.cwd(), "src", `${spec.slice(2)}.ts`), "utf8");
        if (/createPersistedStore\s*</.test(store) && !listed.includes(`"${spec}"`)) {
          missing.add(`${file}: ${spec}`);
        }
      }
    }
    expect(Array.from(missing)).toEqual([]);
  });

  it("sends a tool edited while signed out before a sign-out, though its page was never opened", async () => {
    const offline: MixerState = { ...MIXER_INITIAL, title: "Offline title", hosts: ["Ana"] };
    localStorage.setItem(MIXER, JSON.stringify({ state: offline, version: 0 }));
    localStorage.setItem(UNSYNCED_LIST, JSON.stringify([MIXER]));
    const { syncEngine } = await import("@/lib/sync/engine");
    const { loadToolStores } = await import("@/lib/sync/load-tool-stores");
    const rows = new Map<string, Row>();
    const cloud = fakeCloud(rows);
    await syncEngine.start(cloud.client, "owner-1");
    stop = () => syncEngine.stop();

    // What the Sign out dialog does before it clears this browser.
    await loadToolStores();
    await syncEngine.firstPullsDone();
    await syncEngine.flushAllNow();

    expect(cloud.upserts).toEqual([MIXER]);
    expect(rows.get(MIXER)?.payload).toEqual(offline);
    expect(localStorage.getItem(UNSYNCED_LIST)).toBeNull();
  });

  it("sends nothing for tools nobody touched", async () => {
    const { syncEngine } = await import("@/lib/sync/engine");
    const { loadToolStores } = await import("@/lib/sync/load-tool-stores");
    const cloud = fakeCloud(new Map());
    await syncEngine.start(cloud.client, "owner-1");
    stop = () => syncEngine.stop();
    await loadToolStores();
    await syncEngine.firstPullsDone();
    await syncEngine.flushAllNow();
    expect(cloud.upserts).toEqual([]);
  });
});

describe("syncEngine.firstPullsDone", () => {
  it("waits for the first pull of a store that registered after sync started", async () => {
    const { syncEngine } = await import("@/lib/sync/engine");
    const { loadToolStores } = await import("@/lib/sync/load-tool-stores");
    let answer = () => {};
    const cloud = fakeCloud(new Map(), new Promise<void>((resolve) => (answer = resolve)));
    await syncEngine.start(cloud.client, "owner-1");
    stop = () => syncEngine.stop();
    await loadToolStores();

    let done = false;
    const waiting = syncEngine.firstPullsDone().then(() => (done = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(done).toBe(false);
    answer();
    await waiting;
    expect(done).toBe(true);
  });

  it("resolves at once when sync isn't running", async () => {
    const { syncEngine } = await import("@/lib/sync/engine");
    await expect(syncEngine.firstPullsDone()).resolves.toBeUndefined();
  });
});
