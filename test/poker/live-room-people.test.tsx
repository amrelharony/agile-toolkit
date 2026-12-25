import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { PresenceIdentityProvider } from "@/lib/realtime/presence-identity";
import { fakeHub } from "../realtime/fake-hub";

/**
 * Planning Poker live rooms with several people in them, each a real
 * `usePokerSession` on one in-memory Realtime (`fake-hub.ts`): what each
 * person sees when votes and the host's moves cross on the way, and when
 * connections drop and come back.
 */

const h = vi.hoisted(() => ({ auth: null as unknown }));
const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => h.auth }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeHub: hub } = await import("../realtime/fake-hub");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => hub.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import { usePokerSession } from "@/app/(tools)/planning-poker/use-poker-session";
import { useAutoSeat } from "@/app/(tools)/planning-poker/use-auto-seat";
import type { Session, Story } from "@/app/(tools)/planning-poker/types";

// Several rooms' worth of rendering per test: more time on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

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

/** The owner's own room with invited guests, instead of a visitor live room. */
let squadRoom = false;

/** One person's tab. The host's page never sits itself down again; everyone else's does. */
function useSeatedSession(person: Person, isHost: boolean) {
  const room = usePokerSession(CODE, isHost, squadRoom ? {} : { visitor: true, identity: person });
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
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PresenceIdentityProvider identity={person}>{children}</PresenceIdentityProvider>
  );
  const { result, unmount } = renderHook(() => useSeatedSession(person, isHost), { wrapper });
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
  // A visitor room sends newcomers the session; the owner's has its 5 s heartbeat.
  const joined = squadRoom ? 5_500 : 1_000;
  const ana = open(ANA);
  await pass(joined);
  const ben = open(BEN);
  await pass(joined);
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
  squadRoom = false;
  h.auth = null;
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

  it("a card changed while the host was out of the room for a moment is the one revealed", async () => {
    const { pat, ana, ben } = await threeInARoom();
    ana.vote("5");
    ben.vote("3");
    await pass(100);
    pat.drop();
    await pass(500);
    ana.vote("8");
    ben.vote(null); // Taken back.
    await pass(500);
    pat.comeBack();
    await pass(4_000);
    expect(pat.cards).toEqual({ Pat: null, Ana: "8", Ben: null });
    pat.reveal();
    await pass(200);
    for (const who of [ana, ben]) expect(who.cards).toEqual({ Pat: null, Ana: "8", Ben: null });
  });

  it("a page loaded again mid-round doesn't wipe the card the host has from it", async () => {
    const { pat, ana } = await threeInARoom();
    ana.vote("5");
    await pass(100);
    // Gone without a word, and back under the same identity before the server noticed.
    fakeHub.of(ANA.id).up = false;
    const again = open(ANA);
    await pass(100);
    pat.vote("3");
    await pass(200);
    expect(again.cards.Ana).toBe("•"); // All this page can know of it.
    pat.drop();
    await pass(1_000);
    pat.comeBack();
    await pass(4_000);
    expect(pat.cards).toMatchObject({ Pat: "3", Ana: "5" });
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

describe("the host's connection drops and comes back", () => {
  /** Everyone's screen agrees on who hosts, on the stories and on the round. */
  function sameEverywhere(people: ReturnType<typeof open>[], host: string) {
    for (const p of people) {
      expect([p.name, p.session.host]).toEqual([p.name, host]);
      expect([p.name, p.room.isHost]).toEqual([p.name, p.name === host]);
      expect([p.name, p.titles]).toEqual([p.name, people[0].titles]);
      expect([p.name, p.session.currentStoryIdx]).toEqual([
        p.name,
        people[0].session.currentStoryIdx,
      ]);
      expect([p.name, p.session.revealed]).toEqual([p.name, people[0].session.revealed]);
    }
  }

  it("a short drop changes nothing, and what the host did meanwhile reaches everyone at once", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    pat.addStory("offline");
    ana.vote("5"); // Pat doesn't hear it.
    await pass(6_000);
    pat.comeBack();
    await pass(4_000);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(ben.titles).toEqual(["Story s1", "Story s2", "Story offline"]);
    expect(pat.cards.Ana).toBe("5");
    expect(toastMock.info).not.toHaveBeenCalled();
    expect(toastMock.warning).not.toHaveBeenCalled();
  });

  it("gets the room back after a long drop, with what everyone did meanwhile", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.vote("3");
    await pass(100);
    pat.drop();
    pat.addStory("offline");
    await pass(11_000);
    sameEverywhere([ana, ben], "Ana");
    // Ana hosts: she adds a story, and the vote goes on.
    ana.addStory("by-ana");
    ana.vote("5");
    ben.vote("8");
    await pass(200);

    pat.comeBack();
    await pass(1_500);
    sameEverywhere([pat, ana, ben], "Pat");
    // Nobody's story is lost, and no vote either.
    expect(pat.titles).toEqual(["Story s1", "Story s2", "Story by-ana", "Story offline"]);
    expect(pat.cards).toEqual({ Pat: "3", Ana: "5", Ben: "8" });
    // Warnings: anything else waits until the session's page is closed.
    expect(toastMock.warning.mock.calls.map((c) => c[0]).sort()).toEqual([
      "Pat is back and hosts the room again",
      "You're hosting again",
    ]);

    // One host from here on.
    pat.addStory("after");
    pat.reveal();
    await pass(200);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(ben.cards).toEqual({ Pat: "3", Ana: "5", Ben: "8" });
    // Ana's vote doesn't make her host again.
    ana.vote("8");
    await pass(200);
    pat.goTo(1);
    await pass(31_000);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(ana.session.currentStoryIdx).toBe(1);
  });

  it("keeps the estimate and the story the room moved on to while the host was away", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    await pass(11_000);
    ana.edit((s) => ({
      ...s,
      stories: s.stories.map((st) =>
        st.id === "s1" ? { ...st, finalEstimate: "8", rounds: [["8", "8"]] } : st
      ),
    }));
    ana.goTo(1);
    await pass(100);
    ben.vote("2");
    await pass(200);
    pat.comeBack();
    await pass(2_000);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(pat.session.stories[0]).toMatchObject({ finalEstimate: "8", rounds: [["8", "8"]] });
    expect(pat.session.currentStoryIdx).toBe(1);
    expect(pat.cards).toMatchObject({ Ben: "2" });
  });

  it("whoever joined under the stand-in follows the host back too", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    await pass(11_000);
    const dina = open({ id: "dina000000000001", name: "Dina" });
    await pass(1_500);
    dina.vote("13");
    await pass(100);
    expect(dina.session.host).toBe("Ana");
    pat.comeBack();
    await pass(2_000);
    sameEverywhere([pat, ana, ben, dina], "Pat");
    expect(pat.cards.Dina).toBe("13");
  });

  it("the stand-in's connection drops as the host's comes back: another phone hands the room over", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    await pass(11_000);
    ana.addStory("by-ana");
    ben.vote("8");
    await pass(200);
    ana.drop();
    pat.comeBack();
    await pass(4_500);
    sameEverywhere([pat, ben], "Pat");
    expect(pat.titles).toContain("Story by-ana");
    expect(pat.cards).toMatchObject({ Ben: "8" });
    // Ana comes back to Pat's room, whatever her page thought.
    ana.comeBack();
    await pass(5_000);
    sameEverywhere([pat, ana, ben], "Pat");
  });

  it("the stand-in's hand-over gets lost: it goes again", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    await pass(11_000);
    ana.addStory("by-ana");
    await pass(200);
    let lost = 0;
    fakeHub.of(PAT.id).deaf = (m) =>
      (m.payload as { handover?: boolean }).handover === true && ++lost <= 1;
    pat.comeBack();
    await pass(9_000);
    expect(lost).toBeGreaterThan(1);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(ben.titles).toEqual(["Story s1", "Story s2", "Story by-ana"]);
  });

  it("the stand-in drops too: the next one hosts, and the first gives way when it is back", async () => {
    const { pat, ana, ben } = await threeInARoom();
    const dina = open({ id: "dina000000000001", name: "Dina" });
    await pass(1_500);
    pat.drop();
    await pass(11_000);
    sameEverywhere([ana, ben, dina], "Ana");
    ana.drop();
    ana.addStory("ana-offline");
    await pass(11_000);
    sameEverywhere([ben, dina], "Ben");
    ben.addStory("by-ben");
    ana.comeBack();
    await pass(6_000);
    sameEverywhere([ben, ana, dina], "Ben");
    expect(ben.titles).toEqual(["Story s1", "Story s2", "Story by-ben", "Story ana-offline"]);

    // And the first host still gets it all back.
    pat.comeBack();
    await pass(4_500);
    sameEverywhere([pat, ana, ben, dina], "Pat");
    expect(pat.titles).toEqual(["Story s1", "Story s2", "Story by-ben", "Story ana-offline"]);
  });

  it("the host and the next in line drop together: whoever is left hosts, and nobody splits off", async () => {
    const { pat, ana, ben } = await threeInARoom();
    pat.drop();
    await pass(4_000);
    ana.drop();
    await pass(9_000);
    sameEverywhere([ben], "Ben");
    ben.addStory("by-ben");
    ana.comeBack();
    await pass(12_000);
    sameEverywhere([ben, ana], "Ben");
    pat.comeBack();
    await pass(4_500);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(pat.titles).toContain("Story by-ben");
  });

  it("everyone drops at once and comes back in any order: the host still hosts", async () => {
    const { pat, ana, ben } = await threeInARoom();
    ana.vote("5");
    await pass(100);
    for (const p of [pat, ana, ben]) p.drop();
    await pass(12_000);
    ben.comeBack();
    await pass(1_000);
    ana.comeBack();
    await pass(3_000);
    pat.comeBack();
    await pass(4_500);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(pat.cards).toMatchObject({ Ana: "5" });
  });

  it.each([
    ["before anyone took over", 3_000],
    ["once someone else hosts", 12_000],
  ])("the host's page is loaded again and joins from the link, %s", async (_when, away) => {
    const { pat, ana, ben } = await threeInARoom();
    ana.vote("5");
    await pass(100);
    pat.unmount();
    await pass(away);
    // The same person (this tab keeps its identity), with nothing on the page yet.
    const again = open(PAT);
    await pass(6_000);
    sameEverywhere([again, ana, ben], "Pat");
    expect(again.titles).toEqual(["Story s1", "Story s2"]);
    expect(again.cards).toMatchObject({ Ana: "5" });
    again.addStory("after");
    await pass(200);
    sameEverywhere([again, ana, ben], "Pat");
  });

  it("holds in the owner's rooms with invited guests too", async () => {
    squadRoom = true;
    h.auth = { status: "authenticated", user: { id: "owner-1" } };
    const { pat, ana, ben } = await threeInARoom();
    expect(fakeHub.of(PAT.id).name).toBe(`tool:planning-poker:room:${CODE}`);
    pat.drop();
    await pass(11_000);
    sameEverywhere([ana, ben], "Ana");
    ana.addStory("by-ana");
    ben.vote("8");
    await pass(200);
    pat.comeBack();
    await pass(4_500);
    sameEverywhere([pat, ana, ben], "Pat");
    expect(ben.titles).toContain("Story by-ana");
    expect(pat.cards.Ben).toBe("8");
  });

  it("nobody but someone who was in charge can hand the host a session", async () => {
    const { pat, ana } = await threeInARoom();
    // Pat never left: a made-up hand-over changes nothing.
    act(() =>
      fakeHub.of(ANA.id).send({
        event: "poker:state",
        payload: {
          state: { ...pat.session, stories: [story("evil")] },
          by: ANA.id,
          handover: true,
          founder: PAT.id,
        },
      })
    );
    await pass(200);
    expect(pat.titles).toEqual(["Story s1", "Story s2"]);
    expect(pat.room.isHost).toBe(true);
    expect(ana.room.isHost).toBe(false);
  });
});
