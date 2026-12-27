import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { retroFormats } from "@/lib/constants/retro-formats";
import { boardTimerLeft, withTimerRunning, withTimerStopped } from "@/lib/retro/board-timer";
import type { BoardPhase, BoardState } from "@/app/(tools)/retro/types";
import { fakeHub } from "../realtime/fake-hub";

/**
 * Retro live rooms with several people in them, each a real `useRetroRoom` on
 * one in-memory Realtime (`fake-hub.ts`): what each person sees when the
 * host's connection drops, someone else hosts, and the host comes back.
 */

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeHub: hub } = await import("../realtime/fake-hub");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => hub.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import { useRetroRoom, type RetroRoom } from "@/app/(tools)/retro/room/use-retro-room";

// Several rooms' worth of rendering per test: more time on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const CODE = "ABCDEFGHJKMN";
const PAT = { id: "pathost000000001", name: "Pat" };
const ANA = { id: "ana0000000000001", name: "Ana" };
const BEN = { id: "ben0000000000001", name: "Ben" };
const CAM = { id: "cam0000000000001", name: "Cam" };
type Person = typeof PAT;

function emptyBoard(): BoardState {
  return {
    format: retroFormats[0],
    phase: "write",
    cards: [],
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
  };
}

function person(me: Person, get: () => RetroRoom, unmount: () => void) {
  return {
    ...me,
    unmount,
    get room() {
      return get();
    },
    /** The cards this screen shows. */
    get cards() {
      return (get().shownCards ?? []).map((c) => c.text).sort();
    },
    /** Votes per card, as this screen shows them. */
    get votes() {
      return Object.fromEntries((get().shownCards ?? []).map((c) => [c.text, c.votes]));
    },
    get phase() {
      return get().board?.phase;
    },
    /** The cards this screen marks as its person's own. */
    get own() {
      const ids = get().ownIds;
      return (get().shownCards ?? []).filter((c) => ids.has(c.id)).map((c) => c.text);
    },
    idOf: (text: string) => get().shownCards!.find((c) => c.text === text)!.id,
    write: (text: string) => act(() => void get().addCard("start", text)),
    vote(text: string) {
      const id = this.idOf(text);
      act(() => void get().vote(id));
    },
    drop: () => act(() => fakeHub.of(me.id).drop()),
    comeBack: () => act(() => fakeHub.of(me.id).comeBack()),
  };
}

/** Every card any participant's screen drew, and who drew it, in Write. */
const drawn = new Set<string>();

function join(me: Person) {
  const { result, unmount } = renderHook(() => {
    const room = useRetroRoom({ code: CODE, identity: me, role: "participant" });
    if (room.board?.phase === "write") {
      for (const c of room.shownCards ?? []) drawn.add(`${me.name}: ${c.text}`);
    }
    return room;
  });
  return person(me, () => result.current, unmount);
}

/** Pat's own board, the one her browser keeps, and the room on it. */
function start() {
  const { result, unmount } = renderHook(() => {
    const [board, setBoard] = useState(emptyBoard);
    const room = useRetroRoom({
      code: CODE,
      identity: PAT,
      role: "host",
      hostBoard: board,
      onHostUpdate: setBoard,
      startedAt: Date.now(),
    });
    return { board, setBoard, room };
  });
  const edit = (change: (b: BoardState) => BoardState) =>
    act(() => result.current.setBoard(change));
  const hosting = {
    /** Everything on her board, what her screen hides included. */
    get saved() {
      return result.current.board.cards.map((c) => c.text).sort();
    },
    get board() {
      return result.current.board;
    },
    edit,
    addOwn: (text: string) =>
      edit((b) => ({
        ...b,
        cards: [
          ...b.cards,
          {
            id: `own-${text}`,
            columnKey: "start",
            text,
            votes: 0,
            groupedWith: null,
            isActionItem: false,
            assignee: "",
            discussing: false,
          },
        ],
      })),
    goTo: (phase: BoardPhase) => edit((b) => ({ ...b, phase })),
  };
  // Not spread: the getters have to stay getters.
  const pat = person(PAT, () => result.current.room, unmount);
  Object.defineProperties(pat, Object.getOwnPropertyDescriptors(hosting));
  return pat as typeof pat & typeof hosting;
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

/** Pat hosts; Ana, then Ben, joined. */
async function threeInARoom() {
  const pat = start();
  await pass(50);
  const ana = join(ANA);
  await pass(1_000);
  const ben = join(BEN);
  await pass(1_000);
  expect(ben.room.hostId).toBe(PAT.id);
  return { pat, ana, ben };
}

/** Each of them wrote a card (hidden from the others), and the room has all three. */
async function everyoneWrote() {
  const all = await threeInARoom();
  all.pat.addOwn("Pat 1");
  all.ana.write("Ana 1");
  all.ben.write("Ben 1");
  await pass(3_000);
  expect(all.pat.saved).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
  return all;
}

type Room = Pick<ReturnType<typeof person>, "room" | "phase">;

/** One host, whom everyone follows, in the same phase. */
function expectOneHost(host: { id: string }, ...people: Room[]) {
  for (const p of people) {
    expect(p.room.hostId).toBe(host.id);
    expect(p.room.isHost).toBe(p.room.selfId === host.id);
  }
  expect(new Set(people.map((p) => p.phase)).size).toBe(1);
}

beforeEach(() => {
  vi.useFakeTimers({
    now: Date.parse("2026-10-19T10:00:00.000Z"),
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  fakeHub.reset();
  drawn.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("the host's connection drops and comes back while people write", () => {
  it("one host again, who moves everyone on, with every card from before and from meanwhile", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    pat.addOwn("Pat offline");
    await pass(14_000);
    expect(ana.room.isHost).toBe(true);
    expect(ben.room.unsharedCards.map((c) => c.text)).toEqual(["Ben 1"]);
    ana.write("Ana 2");
    ben.write("Ben 2");
    await pass(3_000);

    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    const all = ["Ana 1", "Ana 2", "Ben 1", "Ben 2", "Pat 1", "Pat offline"];
    expect(pat.saved).toEqual(all);
    // Nobody is told to write anything again, and each has only their own to see.
    expect(ben.room.cardsLost).toBe(false);
    expect(ben.room.unsharedCards).toEqual([]);
    expect(ana.cards).toEqual(["Ana 1", "Ana 2"]);
    expect(ben.cards).toEqual(["Ben 1", "Ben 2"]);
    expect(ben.room.hiddenCounts).toMatchObject({ start: 4 });
    // Her own screen hides the others' cards, the ones handed over too, and
    // no screen drew someone else's card on the way.
    expect(pat.cards).toEqual(["Pat 1", "Pat offline"]);
    expect(Array.from(drawn).sort()).toEqual([
      "Ana: Ana 1",
      "Ana: Ana 2",
      "Ben: Ben 1",
      "Ben: Ben 2",
    ]);
    expect(toastMock.warning).toHaveBeenCalledWith("Pat is back and hosts the room again");
    expect(toastMock.warning).toHaveBeenCalledWith("You're hosting again", expect.anything());

    pat.goTo("vote");
    await pass(1_000);
    for (const p of [pat, ana, ben]) expect(p.cards).toEqual(all);
    expectOneHost(PAT, pat, ana, ben);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("changes nothing for a drop too short for anyone to take over", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(4_000);
    pat.comeBack();
    pat.addOwn("Pat 2");
    ben.write("Ben 2");
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1", "Pat 2"]);
    expect(ben.room.hiddenCounts).toMatchObject({ start: 3 });
    expect(toastMock.info).not.toHaveBeenCalled();
    expect(toastMock.warning).not.toHaveBeenCalled();
  });

  it("what people write and delete while the host is out for a few seconds counts", async () => {
    const { pat, ben } = await everyoneWrote();
    pat.drop();
    await pass(1_000);
    ben.write("Ben 2");
    act(() => expect(ben.room.deleteCard(ben.idOf("Ben 1"))).toBe(true));
    await pass(3_000);
    pat.comeBack();
    await pass(6_000);
    expect(pat.saved).toEqual(["Ana 1", "Ben 2", "Pat 1"]);
    expect(ben.own).toEqual(["Ben 2"]);
  });

  it("what someone writes and deletes while their own connection is down counts", async () => {
    const { pat, ben } = await everyoneWrote();
    ben.drop();
    await pass(1_000);
    ben.write("Ben 2");
    act(() => expect(ben.room.deleteCard(ben.idOf("Ben 1"))).toBe(true));
    await pass(15_000);
    ben.comeBack();
    await pass(6_000);
    expect(pat.saved).toEqual(["Ana 1", "Ben 2", "Pat 1"]);
    expect(ben.own).toEqual(["Ben 2"]);
  });

  it("a card written as the host is back only for a moment isn't lost", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    pat.comeBack();
    await pass(1_010);
    pat.drop();
    // The stand-in has given the room up, and nobody has it yet.
    ben.write("Ben 2");
    await pass(14_000);
    expectOneHost(ANA, ana, ben);
    expect(ben.own).toEqual(["Ben 2"]);
    pat.comeBack();
    await pass(5_000);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1"]);
  });

  it.each([0, 30])(
    "nor one written when the host is gone again %i ms after the stand-in gave her the room",
    async (ms) => {
      const { pat, ana, ben } = await everyoneWrote();
      pat.drop();
      await pass(14_000);
      pat.comeBack();
      // The room hears that she is in it, and then that she asks for it: the
      // stand-in gives it up at the first asking.
      act(() => fakeHub.presenceFirst());
      await pass(ms);
      pat.drop();
      ben.write("Ben 2");
      await pass(14_000);
      expectOneHost(ANA, ana, ben);
      expect(ben.own).toEqual(["Ben 2"]);
      expect(ana.room.hiddenCounts).toEqual({ start: 1 });
      pat.comeBack();
      await pass(5_000);
      expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1"]);
    }
  );

  it("the host is back and gone again for longer than the stand-in tries: nothing is lost", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    ben.write("Ben 2");
    await pass(2_500);
    fakeHub.of(PAT.id).deaf = (m) => m.event === "retro:handover";
    pat.comeBack();
    // Two of the three tries are lost on the way, then her connection is.
    await pass(6_500);
    pat.drop();
    fakeHub.of(PAT.id).deaf = null;
    await pass(9_000);
    pat.comeBack();
    await pass(8_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ana 2", "Ben 1", "Ben 2", "Pat 1"]);
    expect(ana.own).toEqual(["Ana 1", "Ana 2"]);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("two stand-ins, and the first is back as the host is: her cards stay hers", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    // Ben never hears that Ana hosts, so he can't take the room from her.
    ben.drop();
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    await pass(2_500);
    ana.drop();
    ben.comeBack();
    await pass(14_000);
    expectOneHost(BEN, ben);
    // Ana gives the room to Ben, and he gives it to Pat a moment later.
    pat.comeBack();
    await pass(60);
    ana.comeBack();
    await pass(20_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ana 2", "Ben 1", "Pat 1"]);
    expect(ana.own).toEqual(["Ana 1", "Ana 2"]);
    expect(ana.room.cardsLost).toBe(false);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("a card deleted just as the stand-in drops doesn't come back with her", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ben.write("Ben 2");
    await pass(3_000);
    ana.drop();
    act(() => expect(ben.room.deleteCard(ben.idOf("Ben 2"))).toBe(true));
    await pass(14_000);
    expect(ben.room.isHost).toBe(true);
    ana.comeBack();
    await pass(4_000);
    expect(ben.room.hiddenCounts).toEqual({ start: 1 });
    pat.comeBack();
    await pass(5_000);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
  });

  it("a card added again meanwhile isn't on the board twice, and a deleted one doesn't come back", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    ben.write("Ben 2");
    await pass(3_000);
    pat.drop();
    await pass(14_000);
    for (const c of ben.room.unsharedCards) act(() => void ben.room.addAgain(c.id));
    await pass(2_500);
    expect(ana.room.hiddenCounts).toEqual({ start: 2 });
    act(() => void ben.room.deleteCard(ben.idOf("Ben 2")));
    act(() => void ana.room.deleteCard(ana.idOf("Ana 1")));
    await pass(3_000);

    pat.comeBack();
    await pass(4_500);
    expect(pat.saved).toEqual(["Ben 1", "Pat 1"]);
    expect(ben.own).toEqual(["Ben 1"]);
    expect(ana.own).toEqual([]);
  });

  it("everyone can still delete what is theirs, wherever it was written", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    ben.write("Ben 2");
    await pass(2_500);
    pat.comeBack();
    await pass(4_000);
    for (const [p, texts] of [
      [ana, ["Ana 1", "Ana 2"]],
      [ben, ["Ben 1", "Ben 2"]],
    ] as const) {
      expect([...p.own].sort()).toEqual(texts);
      for (const t of texts) act(() => expect(p.room.deleteCard(p.idOf(t))).toBe(true));
    }
    await pass(3_000);
    expect(pat.saved).toEqual(["Pat 1"]);
    expect(ana.own).toEqual([]);
  });

  it("a card the host deleted while away stays deleted, and nobody is asked for it", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    pat.edit((b) => ({ ...b, cards: b.cards.filter((c) => c.text !== "Ben 1") }));
    pat.comeBack();
    await pass(15_000);
    expect(pat.saved).toEqual(["Ana 1", "Pat 1"]);
    expect(ben.own).toEqual([]);
    expect(ben.room.cardsLost).toBe(false);
    expect(ana.room.cardsLost).toBe(false);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("someone who joined meanwhile follows the host too, and keeps their card", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    const cam = join(CAM);
    await pass(1_000);
    expect(cam.room.hostId).toBe(ANA.id);
    cam.write("Cam 1");
    await pass(2_500);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben, cam);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Cam 1", "Pat 1"]);
    expect(cam.own).toEqual(["Cam 1"]);
  });

  it("keeps the cards when the stand-in drops as the host returns", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    ben.write("Ben 2");
    await pass(2_500);
    ana.drop();
    pat.comeBack();
    await pass(6_000);
    expectOneHost(PAT, pat, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1"]);
    ana.write("Ana offline");
    // The stand-in's own connection is back later: hers come then.
    ana.comeBack();
    await pass(6_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ana 2", "Ana offline", "Ben 1", "Ben 2", "Pat 1"]);
    expect(ana.cards).toEqual(["Ana 1", "Ana 2", "Ana offline"]);
  });

  it("hands the cards over again when the hand-over gets lost", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    ben.write("Ben 2");
    await pass(2_500);
    fakeHub.of(PAT.id).deaf = (m) => m.event === "retro:handover";
    pat.comeBack();
    await pass(3_500);
    // She has gone on from her own board, and nobody's card is off their screen.
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
    expect(ben.cards).toEqual(["Ben 1", "Ben 2"]);
    fakeHub.of(PAT.id).deaf = null;
    await pass(4_000);
    expect(pat.saved).toEqual(["Ana 1", "Ana 2", "Ben 1", "Ben 2", "Pat 1"]);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("offers people their own cards again when the host never gets them", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ben.write("Ben 2");
    await pass(2_500);
    fakeHub.of(PAT.id).deaf = (m) => m.event === "retro:handover";
    pat.comeBack();
    await pass(20_000);
    expect(ben.room.founderHosts).toBe(true);
    expect(ben.room.cardsLost).toBe(true);
    expect(ben.room.unsharedCards.map((c) => c.text)).toEqual(["Ben 2"]);
    expect(ana.room.cardsLost).toBe(false);
    act(() => void ben.room.addAgain(ben.room.unsharedCards[0].id));
    await pass(1_000);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1"]);
  });

  it("the host drops, the stand-in drops too: each one coming back brings what they have", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    const cam = join(CAM);
    await pass(1_000);
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    cam.write("Cam 1");
    await pass(2_500);
    ana.drop();
    await pass(14_000);
    expectOneHost(BEN, ben, cam);
    // What Ben wrote for Pat, and didn't add again under Ana, is still his.
    expect(ben.cards).toEqual(["Ben 1"]);
    expect(cam.room.unsharedCards.map((c) => c.text)).toEqual(["Cam 1"]);
    ben.write("Ben 2");
    await pass(1_000);

    ana.comeBack();
    await pass(4_000);
    expectOneHost(BEN, ben, cam, ana);
    expect(ana.cards).toEqual(["Ana 1", "Ana 2"]);
    expect(ben.room.hiddenCounts).toEqual({ start: 3 });

    pat.comeBack();
    await pass(5_000);
    expectOneHost(PAT, pat, ana, ben, cam);
    expect(pat.saved).toEqual(["Ana 1", "Ana 2", "Ben 1", "Ben 2", "Cam 1", "Pat 1"]);
    expect(cam.room.cardsLost).toBe(false);
    expect(cam.own).toEqual(["Cam 1"]);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("the host is back only for a moment: the stand-in still has the cards", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ben.write("Ben 2");
    await pass(2_500);
    fakeHub.of(PAT.id).deaf = (m) => m.event === "retro:handover";
    pat.comeBack();
    await pass(200);
    pat.drop();
    fakeHub.of(PAT.id).deaf = null;
    await pass(14_000);
    expectOneHost(ANA, ana, ben);
    expect(ana.room.hiddenCounts).toEqual({ start: 1 });
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Ben 2", "Pat 1"]);
  });

  it("everyone's connection drops at once: the host still hosts", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    for (const p of [pat, ana, ben]) p.drop();
    await pass(20_000);
    for (const p of [ana, ben, pat]) p.comeBack();
    await pass(5_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
  });

  it("nobody can hand a host anything who never left, or unseat a stand-in who never left", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    ben.write("Ben 2");
    pat.drop();
    await pass(14_000);
    ana.write("Ana 2");
    pat.comeBack();
    await pass(4_000);
    const real = fakeHub.of(ANA.id).sent.find((m) => m.event === "retro:handover")!;
    const forged = JSON.parse(JSON.stringify(real.payload));
    forged.to = ANA.id;
    forged.state = { ...forged.state, by: BEN.id, hostId: BEN.id };
    pat.drop();
    await pass(14_000);
    expect(ana.room.isHost).toBe(true);
    const before = ana.room.hiddenCounts;
    act(() => {
      fakeHub.of(ANA.id).emit("broadcast", "retro:state", { payload: forged.state });
      fakeHub.of(ANA.id).emit("broadcast", "retro:handover", { payload: forged });
      fakeHub.of(ANA.id).emit("broadcast", "retro:back", { payload: { v: 2, by: PAT.id } });
    });
    expect(ana.room.isHost).toBe(true);
    expect(ana.room.hiddenCounts).toEqual(before);

    // The same to a host whose connection never dropped.
    for (const p of [pat, ana, ben]) p.unmount();
    fakeHub.reset();
    const second = await everyoneWrote();
    forged.to = PAT.id;
    act(() => fakeHub.of(PAT.id).emit("broadcast", "retro:handover", { payload: forged }));
    expect(second.pat.saved).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
  });

  it("the host's page is loaded again and joins from the link: someone else hosts", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    pat.unmount();
    await pass(2_000);
    const again = join(PAT);
    await pass(17_000);
    expectOneHost(ANA, ana, ben, again);
    expect(again.room.status).toBe("live");
  });

  it("cards and votes that went out as the host dropped aren't lost under the stand-in", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    act(() => pat.room.setHideWhileWriting(false));
    await pass(1_000);
    pat.drop();
    ana.write("Ana late");
    ben.write("Ben late");
    await pass(14_000);
    for (const p of [ana, ben]) {
      expect(p.cards).toEqual(["Ana 1", "Ana late", "Ben 1", "Ben late", "Pat 1"]);
      expect(p.own).toContain(`${p.name} late`);
    }
    pat.comeBack();
    await pass(4_000);
    expect(pat.saved).toEqual(["Ana 1", "Ana late", "Ben 1", "Ben late", "Pat 1"]);

    pat.goTo("vote");
    await pass(1_000);
    ana.vote("Pat 1");
    await pass(1_000);
    pat.drop();
    ana.vote("Ben 1");
    ben.vote("Ben 1");
    await pass(14_000);
    for (const p of [ana, ben]) expect(p.votes).toMatchObject({ "Ben 1": 2, "Pat 1": 1 });
    expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual([1, 2]);
    pat.comeBack();
    await pass(4_000);
    expect(pat.votes).toMatchObject({ "Ben 1": 2, "Pat 1": 1 });
    expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual([1, 2]);
  });

  it("the host ends the room, or removes the stand-in, as soon as they are back", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    pat.comeBack();
    await pass(20);
    act(() => pat.room.kick(ANA.id));
    act(() => pat.room.end());
    await pass(100);
    expect(ana.room.status).not.toBe("live");
    expect(ben.room.status).toBe("ended");
  });
});

describe("the host's connection drops and comes back while cards are shown, or are shown meanwhile", () => {
  it("keeps every card when nothing was hidden", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    act(() => pat.room.setHideWhileWriting(false));
    await pass(1_000);
    pat.drop();
    pat.addOwn("Pat 2");
    await pass(14_000);
    expect(ana.cards).toEqual(["Ana 1", "Ben 1", "Pat 1"]);
    ben.write("Ben 2");
    await pass(2_500);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    const all = ["Ana 1", "Ben 1", "Ben 2", "Pat 1", "Pat 2"];
    for (const p of [pat, ana, ben]) expect(p.cards).toEqual(all);
    expect([...ben.own].sort()).toEqual(["Ben 1", "Ben 2"]);
  });

  it("the stand-in moved on to Vote: the cards she never had come back into it", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    pat.drop();
    await pass(14_000);
    ben.write("Ben 2");
    await pass(1_000);
    act(() => ana.room.setPhase("vote"));
    await pass(1_000);
    expect(ben.cards).toEqual(["Ana 1", "Ben 2"]);
    ben.vote("Ana 1");
    await pass(3_000);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    for (const p of [pat, ana, ben]) {
      expect(p.phase).toBe("vote");
      expect(p.votes).toEqual({ "Ana 1": 1, "Ben 1": 0, "Ben 2": 0, "Pat 1": 0 });
    }
  });

  it("a thumb on the host's open question still counts, and can still be changed", async () => {
    const { pat, ana, ben } = await everyoneWrote();
    act(() => pat.room.thumbs.open("Standups"));
    await pass(1_000);
    act(() => void ben.room.thumb("keep"));
    await pass(1_000);
    pat.drop();
    await pass(14_000);
    expect(ana.room.poll).toBeNull();
    pat.comeBack();
    await pass(4_000);
    expect(ben.room.myThumb).toBe("keep");
    act(() => void ben.room.thumb("move"));
    await pass(1_000);
    expect(pat.room.thumbs.poll).toMatchObject({ keep: 0, move: 1, voters: 1 });
  });
});

describe("the host's connection drops and comes back in Vote", () => {
  async function voting() {
    const all = await everyoneWrote();
    all.pat.goTo("vote");
    await pass(1_000);
    all.ana.vote("Pat 1");
    all.ben.vote("Pat 1");
    await pass(3_000);
    expect(all.pat.votes["Pat 1"]).toBe(2);
    return all;
  }

  it("keeps the votes of both, and everyone can still take theirs back", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    // She votes on her own screen meanwhile.
    pat.edit((b) => ({
      ...b,
      cards: b.cards.map((c) => (c.text === "Ana 1" ? { ...c, votes: c.votes + 1 } : c)),
    }));
    await pass(14_000);
    ana.vote("Ben 1");
    ben.vote("Ben 1");
    await pass(3_000);

    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    for (const p of [pat, ana, ben])
      expect(p.votes).toEqual({ "Ana 1": 1, "Ben 1": 2, "Pat 1": 2 });
    expect(ana.room.votesLeft).toBe(1);
    expect(ben.room.votesLeft).toBe(1);
    const one = Object.fromEntries(["Ben 1", "Pat 1"].map((t) => [pat.idOf(t), 1]));
    for (const p of [ana, ben]) {
      expect(p.room.myVotes).toEqual(one);
      for (const text of ["Ben 1", "Pat 1"]) {
        act(() => expect(p.room.unvote(p.idOf(text))).toBe(true));
      }
    }
    await pass(3_000);
    expect(pat.votes).toEqual({ "Ana 1": 1, "Ben 1": 0, "Pat 1": 0 });
    expect(ben.room.votesLeft).toBe(3);
  });

  it("goes on in the phase the room moved to, with the text the stand-in fixed", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    act(() => void ana.room.editCard(ana.idOf("Ben 1"), "Ben 1, fixed"));
    act(() => ana.room.setPhase("discuss"));
    act(() => ana.room.setTimerSeconds(120));
    await pass(1_000);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.phase).toBe("discuss");
    expect(pat.board.timerSeconds).toBe(120);
    expect(pat.saved).toEqual(["Ana 1", "Ben 1, fixed", "Pat 1"]);
  });

  it("the host set the timer while away: hers goes on, unless the stand-in set it too", async () => {
    const { pat, ana, ben } = await voting();
    pat.edit((b) => withTimerRunning(b, 20));
    await pass(1_000);
    pat.drop();
    await pass(14_000);
    // The next topic: a new timer on her own screen, while the room's runs out.
    pat.edit((b) => withTimerRunning(b, 300));
    await pass(10_000);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.board.timerRunning).toBe(true);
    expect(boardTimerLeft(pat.board)).toBe(286);
    expect(ben.room.timer).toMatchObject({ running: true });

    pat.drop();
    await pass(14_000);
    act(() => ana.room.setTimerSeconds(120));
    pat.edit((b) => withTimerStopped(b));
    pat.comeBack();
    await pass(4_000);
    expect([pat.board.timerRunning, boardTimerLeft(pat.board)]).toEqual([false, 120]);
  });

  it("the room's timer is the one she left: it runs on, or has run out", async () => {
    const { pat, ana, ben } = await voting();
    pat.edit((b) => withTimerRunning(b, 60));
    await pass(1_000);
    pat.drop();
    await pass(14_000);
    pat.comeBack();
    await pass(4_000);
    expect(pat.board.timerRunning).toBe(true);
    expect(boardTimerLeft(pat.board)).toBeGreaterThanOrEqual(39);
    expect(boardTimerLeft(pat.board)).toBeLessThanOrEqual(42);
    pat.drop();
    await pass(50_000);
    expect(ana.room.isHost).toBe(true);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(boardTimerLeft(pat.board)).toBe(0);
  });

  it("a vote on a card the host deleted meanwhile is free to use again", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    pat.edit((b) => ({ ...b, cards: b.cards.filter((c) => c.text !== "Ben 1") }));
    ben.vote("Ben 1");
    ben.vote("Ana 1");
    await pass(1_000);
    expect(ben.room.votesLeft).toBe(0);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    for (const p of [pat, ana, ben]) expect(p.votes).toEqual({ "Ana 1": 1, "Pat 1": 2 });
    expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual([2, 1]);
  });

  it("the host moved on while away: her phase, and her own words, stay", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    act(() => void ana.room.editCard(ana.idOf("Ben 1"), "Ana's words"));
    ana.vote("Ana 1");
    pat.goTo("discuss");
    pat.edit((b) => ({
      ...b,
      cards: b.cards.map((c) => (c.text === "Ben 1" ? { ...c, text: "Pat's words" } : c)),
    }));
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(ben.phase).toBe("discuss");
    expect(ben.votes).toEqual({ "Ana 1": 1, "Pat 1": 2, "Pat's words": 0 });
  });

  it("the stand-in is gone when the host returns: the next in line hands the votes over", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    ana.vote("Ben 1");
    act(() => ana.room.setPhase("discuss"));
    await pass(1_000);
    ana.drop();
    await pass(1_000);
    pat.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ben);
    expect(ben.phase).toBe("discuss");
    expect(pat.votes).toEqual({ "Ana 1": 0, "Ben 1": 1, "Pat 1": 2 });
    // She hands over her own copy as well, and it isn't counted twice.
    ana.comeBack();
    await pass(4_000);
    expectOneHost(PAT, pat, ana, ben);
    expect(pat.votes).toEqual({ "Ana 1": 0, "Ben 1": 1, "Pat 1": 2 });
  });

  it("votes given and taken back while the host is out for a few seconds count", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(1_000);
    ana.vote("Ben 1");
    act(() => expect(ben.room.unvote(ben.idOf("Pat 1"))).toBe(true));
    await pass(3_000);
    pat.comeBack();
    await pass(6_000);
    expect(pat.votes).toEqual({ "Ana 1": 0, "Ben 1": 1, "Pat 1": 1 });
    expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual([1, 3]);
    expect(ana.room.myVotes).toEqual({ [pat.idOf("Pat 1")]: 1, [pat.idOf("Ben 1")]: 1 });
    expect(ben.room.myVotes).toEqual({});
  });

  it("votes cast under the stand-in count once when the host is back only for a moment", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    ben.vote("Ana 1");
    ana.vote("Ben 1");
    await pass(3_000);
    pat.comeBack();
    await pass(1_010);
    pat.drop();
    // The stand-in has given the room up, and nobody has it yet.
    ben.vote("Ben 1");
    await pass(14_000);
    expectOneHost(ANA, ana, ben);
    const votes = { "Ana 1": 1, "Ben 1": 2, "Pat 1": 2 };
    for (const p of [ana, ben]) expect(p.votes).toEqual(votes);
    // Cast before all that, and still theirs to take back.
    act(() => expect(ben.room.unvote(ben.idOf("Ana 1"))).toBe(true));
    await pass(3_000);
    expect(ana.votes).toEqual({ ...votes, "Ana 1": 0 });
    pat.comeBack();
    await pass(5_000);
    expectOneHost(PAT, pat, ana, ben);
    for (const p of [pat, ana, ben]) expect(p.votes).toEqual({ ...votes, "Ana 1": 0 });
    expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual([1, 1]);
    for (const p of [ana, ben]) {
      act(() => expect(p.room.unvote(p.idOf("Ben 1"))).toBe(true));
    }
    await pass(3_000);
    expect(pat.votes).toEqual({ "Ana 1": 0, "Ben 1": 0, "Pat 1": 2 });
  });

  it.each(["as the host goes", "under the stand-in"])(
    "a vote cast %s and taken back stays taken back when the host returns",
    async (when) => {
      const { pat, ana, ben } = await voting();
      pat.drop();
      if (when === "as the host goes") ben.vote("Ana 1");
      await pass(14_000);
      if (when === "under the stand-in") ben.vote("Ana 1");
      await pass(4_000);
      expect(ana.votes).toEqual({ "Ana 1": 1, "Ben 1": 0, "Pat 1": 2 });
      act(() => expect(ben.room.unvote(ben.idOf("Ana 1"))).toBe(true));
      await pass(4_000);
      ana.vote("Ben 1");
      await pass(4_000);
      // The vote from before still counts, and is not this one.
      expect(ben.room.myVotes).toEqual({});
      expect(ben.room.votesLeft).toBe(2);
      ben.vote("Ben 1");
      await pass(4_000);
      pat.comeBack();
      await pass(8_000);
      const votes = { "Ana 1": 0, "Ben 1": 2, "Pat 1": 2 };
      for (const p of [pat, ana, ben]) expect(p.votes).toEqual(votes);
      expect(ben.room.myVotes).toEqual({ [ben.idOf("Pat 1")]: 1, [ben.idOf("Ben 1")]: 1 });
      expect(ben.room.votesLeft).toBe(1);
    }
  );

  it.each(["the stand-in", "someone else"])(
    "a vote %s takes back or moves as the host goes is where they put it when the host returns",
    async (who) => {
      const { pat, ana, ben } = await voting();
      const mover = who === "the stand-in" ? ana : ben;
      pat.drop();
      await pass(1_000);
      act(() => expect(mover.room.unvote(mover.idOf("Pat 1"))).toBe(true));
      await pass(14_000);
      expectOneHost(ANA, ana, ben);
      pat.comeBack();
      await pass(8_000);
      for (const p of [pat, ana, ben]) expect(p.votes["Pat 1"]).toBe(1);
      expect(mover.room.myVotes).toEqual({});
      expect(mover.room.votesLeft).toBe(3);

      // Again, with all three votes given, and one of them moved.
      for (const t of ["Pat 1", "Pat 1", "Pat 1"]) mover.vote(t);
      await pass(4_000);
      expect(mover.room.votesLeft).toBe(0);
      pat.drop();
      await pass(1_000);
      act(() => expect(mover.room.unvote(mover.idOf("Pat 1"))).toBe(true));
      mover.vote("Ben 1");
      await pass(14_000);
      pat.comeBack();
      await pass(8_000);
      for (const p of [pat, ana, ben]) {
        expect(p.votes).toEqual({ "Ana 1": 0, "Ben 1": 1, "Pat 1": 3 });
      }
      expect(mover.room.myVotes).toEqual({ [pat.idOf("Pat 1")]: 2, [pat.idOf("Ben 1")]: 1 });
      expect(mover.room.votesLeft).toBe(0);
    }
  );

  it.each(["the stand-in", "someone else"])(
    "a vote only the host heard, taken back by %s meanwhile, is gone when the host returns",
    async (who) => {
      const { pat, ana, ben } = await voting();
      const voter = who === "the stand-in" ? ana : ben;
      voter.vote("Ben 1");
      // It reaches her, and she is gone before she could say so.
      await pass(20);
      expect(pat.votes["Ben 1"]).toBe(1);
      pat.drop();
      await pass(14_000);
      expect(ana.votes["Ben 1"]).toBe(1);
      act(() => expect(voter.room.unvote(voter.idOf("Ben 1"))).toBe(true));
      await pass(3_000);
      pat.comeBack();
      await pass(8_000);
      for (const p of [pat, ana, ben]) {
        expect(p.votes).toEqual({ "Ana 1": 0, "Ben 1": 0, "Pat 1": 2 });
      }
      expect(voter.room.myVotes).toEqual({ [pat.idOf("Pat 1")]: 1 });
      expect(voter.room.votesLeft).toBe(2);
    }
  );

  it("a vote moved as the host goes, then taken back under the stand-in, doesn't return", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(1_000);
    act(() => expect(ben.room.unvote(ben.idOf("Pat 1"))).toBe(true));
    ben.vote("Ben 1");
    await pass(14_000);
    expectOneHost(ANA, ana, ben);
    act(() => expect(ben.room.unvote(ben.idOf("Ben 1"))).toBe(true));
    await pass(6_000);
    ana.vote("Ana 1");
    await pass(4_000);
    expect(ana.votes["Ben 1"]).toBe(0);
    expect(ben.room.myVotes).toEqual({});
    pat.comeBack();
    await pass(8_000);
    for (const p of [pat, ana, ben]) {
      expect(p.votes).toEqual({ "Ana 1": 1, "Ben 1": 0, "Pat 1": 1 });
    }
    expect(ben.room.myVotes).toEqual({});
    expect(ben.room.votesLeft).toBe(3);
  });

  it.each(["the stand-in", "someone else"])(
    "a take-back by %s that the host heard just before she went counts once",
    async (who) => {
      const { pat, ana, ben } = await voting();
      const voter = who === "the stand-in" ? ana : ben;
      act(() => expect(voter.room.unvote(voter.idOf("Pat 1"))).toBe(true));
      // It reaches her, and she is gone before she could say so.
      await pass(20);
      expect(pat.votes["Pat 1"]).toBe(1);
      pat.drop();
      await pass(14_000);
      expectOneHost(ANA, ana, ben);
      pat.comeBack();
      await pass(8_000);
      // The other one's vote is still there.
      for (const p of [pat, ana, ben]) expect(p.votes["Pat 1"]).toBe(1);
      expect(voter.room.myVotes).toEqual({});
      expect([ana.room.votesLeft, ben.room.votesLeft]).toEqual(voter === ana ? [3, 2] : [2, 3]);
    }
  );

  it.each(["the stand-in", "someone else"])(
    "a last vote only the host heard, moved by %s meanwhile, leaves them no vote to spare",
    async (who) => {
      const { pat, ana, ben } = await voting();
      const voter = who === "the stand-in" ? ana : ben;
      voter.vote("Ana 1");
      await pass(3_000);
      voter.vote("Ana 1");
      await pass(20);
      expect(pat.votes["Ana 1"]).toBe(2);
      pat.drop();
      await pass(1_000);
      act(() => expect(voter.room.unvote(voter.idOf("Ana 1"))).toBe(true));
      voter.vote("Ben 1");
      await pass(14_000);
      expectOneHost(ANA, ana, ben);
      pat.comeBack();
      await pass(8_000);
      for (const p of [pat, ana, ben]) {
        expect(p.votes).toEqual({ "Ana 1": 1, "Ben 1": 1, "Pat 1": 2 });
      }
      expect(Object.values(voter.room.myVotes)).toEqual([1, 1, 1]);
      expect(voter.room.votesLeft).toBe(0);
    }
  );

  it.each(["the stand-in", "someone else"])(
    "a vote %s took back stays so when the host is back only for a moment",
    async (who) => {
      const { pat, ana, ben } = await voting();
      const voter = who === "the stand-in" ? ana : ben;
      pat.drop();
      await pass(1_000);
      act(() => expect(voter.room.unvote(voter.idOf("Pat 1"))).toBe(true));
      await pass(2_000);
      pat.comeBack();
      // She has said how the room is, and doesn't hear what that missed.
      await pass(3_030);
      pat.drop();
      await pass(14_000);
      expectOneHost(ANA, ana, ben);
      voter.vote("Ana 1");
      voter.vote("Ana 1");
      voter.vote("Ana 1");
      await pass(4_000);
      if (voter === ana) expect(ana.votes).toEqual({ "Ana 1": 3, "Ben 1": 0, "Pat 1": 1 });
      pat.comeBack();
      await pass(8_000);
      const votes = { "Ana 1": voter === ana ? 3 : 2, "Ben 1": 0, "Pat 1": 1 };
      for (const p of [pat, ana, ben]) expect(p.votes).toEqual(votes);
      expect(voter.room.votesLeft).toBe(3 - votes["Ana 1"]);
    }
  );

  it("nobody casts a vote more than they have while the host's count is on its way", async () => {
    const { pat, ana } = await voting();
    ana.vote("Ana 1");
    await pass(20);
    ana.vote("Ana 1");
    // The count that comes now has the second vote, and not yet the third.
    await pass(100);
    act(() => expect(ana.room.vote(ana.idOf("Ben 1"))).toBe(false));
    await pass(4_000);
    expect(pat.votes).toEqual({ "Ana 1": 2, "Ben 1": 0, "Pat 1": 2 });
    expect(ana.room.myVotes).toEqual({ [ana.idOf("Pat 1")]: 1, [ana.idOf("Ana 1")]: 2 });
    expect(ana.room.votesLeft).toBe(0);
    // One taken back can be cast again.
    act(() => expect(ana.room.unvote(ana.idOf("Pat 1"))).toBe(true));
    act(() => expect(ana.room.vote(ana.idOf("Ben 1"))).toBe(true));
    await pass(4_000);
    expect(pat.votes).toEqual({ "Ana 1": 2, "Ben 1": 1, "Pat 1": 1 });
  });

  it("a vote handed over by someone who can't tell whose it is counts once", async () => {
    const { pat, ana, ben } = await voting();
    const cam = join(CAM);
    await pass(3_000);
    pat.drop();
    await pass(14_000);
    expectOneHost(ANA, ana, ben, cam);
    cam.vote("Ana 1");
    cam.vote("Ben 1");
    await pass(3_000);
    act(() => expect(cam.room.unvote(cam.idOf("Ana 1"))).toBe(true));
    await pass(3_000);
    // The stand-in goes, and the next in line hands over what the room showed.
    ana.drop();
    await pass(1_000);
    pat.comeBack();
    await pass(8_000);
    expectOneHost(PAT, pat, ben, cam);
    for (const p of [pat, ben, cam]) {
      expect(p.votes).toEqual({ "Ana 1": 0, "Ben 1": 1, "Pat 1": 2 });
    }
    expect(cam.room.votesLeft).toBe(2);
  });

  it("a vote cast while the host was away counts, whatever is moved as she comes back", async () => {
    const { pat, ana } = await voting();
    const takeBack = (t: string) => act(() => expect(ana.room.unvote(ana.idOf(t))).toBe(true));
    ana.vote("Ana 1");
    await pass(3_000);
    // Her screen is still catching up with a vote taken back when the host goes.
    takeBack("Ana 1");
    await pass(1_000);
    ana.vote("Ana 1");
    await pass(1_000);
    pat.drop();
    await pass(1_000);
    ana.vote("Ben 1");
    await pass(4_000);
    pat.comeBack();
    await pass(3_100);
    takeBack("Ana 1");
    await pass(100);
    ana.vote("Ana 1");
    await pass(8_000);
    for (const p of [pat, ana]) {
      expect(p.votes).toEqual({ "Ana 1": 1, "Ben 1": 1, "Pat 1": 2 });
    }
    expect(ana.room.votesLeft).toBe(0);
  });

  it("votes moved over and over as the host comes and goes are each where they were put", async () => {
    const { pat, ana } = await voting();
    act(() => expect(ana.room.unvote(ana.idOf("Pat 1"))).toBe(true));
    for (const t of ["Ben 1", "Ana 1", "Ben 1"]) {
      await pass(1_000);
      ana.vote(t);
    }
    await pass(3_000);
    const takeBack = (t: string) => act(() => expect(ana.room.unvote(ana.idOf(t))).toBe(true));
    pat.drop();
    await pass(40);
    takeBack("Ben 1");
    ana.vote("Ana 1");
    await pass(3_000);
    takeBack("Ana 1");
    await pass(1_200);
    pat.comeBack();
    await pass(40);
    takeBack("Ben 1");
    await pass(20);
    ana.vote("Ana 1");
    // She says what she has, and is gone before she can answer what comes back.
    await pass(3_000);
    ana.vote("Ana 1");
    await pass(20);
    pat.drop();
    await pass(14_000);
    expect(ana.room.isHost).toBe(true);
    expect(ana.votes).toEqual({ "Ana 1": 3, "Ben 1": 0, "Pat 1": 1 });
    pat.comeBack();
    await pass(8_000);
    for (const p of [pat, ana]) {
      expect(p.votes).toEqual({ "Ana 1": 3, "Ben 1": 0, "Pat 1": 1 });
    }
    expect(ana.room.votesLeft).toBe(0);
  });

  it("everyone's votes count once under a host whose page was loaded again", async () => {
    const { pat, ana, ben } = await voting();
    pat.unmount();
    await pass(2_000);
    const again = join(PAT);
    await pass(25_000);
    expectOneHost(ANA, ana, ben, again);
    ben.vote("Ana 1");
    ben.vote("Ben 1");
    await pass(3_000);
    act(() => expect(ben.room.unvote(ben.idOf("Ana 1"))).toBe(true));
    await pass(3_000);
    const votes = { "Ana 1": 0, "Ben 1": 1, "Pat 1": 2 };
    expect(ana.votes).toEqual(votes);
    // Ben's phone sleeps for a moment, so she is next in line, and Ana leaves.
    ben.drop();
    await pass(1_000);
    ben.comeBack();
    await pass(4_000);
    ana.drop();
    await pass(16_000);
    expectOneHost(PAT, again, ben);
    await pass(3_000);
    for (const p of [again, ben]) expect(p.votes).toEqual(votes);
    expect(ben.room.votesLeft).toBe(1);
  });

  it("a vote cast while one's own connection is down reaches the stand-in", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    ben.drop();
    ben.vote("Ana 1");
    await pass(4_000);
    ben.comeBack();
    await pass(4_000);
    const votes = { "Ana 1": 1, "Ben 1": 0, "Pat 1": 2 };
    for (const p of [ana, ben]) expect(p.votes).toEqual(votes);
    expect(ben.room.votesLeft).toBe(1);
  });

  it("votes of someone whose phone sleeps while the host changes count once, and stay theirs", async () => {
    const { pat, ana, ben } = await voting();
    ben.drop();
    await pass(1_000);
    // The room hears from the host while he is out.
    ana.vote("Ben 1");
    await pass(3_000);
    pat.drop();
    await pass(14_000);
    ben.comeBack();
    await pass(4_000);
    const votes = { "Ana 1": 0, "Ben 1": 1, "Pat 1": 2 };
    expectOneHost(ANA, ana, ben);
    for (const p of [ana, ben]) expect(p.votes).toEqual(votes);
    expect(ben.room.votesLeft).toBe(2);

    // Asleep again as the room goes back to her.
    pat.comeBack();
    await pass(400);
    ben.drop();
    await pass(12_000);
    ben.comeBack();
    await pass(6_000);
    expectOneHost(PAT, pat, ana, ben);
    for (const p of [pat, ana, ben]) expect(p.votes).toEqual(votes);
    expect(ben.room.votesLeft).toBe(2);
    act(() => expect(ben.room.unvote(ben.idOf("Pat 1"))).toBe(true));
    await pass(3_000);
    expect(pat.votes).toEqual({ ...votes, "Pat 1": 1 });
    expect(ben.room.votesLeft).toBe(3);
  });

  it("votes cast as the stand-in goes count under the next one, their own too", async () => {
    const { pat, ana, ben } = await voting();
    const cam = join(CAM);
    await pass(3_000);
    cam.vote("Pat 1");
    pat.drop();
    await pass(14_000);
    expectOneHost(ANA, ana, ben, cam);
    ana.drop();
    ben.vote("Ana 1");
    cam.vote("Ana 1");
    await pass(14_000);
    expectOneHost(BEN, ben, cam);
    for (const p of [ben, cam]) {
      expect(p.votes).toEqual({ "Ana 1": 2, "Ben 1": 0, "Pat 1": 3 });
      expect(p.room.votesLeft).toBe(1);
    }
  });

  it("a vote cast as the room changes hands counts once", async () => {
    const { pat, ana, ben } = await voting();
    pat.drop();
    await pass(14_000);
    act(() => ana.room.setPhase("write"));
    await pass(1_000);
    act(() => ana.room.setPhase("vote"));
    await pass(1_000);
    pat.comeBack();
    // Both of them hear it: the stand-in still hosts, and the host listens again.
    ben.vote("Ana 1");
    await pass(4_000);
    expect(pat.votes).toEqual({ "Ana 1": 1, "Ben 1": 0, "Pat 1": 2 });
    expect(ben.room.votesLeft).toBe(1);
    expectOneHost(PAT, pat, ana, ben);
  });
});
