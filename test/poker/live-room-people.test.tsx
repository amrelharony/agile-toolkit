import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { fakeHub } from "../realtime/fake-hub";

/**
 * Planning Poker live rooms with several people in them, each a real
 * `usePokerSession` on one in-memory Realtime (`fake-hub.ts`): what each
 * person sees when votes and the host's moves cross on the way, and when
 * connections drop and come back.
 */

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeHub: hub } = await import("../realtime/fake-hub");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => hub.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import { usePokerSession } from "@/app/(tools)/planning-poker/use-poker-session";
import { useAutoSeat } from "@/app/(tools)/planning-poker/use-auto-seat";
import type { Session, Story } from "@/app/(tools)/planning-poker/types";

const CODE = "ABCDEFGHJKMN";
const PAT = { id: "pathost000000001", name: "Pat" };
const ANA = { id: "ana0000000000001", name: "Ana" };
const BEN = { id: "ben0000000000001", name: "Ben" };
type Person = typeof PAT;

const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  finalEstimate: null,
  ...over,
});

function firstSession(): Session {
  return {
    roomCode: CODE,
    sessionName: "Sprint 9",
    scale: ["1", "2", "3", "5", "8", "13", "?"],
    scaleType: "fibonacci",
    host: PAT.name,
    hostId: PAT.id,
    participants: [{ id: PAT.id, name: PAT.name, vote: null }],
    stories: [story("s1"), story("s2")],
    currentStoryIdx: 0,
    revealed: false,
  };
}

/** One person's tab. The host's page never sits itself down again; everyone else's does. */
function useSeatedSession(person: Person, isHost: boolean) {
  const room = usePokerSession(CODE, isHost, { visitor: true, identity: person });
  useAutoSeat({
    session: room.session,
    setSession: room.setSession,
    userId: person.id,
    name: person.name,
    enabled: !isHost && room.leftReason === null,
    maxParticipants: 20,
  });
  return room;
}

function open(person: Person, isHost = false) {
  const { result, unmount } = renderHook(() => useSeatedSession(person, isHost));
  const edit = (change: (s: Session) => Session) =>
    act(() => result.current.setSession((s) => (s ? change(s) : s)));
  return {
    ...person,
    unmount,
    get room() {
      return result.current;
    },
    get session() {
      return result.current.session!;
    },
    /** What this screen shows as each person's card. */
    get cards(): Record<string, string | null> {
      return Object.fromEntries(this.session.participants.map((p) => [p.name, p.vote]));
    },
    get titles(): string[] {
      return this.session.stories.map((s) => s.title);
    },
    start: () => act(() => result.current.setSession(firstSession())),
    vote: (vote: string | null) =>
      edit((s) => ({
        ...s,
        participants: s.participants.map((p) => (p.id === person.id ? { ...p, vote } : p)),
      })),
    addStory: (id: string) => edit((s) => ({ ...s, stories: [...s.stories, story(id)] })),
    goTo: (idx: number) =>
      edit((s) => ({
        ...s,
        currentStoryIdx: idx,
        revealed: false,
        participants: s.participants.map((p) => ({ ...p, vote: null })),
      })),
    reveal: () => edit((s) => ({ ...s, revealed: true })),
    edit,
    drop: () => act(() => fakeHub.of(person.id).drop()),
    comeBack: () => act(() => fakeHub.of(person.id).comeBack()),
  };
}

/** Let `ms` go by, a little at a time so effects run in between. */
async function pass(ms: number) {
  for (let t = 0; t < ms; t += 10) {
    await act(async () => {
      vi.advanceTimersByTime(10);
      await Promise.resolve();
    });
  }
}

/** Pat hosts; Ana, then Ben, joined and sat down. */
async function threeInARoom() {
  const pat = open(PAT, true);
  await pass(50);
  pat.start();
  const ana = open(ANA);
  await pass(1_000);
  const ben = open(BEN);
  await pass(1_000);
  expect(Object.keys(ben.cards)).toEqual(["Pat", "Ana", "Ben"]);
  expect(Object.keys(pat.cards)).toEqual(["Pat", "Ana", "Ben"]);
  return { pat, ana, ben };
}

beforeEach(() => {
  vi.useFakeTimers({
    now: new Date("2026-10-19T10:00:00Z"),
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  fakeHub.reset();
  for (const fn of [toastMock.error, toastMock.info, toastMock.warning]) fn.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("votes and the host's moves crossing on the way", () => {
  it("everyone keeps the card they picked when the host votes at the same moment", async () => {
    const { pat, ana, ben } = await threeInARoom();
    ana.vote("5");
    pat.vote("3"); // Sent before Ana's 5 arrived.
    await pass(200);
    expect(ana.cards.Ana).toBe("5");
    expect(pat.cards).toEqual({ Pat: "3", Ana: "5", Ben: null });
    // Ben's count is right too: Ana has voted.
    expect(ben.cards.Ana).not.toBeNull();
    // And after the next thing the host does.
    pat.addStory("s3");
    await pass(200);
    expect(ana.cards).toEqual({ Pat: "3", Ana: "5", Ben: null });
  });

  it("a card tapped as the host moves on counts for nobody", async () => {
    const { pat, ana } = await threeInARoom();
    pat.goTo(1);
    ana.vote("13"); // Her page still shows the first story.
    await pass(200);
    expect(ana.session.currentStoryIdx).toBe(1);
    expect(ana.cards.Ana).toBeNull();
    expect(pat.cards.Ana).toBeNull();
    pat.reveal();
    await pass(200);
    expect(ana.cards.Ana).toBeNull();
  });

  it("a card played just after Reveal still counts, everywhere", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.vote("3");
    await pass(100);
    pat.reveal();
    ana.vote("5");
    await pass(200);
    for (const who of [pat, ana, ben]) expect(who.cards).toEqual({ Pat: "3", Ana: "5", Ben: null });
  });

  it("a vote outlives a short drop of the person who gave it", async () => {
    const { pat, ana } = await threeInARoom();
    ana.vote("8");
    await pass(100);
    ana.drop();
    await pass(3_000);
    expect(pat.cards.Ana).toBeUndefined(); // Left out while she is away.
    ana.comeBack();
    await pass(1_500);
    expect(ana.cards.Ana).toBe("8");
    expect(pat.cards.Ana).toBe("8");
  });
});

describe("the host leaves mid-round", () => {
  it("whoever takes over has everyone's real cards before the reveal", async () => {
    const { pat, ana, ben } = await threeInARoom();
    ana.vote("5");
    ben.vote("13");
    await pass(100);
    pat.vote("5"); // Pat's copy, with the others' cards as dots, reaches them all.
    await pass(100);
    expect(ana.cards).toEqual({ Pat: "5", Ana: "5", Ben: "•" });

    pat.drop();
    await pass(9_000);
    expect(ana.room.isHost).toBe(false);
    await pass(1_500);
    expect(ana.room.isHost).toBe(true);
    expect(ana.cards).toEqual({ Ana: "5", Ben: "13" });
    ana.reveal();
    await pass(100);
    expect(ana.cards).toEqual({ Ana: "5", Ben: "13" });
    expect(ben.cards).toEqual({ Ana: "5", Ben: "13" });
  });

  it("someone whose card never comes again counts as not voted, not as a dot", async () => {
    const { pat, ana, ben } = await threeInARoom();
    ben.vote("13");
    await pass(100);
    pat.vote("5");
    await pass(100);
    pat.drop();
    // Ben's phone hears nothing of the change, and nothing from it gets through.
    fakeHub.of(BEN.id).send = async () => "error";
    await pass(10_500);
    expect(ana.room.isHost).toBe(true);
    expect(ana.cards).toEqual({ Ana: null, Ben: null });
  });
});
