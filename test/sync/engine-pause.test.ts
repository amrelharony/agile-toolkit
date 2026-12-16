/**
 * `syncEngine.pause()` / `resume()`: a restore that replaces the owner's
 * account holds all sync from before its writes until the page reloads, so
 * no pull, push or realtime row lands on the restored data in between.
 *
 * Once the account took the backup (`holdUntilReload()`), nothing lifts the
 * pause in that page: not resume(), not a stop and start. Its copy is older
 * than the account's, and synced again it went back over the restore.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncEngine, type SyncAdapter } from "@/lib/sync/engine";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

type Handler = (payload: {
  eventType?: string;
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}) => void;

/** Enough of a Supabase client for start(); keeps the realtime handlers. */
function fakeSupabase() {
  const handlers: Record<string, Handler> = {};
  const channel = {
    topic: "realtime:user-sync:u1",
    on(_type: string, filter: { table: string }, handler: Handler) {
      handlers[filter.table] = handler;
      return channel;
    },
    subscribe() {
      return channel;
    },
  };
  const client = {
    getChannels: () => [],
    channel: () => channel,
    removeChannel: async () => "ok",
  } as unknown as SupabaseClient;
  return { client, handlers };
}

function adapter(id: string, engine: Pick<typeof syncEngine, "scheduleFlush"> = syncEngine) {
  const calls = { pulls: 0, pushes: 0, remote: 0, resets: 0 };
  let pending = false;
  let nextPull: Promise<void> | null = null;
  const a: SyncAdapter = {
    id,
    realtimeTable: "user_state",
    pull: async () => {
      calls.pulls++;
      if (nextPull) await nextPull;
    },
    push: async () => {
      calls.pushes++;
      pending = false;
    },
    onRemote: () => {
      calls.remote++;
    },
    hasPendingWrites: () => pending,
    resetSyncState: () => {
      calls.resets++;
    },
  };
  return {
    a,
    calls,
    edit: () => {
      pending = true;
      engine.scheduleFlush(id);
    },
    holdNextPull: (p: Promise<void>) => {
      nextPull = p;
    },
  };
}

async function settled(p: Promise<unknown>): Promise<boolean> {
  let done = false;
  void p.then(() => {
    done = true;
  });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return done;
}

const flushMicrotasks = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const registered: string[] = [];
function register(a: SyncAdapter) {
  registered.push(a.id);
  syncEngine.register(a);
}

afterEach(() => {
  syncEngine.resume();
  syncEngine.stop();
  registered.splice(0).forEach((id) => syncEngine.unregister(id));
});

describe("syncEngine.pause", () => {
  it("waits for a pull already on the wire before it resolves", async () => {
    const t = adapter("blob:a");
    register(t.a);
    const { client } = fakeSupabase();
    await syncEngine.start(client, "u1");

    const pull = deferred();
    t.holdNextPull(pull.promise);
    window.dispatchEvent(new Event("focus"));
    await flushMicrotasks();
    expect(t.calls.pulls).toBe(2);

    const paused = syncEngine.pause();
    expect(await settled(paused)).toBe(false);
    pull.resolve();
    expect(await settled(paused)).toBe(true);
  });

  it("then pulls nothing, pushes nothing and drops realtime rows", async () => {
    const t = adapter("blob:a");
    register(t.a);
    const { client, handlers } = fakeSupabase();
    await syncEngine.start(client, "u1");
    await flushMicrotasks();
    const before = { ...t.calls };

    await syncEngine.pause();
    t.edit();
    await syncEngine.flushAllNow();
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("beforeunload"));
    handlers.user_state?.({ eventType: "UPDATE", new: { store_key: "a" }, old: null });
    await flushMicrotasks();

    expect(t.calls).toEqual(before);
  });

  it("resume pulls everything again, then pushes what waited", async () => {
    const t = adapter("blob:a");
    register(t.a);
    const { client } = fakeSupabase();
    await syncEngine.start(client, "u1");
    await syncEngine.pause();
    t.edit();
    const pullsBefore = t.calls.pulls;

    syncEngine.resume();
    await flushMicrotasks();
    expect(t.calls.pulls).toBe(pullsBefore + 1);
    await syncEngine.flushAllNow();
    expect(t.calls.pushes).toBe(1);
  });

  it("holds an adapter that registers while paused until resume has pulled it", async () => {
    const { client } = fakeSupabase();
    await syncEngine.start(client, "u1");
    await syncEngine.pause();

    const late = adapter("blob:late");
    register(late.a);
    late.edit();
    await flushMicrotasks();
    expect(late.calls.pulls).toBe(0);

    syncEngine.resume();
    await flushMicrotasks();
    expect(late.calls.pulls).toBe(1);
    await syncEngine.flushAllNow();
    expect(late.calls.pushes).toBe(1);
  });
});

describe("syncEngine.holdUntilReload", () => {
  /** A page's own engine: the hold lasts as long as the module does. */
  async function freshEngine() {
    vi.resetModules();
    return (await import("@/lib/sync/engine")).syncEngine;
  }

  it("forgets what each adapter knew, and nothing lifts the pause again", async () => {
    const engine = await freshEngine();
    const t = adapter("blob:held", engine);
    engine.register(t.a);
    const { client, handlers } = fakeSupabase();
    await engine.start(client, "u1");
    await flushMicrotasks();

    await engine.pause();
    engine.holdUntilReload();
    expect(engine.isHeldUntilReload()).toBe(true);
    expect(t.calls.resets).toBe(1);
    const before = { ...t.calls };

    t.edit();
    engine.resume();
    await flushMicrotasks();
    await engine.flushAllNow();
    window.dispatchEvent(new Event("focus"));
    handlers.user_state?.({ eventType: "UPDATE", new: { store_key: "held" }, old: null });
    // A sign-out and back in (or a token refresh) doesn't lift it either.
    engine.stop();
    await engine.start(fakeSupabase().client, "u1");
    engine.resume();
    await flushMicrotasks();
    await engine.flushAllNow();

    expect(t.calls).toEqual(before);
    expect(t.a.hasPendingWrites()).toBe(true);
    engine.stop();
  });

  it("is not set by a pause alone, which resume lifts (control)", async () => {
    const engine = await freshEngine();
    const t = adapter("blob:paused", engine);
    engine.register(t.a);
    await engine.start(fakeSupabase().client, "u1");
    await engine.pause();
    t.edit();
    expect(engine.isHeldUntilReload()).toBe(false);

    engine.resume();
    await flushMicrotasks();
    await engine.flushAllNow();
    expect(t.calls.pushes).toBe(1);
    expect(t.calls.resets).toBe(0);
    engine.stop();
  });
});
