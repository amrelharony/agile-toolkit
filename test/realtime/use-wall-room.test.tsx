import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { HostKeyPair } from "@/lib/realtime/vote-room/crypto";
import {
  WALL_LIMITS,
  WALL_ROOM_EVENTS,
  intentAad,
  intentCiphertextChars,
  lockOf,
  padIntent,
  readIntent,
  wallStateInput,
  type IntentEnvelope,
  type WallIntent,
  type WallStateBody,
} from "@/lib/realtime/wall-room/protocol";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { fakeRealtime, type FakeChannel, type FakeMember } from "./fake-realtime";
import { CODE, NOW, fakeVoteCrypto, type FakeVoteCrypto } from "./vote-room-fixtures";

/**
 * The wall-room hook (and the host's panel) on a fake Realtime channel and
 * a fake VoteCrypto: requests are sealed to the host at one size and
 * answered by id; a hidden round shares no post text, on the wire or in
 * the host's page, until Reveal; the saved result has no ids; a
 * participant marks its own posts and votes from memory only.
 */

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() })
);
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("./fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import { emptyMemo, readScoreMemo, writeScoreMemo } from "@/lib/realtime/wall-room/memo";
import { useWallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import { WallRoomHost } from "@/components/collab/wall-room/wall-room-host";

const HOST: FakeMember = {
  id: "host_00000000000",
  name: "Hana Ito",
  joinedAt: "2026-10-26T09:00:00Z",
};
const A: FakeMember = { id: "alice_0000000000", name: "Alex Ng", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bo Li", joinedAt: "2026-10-26T09:02:00Z" };
const ident = (m: FakeMember) => ({ id: m.id, name: m.name });

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
}

async function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
  await flush();
}

/**
 * A host's open room loads only once the room opens (next/dynamic): wait in
 * real time for the import (`vi.waitFor` keeps the real timers), moving the
 * faked clock a little each turn so React swaps the placeholder out.
 */
async function settle(done: () => boolean) {
  await vi.waitFor(
    async () => {
      await act(async () => {
        vi.advanceTimersByTime(20);
      });
      expect(done()).toBe(true);
    },
    { timeout: 10_000, interval: 20 }
  );
}

// The open room's module, warmed so the wait for it is short.
beforeAll(() => import("@/components/collab/wall-room/host-wall-room"));

type State = WallStateBody & { sig: string };
const states = (ch: FakeChannel) => ch.sent(WALL_ROOM_EVENTS.state) as State[];

async function deliver(ch: FakeChannel, event: string, payload: unknown) {
  act(() => ch.deliver(event, payload));
  await flush();
}

let iidN = 0;
async function request(crypto: FakeVoteCrypto, s: State, by: string, intent: WallIntent) {
  const iid = `iid_${String(++iidN).padStart(8, "0")}`;
  const sealed = await crypto.seal(s.keys.ecdh, intentAad(by, iid), padIntent(intent)!);
  return { v: 1, by, iid, ...sealed };
}

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  fakeRealtime.reset();
  toastMock.error.mockClear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function startHost() {
  const crypto = fakeVoteCrypto();
  const view = renderHook(() =>
    useWallRoom({
      role: "host",
      tool: "audience-wall",
      code: CODE,
      identity: ident(HOST),
      startedAt: NOW,
      crypto,
    })
  );
  await flush();
  const ch = fakeRealtime.last();
  act(() => {
    ch.connect();
    ch.setPresence([HOST, A, B]);
  });
  await flush();
  await tick(600);
  return { ...view, ch, crypto };
}

describe("useWallRoom: host", () => {
  it("opens a hidden round, takes sealed posts, and shares only the count until Reveal", async () => {
    const { ch, crypto, result } = await startHost();
    expect(ch.name).toBe(`visitor:audience-wall:${CODE}`);
    let opened = false;
    act(() => {
      opened = result.current.openRound("What should we stop doing?", "hidden");
    });
    expect(opened).toBe(true);
    await tick(600);
    const s = states(ch).at(-1)!;
    expect(s.round).toMatchObject({
      prompt: "What should we stop doing?",
      mode: "hidden",
      posts: null,
    });
    const { sig, ...unsigned } = s;
    expect(await crypto.verify(s.keys.sig, wallStateInput(unsigned as WallStateBody), sig)).toBe(
      true
    );

    const env = await request(crypto, s, A.id, {
      t: "post",
      r: s.round!.id,
      pid: "pid_00000001",
      text: "Status meetings",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    expect(env.ct).toHaveLength(intentCiphertextChars());
    // A request of another size never reaches decryption.
    const opens = crypto.calls.open;
    await deliver(ch, WALL_ROOM_EVENTS.intent, { ...env, ct: `${env.ct}AAAA` });
    expect(crypto.calls.open).toBe(opens);
    await deliver(ch, WALL_ROOM_EVENTS.intent, env);
    await tick(600);
    const after = states(ch).at(-1)!;
    expect(after.acks).toContain(env.iid);
    expect(after.round).toMatchObject({ count: 1, posts: null });
    expect(JSON.stringify(after)).not.toContain("Status meetings");
    expect(result.current.round).toMatchObject({ count: 1, posts: null });
    expect(result.current.result()).toBeNull();

    act(() => result.current.reveal());
    await tick(600);
    const revealed = states(ch).at(-1)!;
    expect(revealed.round!.posts).toEqual([
      { id: "pid_00000001", text: "Status meetings", votes: 0, merged: [] },
    ]);
    const saved = result.current.result()!;
    expect(saved.posts).toEqual([{ text: "Status meetings", votes: 0, merged: [] }]);
    expect(JSON.stringify(saved)).not.toContain(A.id);
    expect(JSON.stringify(saved)).not.toContain("pid_00000001");
  });

  it("refuses a request under a member's id from a tab that isn't theirs, saying nothing of posts", async () => {
    const { ch, crypto, result } = await startHost();
    act(() => {
      result.current.openRound("Questions?", "live");
    });
    await tick(600);
    const s = states(ch).at(-1)!;
    const sealed = async (by: string, intent: WallIntent, secret?: string) => {
      const iid = `iid_${String(++iidN).padStart(8, "0")}`;
      const box = await crypto.seal(s.keys.ecdh, intentAad(by, iid), padIntent(intent, secret)!);
      return { v: 1, by, iid, ...box };
    };
    // A's tab posts: A's id is tied to A's tab secret from now on.
    const post = await sealed(
      A.id,
      {
        t: "post",
        r: s.round!.id,
        pid: "pid_00000001",
        text: "Why so many meetings?",
        lock: lockOf("keyA_0123456789abcdef"),
      },
      "secretA_0123456789abc"
    );
    await deliver(ch, WALL_ROOM_EVENTS.intent, post);
    // Someone else claims A's id to upvote A's post: refused as not A, never "own-post".
    const spoof = await sealed(
      A.id,
      { t: "vote", r: s.round!.id, pid: "pid_00000001", lock: lockOf("keyX_0123456789abcdef") },
      "secretX_0123456789abc"
    );
    await deliver(ch, WALL_ROOM_EVENTS.intent, spoof);
    await tick(600);
    const after = states(ch).at(-1)!;
    expect(after.acks).toContain(post.iid);
    expect(after.nacks).toEqual([{ iid: spoof.iid, why: "not-admitted" }]);
    expect(after.round!.posts![0].votes).toBe(0);
  });

  it("answers a refused request by id, and applies a resend once", async () => {
    const { ch, crypto, result } = await startHost();
    act(() => {
      result.current.openRound("Questions?", "live");
    });
    await tick(600);
    const s = states(ch).at(-1)!;
    const first = await request(crypto, s, A.id, {
      t: "post",
      r: s.round!.id,
      pid: "pid_00000001",
      text: "One",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await deliver(ch, WALL_ROOM_EVENTS.intent, first);
    await deliver(ch, WALL_ROOM_EVENTS.intent, first);
    const tooSoon = await request(crypto, s, A.id, {
      t: "post",
      r: s.round!.id,
      pid: "pid_00000002",
      text: "Two",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await deliver(ch, WALL_ROOM_EVENTS.intent, tooSoon);
    await tick(600);
    const after = states(ch).at(-1)!;
    expect(after.round!.count).toBe(1);
    expect(after.acks).toEqual([first.iid]);
    expect(after.nacks).toEqual([{ iid: tooSoon.iid, why: "rate" }]);
    await tick(WALL_LIMITS.postIntervalMs);
  });

  it("names raised hands in the queue, and ignores a removed member", async () => {
    const { ch, crypto, result } = await startHost();
    await tick(600);
    const s = states(ch).at(-1)!;
    await deliver(
      ch,
      WALL_ROOM_EVENTS.intent,
      await request(crypto, s, B.id, { t: "hand", up: true })
    );
    expect(result.current.hands).toEqual([{ id: B.id, name: "Bo Li" }]);
    act(() => result.current.kick(A.id));
    await flush();
    await deliver(
      ch,
      WALL_ROOM_EVENTS.intent,
      await request(crypto, s, A.id, { t: "hand", up: true })
    );
    expect(result.current.hands.map((h) => h.id)).toEqual([B.id]);
    act(() => result.current.lowerHand(B.id));
    expect(result.current.hands).toEqual([]);
  });
});

describe("useWallRoom: participant", () => {
  let crypto: FakeVoteCrypto;
  let keys: HostKeyPair;
  let seq = 0;

  beforeEach(async () => {
    crypto = fakeVoteCrypto();
    keys = await crypto.createHostKeys();
    seq = 0;
  });

  async function hostState(over: Partial<WallStateBody> = {}) {
    const body: WallStateBody = {
      v: 1,
      by: HOST.id,
      seq: ++seq,
      tool: "audience-wall",
      endsAt: Date.now() + 3 * 3_600_000,
      keys: keys.publicKeys,
      round: {
        id: "round_000001",
        prompt: "Questions?",
        open: true,
        mode: "live",
        revealed: false,
        count: 0,
        posts: [],
      },
      hands: [],
      acks: [],
      nacks: [],
      ...over,
    };
    const sig = await crypto.sign(keys, wallStateInput(body));
    return JSON.parse(JSON.stringify({ ...body, sig }));
  }

  it("seals each request to the host's key at one size, and marks its own post from memory", async () => {
    const { result } = renderHook(() =>
      useWallRoom({
        role: "participant",
        tool: "audience-wall",
        code: CODE,
        identity: ident(A),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    await deliver(ch, WALL_ROOM_EVENTS.state, await hostState());
    expect(result.current.status).toBe("live");
    let res = "";
    await act(async () => {
      res = await result.current.post("x".repeat(WALL_LIMITS.maxPostChars + 1));
    });
    expect(res).toBe("too-long");
    await act(async () => {
      res = await result.current.post("  Why so many meetings?  ");
    });
    expect(res).toBe("sent");
    const [env] = ch.sent(WALL_ROOM_EVENTS.intent) as { ct: string; iid: string; by: string }[];
    expect(env.ct).toHaveLength(intentCiphertextChars());
    expect(JSON.stringify(env)).not.toContain("meetings");
    expect(result.current.mine).toEqual([
      expect.objectContaining({ text: "Why so many meetings?", status: "sending" }),
    ]);
    // A second post within 5 seconds is held back here already.
    await act(async () => {
      res = await result.current.post("Another");
    });
    expect(res).toBe("too-soon");
    // The host's acknowledgement settles it.
    const mineId = result.current.mine[0].id;
    await deliver(
      ch,
      WALL_ROOM_EVENTS.state,
      await hostState({
        round: {
          id: "round_000001",
          prompt: "Questions?",
          open: true,
          mode: "live",
          revealed: false,
          count: 1,
          posts: [{ id: mineId, text: "Why so many meetings?", votes: 0, merged: [] }],
        },
        acks: [env.iid],
      })
    );
    expect(result.current.mine[0].status).toBe("posted");
    // Its own post can't be upvoted, someone else's can, once.
    await act(async () => {
      res = await result.current.vote(mineId);
    });
    expect(res).toBe("not-yours");
  });

  it("posts pasted Arabic without the direction mark nobody can see", async () => {
    const { result } = renderHook(() =>
      useWallRoom({
        role: "participant",
        tool: "audience-wall",
        code: CODE,
        identity: ident(A),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    await deliver(ch, WALL_ROOM_EVENTS.state, await hostState());
    let res = "";
    // Nothing but marks is still nothing.
    await act(async () => {
      res = await result.current.post(" \u200F ");
    });
    expect(res).toBe("empty");
    // The marks don't count toward the 280 either.
    const text = "م".repeat(WALL_LIMITS.maxPostChars);
    await act(async () => {
      res = await result.current.post(`${text}م\u200F`);
    });
    expect(res).toBe("too-long");
    await act(async () => {
      res = await result.current.post(`${text}\u200F`);
    });
    expect(res).toBe("sent");
    expect(result.current.mine.map((p) => p.text)).toEqual([text]);
  });

  it("gives up after three resends and says the post wasn't confirmed", async () => {
    const { result } = renderHook(() =>
      useWallRoom({
        role: "participant",
        tool: "audience-wall",
        code: CODE,
        identity: ident(A),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    await deliver(ch, WALL_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.post("Hello");
    });
    await tick(2_000);
    await tick(4_000);
    await tick(8_000);
    const sent = ch.sent(WALL_ROOM_EVENTS.intent) as { iid: string; ct: string }[];
    expect(sent.length).toBe(3);
    expect(new Set(sent.map((e) => e.iid)).size).toBe(1);
    expect(new Set(sent.map((e) => e.ct)).size).toBe(1);
    expect(result.current.mine[0].status).toBe("unconfirmed");
  });

  // ── After a refresh, and when a take-back is refused ───────────────

  const OPEN_WALL = {
    id: "round_000001",
    prompt: "Questions?",
    open: true,
    mode: "live" as const,
    revealed: false,
  };
  const theirs = (votes: number) => ({
    id: "pid_00000001",
    text: "Fewer meetings?",
    votes,
    merged: [],
  });

  /** A's tab in the room: a second call is the same tab after a refresh. */
  async function openTab(posts: { id: string; text: string; votes: number; merged: string[] }[]) {
    const view = renderHook(() =>
      useWallRoom({
        role: "participant",
        tool: "audience-wall",
        code: CODE,
        identity: ident(A),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    const round = (list: typeof posts) => ({ ...OPEN_WALL, count: list.length, posts: list });
    /** The host's next state: the posts it has, and its answers. */
    const answer = async (list: typeof posts, over: Partial<WallStateBody> = {}) =>
      deliver(ch, WALL_ROOM_EVENTS.state, await hostState({ round: round(list), ...over }));
    await answer(posts);
    /** The last request sent, as the host reads it. */
    const last = async () => {
      const env = (ch.sent(WALL_ROOM_EVENTS.intent) as IntentEnvelope[]).at(-1)!;
      const plain = await crypto.open(keys, env, intentAad(env.by, env.iid));
      return { iid: env.iid, intent: readIntent(plain!) as WallIntent };
    };
    return { ...view, ch, answer, last };
  }

  it("still shows its upvote after a refresh, and can take it back", async () => {
    const before = await openTab([theirs(0)]);
    await act(async () => {
      await before.result.current.vote("pid_00000001");
    });
    const voted = await before.last();
    await before.answer([theirs(1)], { acks: [voted.iid] });
    before.unmount();

    const after = await openTab([theirs(1)]);
    expect(Array.from(after.result.current.myVotes)).toEqual(["pid_00000001"]);
    await act(async () => {
      expect(await after.result.current.unvote("pid_00000001")).toBe("sent");
    });
    const back = await after.last();
    // The key behind the vote's lock: the host takes the vote back.
    expect(back.intent.t).toBe("unvote");
    expect(lockOf((back.intent as Extract<WallIntent, { t: "unvote" }>).key)).toBe(
      (voted.intent as Extract<WallIntent, { t: "vote" }>).lock
    );
    await after.answer([theirs(0)], { acks: [back.iid] });
    expect(after.result.current.myVotes.size).toBe(0);
    after.unmount();

    // Taken back for good: another refresh doesn't bring it back.
    const again = await openTab([theirs(0)]);
    expect(again.result.current.myVotes.size).toBe(0);
  });

  it("doesn't show an upvote as cast after a refresh when the host never confirmed it", async () => {
    const before = await openTab([theirs(0)]);
    await act(async () => {
      await before.result.current.vote("pid_00000001");
    });
    const lost = (await before.last()).intent as Extract<WallIntent, { t: "vote" }>;
    before.unmount();

    // The host doesn't count it, so the button offers the upvote again.
    const after = await openTab([theirs(0)]);
    expect(after.result.current.myVotes.size).toBe(0);
    await act(async () => {
      expect(await after.result.current.vote("pid_00000001")).toBe("sent");
    });
    // With the same key: had the first one arrived, this one could still take it back.
    const again = await after.last();
    expect((again.intent as Extract<WallIntent, { t: "vote" }>).lock).toBe(lost.lock);
    await after.answer([theirs(1)], { nacks: [{ iid: again.iid, why: "already" }] });
    expect(after.result.current.myVotes.has("pid_00000001")).toBe(true);
    after.unmount();
    const last = await openTab([theirs(1)]);
    expect(last.result.current.myVotes.has("pid_00000001")).toBe(true);
  });

  it("an upvote given again right after its take-back is a new one, with its own key", async () => {
    const { result, answer, last } = await openTab([theirs(0)]);
    const vote = async () => {
      await act(async () => {
        await result.current.vote("pid_00000001");
      });
      const sent = await last();
      return { iid: sent.iid, lock: (sent.intent as Extract<WallIntent, { t: "vote" }>).lock };
    };
    const undo = async () => {
      await act(async () => {
        await result.current.unvote("pid_00000001");
      });
      return (await last()).iid;
    };
    // Before the host has answered anything, and once it has the vote.
    const first = await vote();
    const back = await undo();
    const second = await vote();
    expect(second.lock).not.toBe(first.lock);
    await answer([theirs(1)], { acks: [first.iid, back, second.iid] });
    const backAgain = await undo();
    const third = await vote();
    expect(third.lock).not.toBe(second.lock);
    await answer([theirs(1)], { acks: [backAgain, third.iid] });
    expect(result.current.myVotes.has("pid_00000001")).toBe(true);
  });

  it("shows the upvote again when the host refuses to take it back, or never answers", async () => {
    const { result, answer, last } = await openTab([theirs(0)]);
    await act(async () => {
      await result.current.vote("pid_00000001");
    });
    await answer([theirs(1)], { acks: [(await last()).iid] });
    await act(async () => {
      await result.current.unvote("pid_00000001");
    });
    expect(result.current.myVotes.size).toBe(0);
    await answer([theirs(1)], { nacks: [{ iid: (await last()).iid, why: "not-yours" }] });
    // The host still counts it, and the button says so.
    expect(result.current.myVotes.has("pid_00000001")).toBe(true);

    await act(async () => {
      await result.current.unvote("pid_00000001");
    });
    await tick(2_000);
    await tick(4_000);
    await tick(8_000);
    expect(result.current.myVotes.has("pid_00000001")).toBe(true);

    // The post has gone: no vote is left to show.
    await act(async () => {
      await result.current.unvote("pid_00000001");
    });
    await answer([], { nacks: [{ iid: (await last()).iid, why: "gone" }] });
    expect(result.current.myVotes.size).toBe(0);
  });

  it("knows its own post on the wall after a refresh, and can take it back", async () => {
    const before = await openTab([theirs(0)]);
    await act(async () => {
      await before.result.current.post("More pairing");
    });
    const sent = await before.last();
    const posted = sent.intent as Extract<WallIntent, { t: "post" }>;
    const own = { id: posted.pid, text: "More pairing", votes: 0, merged: [] };
    await before.answer([theirs(0), own], { acks: [sent.iid] });
    before.unmount();

    const after = await openTab([theirs(0), own]);
    expect(after.result.current.mine).toEqual([
      { id: posted.pid, text: "More pairing", status: "posted" },
    ]);
    await act(async () => {
      expect(await after.result.current.withdraw(posted.pid)).toBe("sent");
    });
    const back = await after.last();
    expect(back.intent).toMatchObject({ t: "withdraw", pid: posted.pid });
    expect(lockOf((back.intent as Extract<WallIntent, { t: "withdraw" }>).key)).toBe(posted.lock);
    await after.answer([theirs(0)], { acks: [back.iid] });
    expect(after.result.current.mine).toEqual([]);
  });

  it("shows a refusal from the host once", async () => {
    const { result } = renderHook(() =>
      useWallRoom({
        role: "participant",
        tool: "audience-wall",
        code: CODE,
        identity: ident(A),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    await deliver(ch, WALL_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.raiseHand(true);
    });
    const [env] = ch.sent(WALL_ROOM_EVENTS.intent) as { iid: string }[];
    await deliver(
      ch,
      WALL_ROOM_EVENTS.state,
      await hostState({ nacks: [{ iid: env.iid, why: "closed" }] })
    );
    expect(result.current.lastRefusal).toBe("closed");
  });
});

describe("the tab's memo of a round", () => {
  it("holds an upvote on every post of a full round, and still reads a memo from before votes were kept", () => {
    const id = (i: number) => `pid_${String(i).padStart(8, "0")}`;
    const memo = emptyMemo("round_000001");
    for (let i = 0; i < WALL_LIMITS.maxPostsPerRound; i++) {
      memo.votes[id(i)] = { key: "k".repeat(21), counted: true };
    }
    for (let i = 0; i < WALL_LIMITS.maxPostsPerMember; i++) {
      memo.mine.push(id(1_000 + i));
      memo.posts[id(1_000 + i)] = { key: "p".repeat(21), together: true };
    }
    writeScoreMemo(CODE, A.id, memo);
    expect(readScoreMemo(CODE, A.id)).toEqual(memo);

    const old = { round: "round_000001", mine: [id(1)], scores: {} };
    window.sessionStorage.setItem(window.sessionStorage.key(0)!, JSON.stringify(old));
    expect(readScoreMemo(CODE, A.id)).toEqual({ ...old, votes: {}, posts: {} });
  });
});

describe("WallRoomHost: hidden until reveal", () => {
  it("keeps every post's text out of the host's page until Reveal", async () => {
    const crypto = fakeVoteCrypto();
    const onSave = vi.fn(() => undefined);
    render(
      <LiveAnnouncerProvider>
        <WallRoomHost
          tool="audience-wall"
          toolName="Audience Wall"
          onSave={onSave}
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open a live wall" }));
    });
    const dialog = screen.getByRole("dialog");
    const name = dialog.querySelector("input:not([type=checkbox])") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(name, { target: { value: "Hana Ito" } });
      fireEvent.click(dialog.querySelector("input[type=checkbox]")!);
      fireEvent.click(screen.getByRole("button", { name: "Start room" }));
    });
    await settle(() => fakeRealtime.channels.length > 0);
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
    });
    await flush();
    const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
    act(() => {
      ch.setPresence([{ ...HOST, id: hostId }, A]);
    });
    await flush();
    await tick(600);
    fireEvent.change(screen.getByLabelText(/Prompt/), { target: { value: "What worries you?" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const s = states(ch).at(-1)!;
    await deliver(
      ch,
      WALL_ROOM_EVENTS.intent,
      await request(crypto, s, A.id, {
        t: "post",
        r: s.round!.id,
        pid: "pid_00000001",
        text: "The release date",
        lock: lockOf("keyA_0123456789abcdef"),
      })
    );
    await tick(600);
    expect(screen.getByText(/1 post so far\. They stay hidden, here too/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("The release date");
    // Not in any attribute, label or option either.
    expect(document.body.innerHTML).not.toContain("The release date");
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    expect(screen.getByText("The release date")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = (onSave.mock.calls[0] as unknown as [object])[0];
    expect(saved).toMatchObject({
      prompt: "What worries you?",
      posts: [{ text: "The release date", votes: 0, merged: [] }],
    });
    expect(JSON.stringify(saved)).not.toContain(A.id);
    expect(JSON.stringify(saved)).not.toContain(hostId);
  });
});

describe("WallRoomHost: merging", () => {
  it("merges only from the Merge button, never from picking in the list, and Undo puts it back", async () => {
    const crypto = fakeVoteCrypto();
    render(
      <LiveAnnouncerProvider>
        <WallRoomHost
          tool="audience-wall"
          toolName="Audience Wall"
          onSave={() => undefined}
          defaultMode="live"
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open a live wall" }));
    });
    const dialog = screen.getByRole("dialog");
    const name = dialog.querySelector("input:not([type=checkbox])") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(name, { target: { value: "Hana Ito" } });
      fireEvent.click(dialog.querySelector("input[type=checkbox]")!);
      fireEvent.click(screen.getByRole("button", { name: "Start room" }));
    });
    await settle(() => fakeRealtime.channels.length > 0);
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
    });
    await flush();
    const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
    act(() => {
      ch.setPresence([{ ...HOST, id: hostId }, A, B]);
    });
    await flush();
    await tick(600);
    fireEvent.change(screen.getByLabelText(/Prompt/), { target: { value: "Questions?" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const s = states(ch).at(-1)!;
    for (const [m, id, text, key] of [
      [A, "pid_00000001", "When is the release?", "keyA_0123456789abcdef"],
      [B, "pid_00000002", "Release date?", "keyB_0123456789abcdef"],
    ] as const) {
      await deliver(
        ch,
        WALL_ROOM_EVENTS.intent,
        await request(crypto, s, m.id, {
          t: "post",
          r: s.round!.id,
          pid: id,
          text,
          lock: lockOf(key),
        })
      );
    }
    await tick(600);
    expect(screen.getByText("When is the release?", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Release date?", { selector: "p" })).toBeInTheDocument();

    const [firstList] = screen.getAllByLabelText("Merge into");
    const firstMerge = screen.getAllByRole("button", { name: /^Merge:/ })[0];
    expect(firstMerge).toBeDisabled();
    // Choosing in the list (as arrowing through it does) changes nothing yet.
    fireEvent.change(firstList, {
      target: { value: (firstList as HTMLSelectElement).options[1].value },
    });
    await tick(600);
    expect(screen.getAllByRole("listitem").filter((li) => li.closest("ol"))).toHaveLength(2);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(firstMerge).toBeEnabled();

    // The button merges at once, with Undo instead of a question first.
    toastMock.mockClear();
    await act(async () => {
      fireEvent.click(firstMerge);
    });
    await tick(600);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByText("Merged the post into the one you picked. Undo is there for a few seconds.")
    ).toBeInTheDocument();
    let round = states(ch).at(-1)!.round!;
    expect(round.count).toBe(1);
    expect(round.posts![0].merged).toHaveLength(1);
    // The merged post's controls went with it: focus stays on the wall.
    expect(document.activeElement).toHaveTextContent("Questions?");

    // Undo, from the toast: both posts are back for the room.
    const [label, options] = toastMock.mock.calls.at(-1) as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(label).toBe("Merged the post");
    await act(async () => {
      options.action.onClick();
    });
    await tick(600);
    round = states(ch).at(-1)!.round!;
    expect(round.count).toBe(2);
    expect(round.posts!.map((p) => p.merged)).toEqual([[], []]);
    expect(screen.getByText("Put the post back on its own.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Merge:/ })).toHaveLength(2);
  });

  it("says a merge can't be undone once the post moved on with another, and changes nothing", async () => {
    const crypto = fakeVoteCrypto();
    render(
      <LiveAnnouncerProvider>
        <WallRoomHost
          tool="audience-wall"
          toolName="Audience Wall"
          onSave={() => undefined}
          defaultMode="live"
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open a live wall" }));
    });
    const dialog = screen.getByRole("dialog");
    const name = dialog.querySelector("input:not([type=checkbox])") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(name, { target: { value: "Hana Ito" } });
      fireEvent.click(dialog.querySelector("input[type=checkbox]")!);
      fireEvent.click(screen.getByRole("button", { name: "Start room" }));
    });
    await settle(() => fakeRealtime.channels.length > 0);
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
    });
    await flush();
    const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
    const C: FakeMember = {
      id: "carol_0000000000",
      name: "Cy Ra",
      joinedAt: "2026-10-26T09:03:00Z",
    };
    act(() => {
      ch.setPresence([{ ...HOST, id: hostId }, A, B, C]);
    });
    await flush();
    await tick(600);
    fireEvent.change(screen.getByLabelText(/Prompt/), { target: { value: "Questions?" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const s = states(ch).at(-1)!;
    for (const [m, id, text, key] of [
      [A, "pid_00000001", "When is the release?", "keyA_0123456789abcdef"],
      [B, "pid_00000002", "Release date?", "keyB_0123456789abcdef"],
      [C, "pid_00000003", "Which release train?", "keyC_0123456789abcdef"],
    ] as const) {
      await deliver(
        ch,
        WALL_ROOM_EVENTS.intent,
        await request(crypto, s, m.id, {
          t: "post",
          r: s.round!.id,
          pid: id,
          text,
          lock: lockOf(key),
        })
      );
    }
    await tick(600);
    /** Merge the first post on the list into the first post its list offers. */
    const mergeFirst = async () => {
      const [list] = screen.getAllByLabelText("Merge into");
      fireEvent.change(list, {
        target: { value: (list as HTMLSelectElement).options[1].value },
      });
      await act(async () => {
        fireEvent.click(screen.getAllByRole("button", { name: /^Merge:/ })[0]);
      });
      await tick(600);
    };
    toastMock.mockClear();
    await mergeFirst();
    // The post it went under moves on, into the third, taking it along.
    await mergeFirst();
    expect(states(ch).at(-1)!.round!.count).toBe(1);
    const merges = toastMock.mock.calls.filter((c) => c[0] === "Merged the post") as unknown as [
      string,
      { action: { onClick: () => void } },
    ][];
    expect(merges).toHaveLength(2);
    const sent = states(ch).length;
    // The first merge's Undo, still on screen: nothing to put back now.
    await act(async () => {
      merges[0][1].action.onClick();
    });
    await tick(600);
    expect(states(ch)).toHaveLength(sent);
    expect(states(ch).at(-1)!.round!.count).toBe(1);
    expect(
      screen.getByText("That merge can't be undone now. The wall stays as it is.")
    ).toBeInTheDocument();
    expect(screen.queryByText("Put the post back on its own.")).toBeNull();
  });
});
