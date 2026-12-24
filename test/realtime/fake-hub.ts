import { vi } from "vitest";

/**
 * An in-memory Supabase Realtime for tests with several people in one room:
 * every `channel()` call is one person's connection, and connections with the
 * same channel name share presence and hear each other's broadcasts, a moment
 * later (`LATENCY_MS`, on the test's fake timers), never their own.
 *
 * Mock `@/lib/realtime/supabase-client` with a factory that imports this
 * module and returns `fakeHub.client`. A test takes someone's connection down
 * with `drop()` and brings it back with `comeBack()`; the hooks under test do
 * the rest, as they would after a phone's screen locked.
 */

export const LATENCY_MS = 20;

type Listener = { type: string; event: string; cb: (payload?: unknown) => void };

export interface HubMessage {
  event: string;
  payload: unknown;
}

export class HubPeer {
  readonly sent: HubMessage[] = [];
  /** Broadcasts this connection doesn't get (a lost message), while true for them. */
  deaf: ((m: HubMessage) => boolean) | null = null;
  up = false;
  private listeners: Listener[] = [];
  private status: ((s: string) => void) | null = null;

  constructor(
    readonly name: string,
    readonly key: string
  ) {}

  on = (type: string, filter: { event: string }, cb: (payload?: unknown) => void) => {
    this.listeners.push({ type, event: filter.event, cb });
    return this;
  };

  subscribe = (cb: (s: string) => void) => {
    this.status = cb;
    this.comeBack();
    return this;
  };

  track = async (meta: { id: string }) => {
    if (!this.up) return "error";
    presenceOf(this.name)[this.key] = [meta];
    syncPresence(this.name);
    return "ok";
  };

  untrack = async () => {
    this.leavePresence();
    return "ok";
  };

  unsubscribe = async () => "ok";

  presenceState = () => ({ ...presenceOf(this.name) });

  send = async (msg: { event: string; payload: unknown }) => {
    if (!this.up) return "error";
    const m: HubMessage = JSON.parse(JSON.stringify({ event: msg.event, payload: msg.payload }));
    this.sent.push(m);
    setTimeout(() => {
      for (const peer of fakeHub.peers) {
        if (peer === this || !peer.up || peer.name !== this.name || peer.deaf?.(m)) continue;
        peer.emit("broadcast", m.event, { payload: m.payload });
      }
    }, LATENCY_MS);
    return "ok";
  };

  /** The connection goes: the server lists this person no more, and nothing gets in or out. */
  drop() {
    this.up = false;
    this.leavePresence();
    this.status?.("CHANNEL_ERROR");
  }

  /** The connection is back: the client subscribes again, and tracks its presence anew. */
  comeBack() {
    this.up = true;
    this.status?.("SUBSCRIBED");
  }

  emit(type: string, event: string, payload?: unknown) {
    for (const l of [...this.listeners]) if (l.type === type && l.event === event) l.cb(payload);
  }

  private leavePresence() {
    const present = presenceOf(this.name);
    if (!(this.key in present)) return;
    delete present[this.key];
    syncPresence(this.name);
  }
}

const presence = new Map<string, Record<string, unknown[]>>();

function presenceOf(name: string): Record<string, unknown[]> {
  const state = presence.get(name) ?? {};
  presence.set(name, state);
  return state;
}

function syncPresence(name: string) {
  setTimeout(() => {
    for (const p of fakeHub.peers) if (p.up && p.name === name) p.emit("presence", "sync");
  }, LATENCY_MS);
}

export const fakeHub = {
  peers: [] as HubPeer[],
  client: {
    channel: vi.fn((name: string, opts?: { config?: { presence?: { key?: string } } }) => {
      const peer = new HubPeer(name, opts?.config?.presence?.key ?? "nobody");
      fakeHub.peers.push(peer);
      return peer;
    }),
    removeChannel: vi.fn(async (peer: HubPeer) => {
      peer.up = false;
      return "ok";
    }),
  },
  reset() {
    fakeHub.peers.length = 0;
    presence.clear();
    fakeHub.client.channel.mockClear();
    fakeHub.client.removeChannel.mockClear();
  },
  /** The connection of the person with this id (the latest one, after a new join). */
  of(id: string): HubPeer {
    const peer = [...fakeHub.peers].reverse().find((p) => p.key === id);
    if (!peer) throw new Error(`no connection for ${id}`);
    return peer;
  },
};
