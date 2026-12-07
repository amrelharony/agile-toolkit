import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import type { HostKeyPair } from "@/lib/realtime/vote-room/crypto";
import {
  QUIZ_ROOM_EVENTS,
  QUIZ_ROOM_LIMITS,
  padQuizAnswer,
  quizAnswerAad,
  quizAnswerCiphertextChars,
  quizControlInput,
  quizStateInput,
  type QuizStateBody,
} from "@/lib/realtime/quiz-room/protocol";
import { ROOM_TIMER_EVENT } from "@/lib/realtime/room-timer";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { fakeRealtime, type FakeChannel, type FakeMember } from "./fake-realtime";
import { CODE, NOW, fakeVoteCrypto, type FakeVoteCrypto } from "./vote-room-fixtures";
import { multi, single, truefalse } from "../quiz/fixtures";

/**
 * The quiz-room hook (and the host's panel) on a fake Realtime channel and
 * a fake VoteCrypto: the host starts a snapshot of the game, takes sealed
 * answers at one size and acknowledges them by id, closes and reveals a
 * timed question by itself, and ends with the signed end; a participant
 * locks an answer in, keeps it through a refresh, re-sends an unconfirmed
 * one, works out how it did, and hears when its id was taken. No
 * room-extras timer is ever sent: the question's timer rides in the state.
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
vi.mock("@/lib/celebrate/chime", () => ({ timesUp: vi.fn(), overtimeText: () => "" }));

import { useQuizRoom } from "@/lib/realtime/quiz-room/use-quiz-room";
import { QuizRoomHost } from "@/components/collab/quiz-room/quiz-room-host";
import { liveQuiz } from "@/lib/quiz/live";

const HOST: FakeMember = {
  id: "host_00000000000",
  name: "Hana Ito",
  joinedAt: "2026-10-26T09:00:00Z",
};
const A: FakeMember = { id: "alice_0000000000", name: "Alex Ng", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bo Li", joinedAt: "2026-10-26T09:02:00Z" };
const ident = (m: FakeMember) => ({ id: m.id, name: m.name });
const SECRET_A = "secretA_0123456789abc";
const SECRET_B = "secretB_0123456789abc";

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

beforeAll(() => import("@/components/collab/quiz-room/host-quiz-room"));

type State = QuizStateBody & { sig: string };
const states = (ch: FakeChannel) => ch.sent(QUIZ_ROOM_EVENTS.state) as State[];

async function deliver(ch: FakeChannel, event: string, payload: unknown) {
  act(() => ch.deliver(event, payload));
  await flush();
}

let iidN = 0;
async function answerFrom(
  crypto: FakeVoteCrypto,
  s: State,
  by: string,
  pick: number[],
  secret = by === A.id ? SECRET_A : SECRET_B
) {
  const iid = `iid_${String(++iidN).padStart(8, "0")}`;
  const plain = padQuizAnswer({ t: "answer", q: s.question!.id, pick }, secret)!;
  const sealed = await crypto.seal(s.keys.ecdh, quizAnswerAad(by, iid), plain);
  return { v: 1, by, iid, ...sealed };
}

function aGame(seconds = 20): QuizGame {
  return gameFromQuestions([single, truefalse, multi], {
    id: "tool-game",
    title: "Scrum basics",
    defaultSeconds: seconds,
  })!;
}

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  // The speed switch (Radix) measures itself with ResizeObserver, absent in jsdom.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  fakeRealtime.reset();
  toastMock.error.mockClear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function startHost() {
  const crypto = fakeVoteCrypto();
  const view = renderHook(() =>
    useQuizRoom({
      role: "host",
      tool: "quiz",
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

describe("useQuizRoom: host", () => {
  it("starts a snapshot of the game, takes sealed answers, and acknowledges them", async () => {
    const { ch, crypto, result } = await startHost();
    expect(ch.name).toBe(`visitor:quiz:${CODE}`);
    const lobby = states(ch).at(-1)!;
    expect(lobby).toMatchObject({ phase: "lobby", game: null, here: 2 });

    const game = aGame();
    let ok = false;
    act(() => {
      ok = result.current.start(game);
    });
    expect(ok).toBe(true);
    // Later changes to the tool's game don't reach the room.
    game.questions[0].prompt = "Changed after the start?";
    await tick(500);
    const s = states(ch).at(-1)!;
    expect(s).toMatchObject({ phase: "question", question: { n: 1, of: 3 }, answered: 0 });
    expect(s.question!.prompt).toBe(single.prompt);
    expect(s.timer).toMatchObject({ totalSeconds: 20 });
    const { sig, ...unsigned } = s;
    expect(await crypto.verify(s.keys.sig, quizStateInput(unsigned as QuizStateBody), sig)).toBe(
      true
    );

    const env = await answerFrom(crypto, s, A.id, [0]);
    expect(env.ct).toHaveLength(quizAnswerCiphertextChars());
    // An answer of another size never reaches decryption.
    const opens = crypto.calls.open;
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, { ...env, ct: `${env.ct}AAAA` });
    expect(crypto.calls.open).toBe(opens);
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, env);
    await tick(500);
    const after = states(ch).at(-1)!;
    expect(after.acks).toContain(env.iid);
    expect(after.answered).toBe(1);
    expect(JSON.stringify(after)).not.toContain(A.id);
    expect(result.current.answeredIds).toEqual(new Set([A.id]));
    // A resend is applied once, and acknowledged again.
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, env);
    await tick(500);
    expect(states(ch).at(-1)!.answered).toBe(1);
  });

  it("closes and reveals a timed question once its time and the grace are up", async () => {
    const { ch, crypto, result } = await startHost();
    act(() => {
      result.current.start(aGame(10));
    });
    await tick(500);
    const s = states(ch).at(-1)!;
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, await answerFrom(crypto, s, A.id, [0]));
    await tick(10_000);
    expect(result.current.screen!.phase).toBe("question");
    await tick(QUIZ_ROOM_LIMITS.graceMs + 50);
    await tick(500);
    const revealed = states(ch).at(-1)!;
    expect(revealed.phase).toBe("reveal");
    expect(revealed.timer).toBeNull();
    expect(revealed.reveal).toMatchObject({ answered: 1 });
    // Game over: the board shows at the end, with names and points.
    const finishedAt = new Date(Date.now()).toISOString();
    act(() => {
      result.current.finish();
    });
    await tick(500);
    const done = states(ch).at(-1)!;
    expect(done.phase).toBe("done");
    expect(done.board?.map((r) => r.name)).toEqual(["Alex Ng"]);
    // Saved a while later, the result still carries when the game ended.
    await tick(60_000);
    const saved = result.current.result()!;
    expect(saved.closedAt).toBe(finishedAt);
    expect(saved.questions[0]).toMatchObject({ answered: 1 });
    expect(JSON.stringify(saved)).not.toContain(A.id);
    expect(JSON.stringify(saved)).not.toContain("Alex");
  });

  it("refuses an answer under an id tied to another tab, and removes a kicked player's row", async () => {
    const { ch, crypto, result } = await startHost();
    act(() => {
      result.current.start(aGame());
    });
    await tick(500);
    const s = states(ch).at(-1)!;
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, await answerFrom(crypto, s, A.id, [0]));
    const grab = await answerFrom(crypto, s, A.id, [1], SECRET_B);
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, grab);
    await tick(500);
    expect(states(ch).at(-1)!.nacks).toEqual([{ iid: grab.iid, why: "not-yours" }]);
    expect(result.current.impersonated).toBe(true);
    act(() => result.current.kick(A.id));
    await tick(500);
    expect(states(ch).at(-1)!.answered).toBe(0);
    expect(ch.sent(QUIZ_ROOM_EVENTS.kick)).toHaveLength(1);
  });

  it("ends the room with the signed end", async () => {
    const { ch, crypto, result } = await startHost();
    act(() => result.current.end());
    await flush();
    const [end] = ch.sent(QUIZ_ROOM_EVENTS.end) as {
      v: 1;
      by: string;
      reason: "host";
      sig: string;
    }[];
    const { sig, ...body } = end;
    expect(body).toEqual({ v: 1, by: HOST.id, reason: "host" });
    const s = states(ch).at(-1)!;
    expect(await crypto.verify(s.keys.sig, quizControlInput(QUIZ_ROOM_EVENTS.end, body), sig)).toBe(
      true
    );
    expect(result.current.status).toBe("ended");
  });
});

describe("useQuizRoom: participant", () => {
  let crypto: FakeVoteCrypto;
  let keys: HostKeyPair;
  let seq = 0;

  beforeEach(async () => {
    crypto = fakeVoteCrypto();
    keys = await crypto.createHostKeys();
    seq = 0;
  });

  async function hostState(over: Partial<QuizStateBody> = {}) {
    const body: QuizStateBody = {
      v: 1,
      by: HOST.id,
      seq: ++seq,
      tool: "quiz",
      endsAt: Date.now() + 3 * 3_600_000,
      keys: keys.publicKeys,
      at: Date.now(),
      game: { id: "game_0000001", title: "Scrum basics", of: 2, speed: false, board: "end" },
      phase: "question",
      question: {
        id: "q_0000000001",
        n: 1,
        of: 2,
        kind: "single",
        prompt: "Who orders the Product Backlog?",
        options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
      },
      timer: null,
      here: 2,
      answered: 0,
      reveal: null,
      board: null,
      acks: [],
      nacks: [],
      ...over,
    };
    const sig = await crypto.sign(keys, quizStateInput(body));
    return JSON.parse(JSON.stringify({ ...body, sig }));
  }

  function join(member: FakeMember = A) {
    return renderHook(() =>
      useQuizRoom({
        role: "participant",
        tool: "quiz",
        code: CODE,
        identity: ident(member),
        hostFingerprint: keys.fingerprint,
        crypto,
      })
    );
  }

  async function connect() {
    const ch = fakeRealtime.last();
    act(() => {
      ch.connect();
      ch.setPresence([HOST, A]);
    });
    await flush();
    return ch;
  }

  it("locks an answer in, sealed at one size, and knows how it did once the answer shows", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    expect(result.current.status).toBe("live");
    expect(result.current.screen!.question!.prompt).toBe("Who orders the Product Backlog?");
    let res = "";
    await act(async () => {
      res = await result.current.send([9]);
    });
    expect(res).toBe("bad-answer");
    await act(async () => {
      res = await result.current.send([0]);
    });
    expect(res).toBe("sent");
    const [env] = ch.sent(QUIZ_ROOM_EVENTS.answer) as { ct: string; iid: string }[];
    expect(env.ct).toHaveLength(quizAnswerCiphertextChars());
    expect(result.current.mine).toEqual({ pick: [0], status: "sending" });
    await act(async () => {
      res = await result.current.send([1]);
    });
    expect(res).toBe("already");
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState({ acks: [env.iid], answered: 1 }));
    expect(result.current.mine).toEqual({ pick: [0], status: "locked" });
    await deliver(
      ch,
      QUIZ_ROOM_EVENTS.state,
      await hostState({
        phase: "reveal",
        answered: 1,
        reveal: { correct: [0], counts: [1, 0, 0], answered: 1, right: 1 },
      })
    );
    expect(result.current.myResult).toEqual({ right: true, fraction: 1, points: 1000 });
  });

  it("keeps a locked answer through a refresh, and sends an unconfirmed one again once", async () => {
    const first = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await first.result.current.send([2]);
    });
    expect(ch.sent(QUIZ_ROOM_EVENTS.answer)).toHaveLength(1);
    first.unmount();

    // The same tab after a refresh: the same id, the same session storage.
    const again = join();
    const ch2 = await connect();
    await deliver(ch2, QUIZ_ROOM_EVENTS.state, await hostState());
    expect(again.result.current.mine).toEqual({ pick: [2], status: "sending" });
    const resent = ch2.sent(QUIZ_ROOM_EVENTS.answer) as { iid: string }[];
    expect(resent).toHaveLength(1);
    // The host had it from before: it stands.
    await deliver(
      ch2,
      QUIZ_ROOM_EVENTS.state,
      await hostState({ nacks: [{ iid: resent[0].iid, why: "already" }] })
    );
    expect(again.result.current.mine).toEqual({ pick: [2], status: "locked" });
    await deliver(ch2, QUIZ_ROOM_EVENTS.state, await hostState({ answered: 1 }));
    expect(ch2.sent(QUIZ_ROOM_EVENTS.answer)).toHaveLength(1);
  });

  it("shows nothing as locked in until the answer is sealed, and keeps nothing when sealing fails", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    let fail: (e: Error) => void = () => {};
    crypto.seal = vi.fn(
      () =>
        new Promise<{ epk: string; iv: string; ct: string }>((_, reject) => {
          fail = reject;
        })
    );
    let res = "";
    let sending: Promise<void> = Promise.resolve();
    act(() => {
      sending = result.current.send([1]).then((r) => {
        res = r;
      });
    });
    await flush();
    // Still sealing: the form keeps its place, and a second send is refused.
    expect(result.current.mine).toBeNull();
    let second = "";
    await act(async () => {
      second = await result.current.send([2]);
    });
    expect(second).toBe("already");
    await act(async () => {
      fail(new Error("WebCrypto failed"));
      await sending;
    });
    expect(res).toBe("failed");
    expect(result.current.mine).toBeNull();
    expect(ch.sent(QUIZ_ROOM_EVENTS.answer)).toHaveLength(0);
    expect(
      window.sessionStorage.getItem(`agile-toolkit:quiz-room:picks:${CODE}:${A.id}`)
    ).toBeNull();
  });

  it("opens a kept pick again, and says so, when it can't be sent again after a refresh", async () => {
    const first = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await first.result.current.send([2]);
    });
    first.unmount();
    crypto.seal = vi.fn(async () => {
      throw new Error("WebCrypto failed");
    });
    const again = join();
    const ch2 = await connect();
    await deliver(ch2, QUIZ_ROOM_EVENTS.state, await hostState());
    expect(again.result.current.mine).toBeNull();
    expect(again.result.current.unconfirmed).toBe(true);
    expect(ch2.sent(QUIZ_ROOM_EVENTS.answer)).toHaveLength(0);
  });

  it("re-sends an unacknowledged answer, then says it wasn't confirmed and opens the pick again", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.send([1]);
    });
    await tick(2_000);
    await tick(4_000);
    await tick(8_000);
    const sent = ch.sent(QUIZ_ROOM_EVENTS.answer) as { iid: string; ct: string }[];
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map((e) => e.iid)).size).toBe(1);
    expect(result.current.unconfirmed).toBe(true);
    expect(result.current.mine).toBeNull();
  });

  it("hears that its id was taken, and that a late answer didn't count", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.send([1]);
    });
    const [env] = ch.sent(QUIZ_ROOM_EVENTS.answer) as { iid: string }[];
    await deliver(
      ch,
      QUIZ_ROOM_EVENTS.state,
      await hostState({ nacks: [{ iid: env.iid, why: "not-yours" }] })
    );
    expect(result.current.impersonated).toBe(true);
    expect(result.current.lastRefusal).toBe("not-yours");
    expect(result.current.mine).toBeNull();
  });

  const picksKey = `agile-toolkit:quiz-room:picks:${CODE}:${A.id}`;
  const secretKey = `agile-toolkit:quiz-room:secret:${CODE}:${A.id}`;

  it("forgets its picks and its secret once the host ends the room", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.send([0]);
    });
    expect(window.sessionStorage.getItem(picksKey)).toContain("q_0000000001");
    expect(window.sessionStorage.getItem(secretKey)).not.toBeNull();
    const body = { v: 1 as const, by: HOST.id, reason: "host" as const };
    const sig = await crypto.sign(keys, quizControlInput(QUIZ_ROOM_EVENTS.end, body));
    await deliver(ch, QUIZ_ROOM_EVENTS.end, { ...body, sig });
    expect(result.current.status).toBe("ended");
    expect(window.sessionStorage.getItem(picksKey)).toBeNull();
    expect(window.sessionStorage.getItem(secretKey)).toBeNull();
  });

  it("forgets its picks on leaving, keeping the secret so a rejoin is the same player", async () => {
    const { result } = join();
    const ch = await connect();
    await deliver(ch, QUIZ_ROOM_EVENTS.state, await hostState());
    await act(async () => {
      await result.current.send([0]);
    });
    const secret = window.sessionStorage.getItem(secretKey);
    expect(secret).not.toBeNull();
    act(() => result.current.leave());
    expect(window.sessionStorage.getItem(picksKey)).toBeNull();
    expect(window.sessionStorage.getItem(secretKey)).toBe(secret);
    expect(result.current.mine).toBeNull();
  });

  it("anchors the question's timer on this device's clock", async () => {
    const { result } = join();
    const ch = await connect();
    const sentAt = Date.now() - 5_000; // the host's clock runs 5 s behind
    await deliver(
      ch,
      QUIZ_ROOM_EVENTS.state,
      await hostState({
        at: sentAt,
        timer: {
          endsAt: sentAt + 20_000,
          pausedSeconds: 20,
          totalSeconds: 20,
          label: "",
          autoReveal: true,
        },
      })
    );
    expect(result.current.screen!.timer!.endsAt).toBe(Date.now() + 20_000);
  });
});

describe("QuizRoomHost", () => {
  it("opens a room, starts the game, registers Amr's controls, and sends no room-extras timer", async () => {
    const crypto = fakeVoteCrypto();
    const onSave = vi.fn(() => undefined);
    const onLiveChange = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <QuizRoomHost
          tool="quiz"
          toolName="Quiz"
          game={aGame(0)}
          onSave={onSave}
          onLiveChange={onLiveChange}
          crypto={crypto}
        />
      </LiveAnnouncerProvider>
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Run a live quiz" }));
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
    act(() => ch.connect());
    await flush();
    const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
    act(() => ch.setPresence([{ ...HOST, id: hostId }, A]));
    await flush();
    await tick(600);
    expect(onLiveChange).toHaveBeenLastCalledWith({ unsaved: false });
    expect(liveQuiz()?.status()).toMatchObject({ phase: "lobby", question: 0 });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
    });
    await tick(500);
    const s = states(ch).at(-1)!;
    expect(s).toMatchObject({ phase: "question", timer: null });
    await deliver(ch, QUIZ_ROOM_EVENTS.answer, await answerFrom(crypto, s, A.id, [0]));
    await tick(500);
    expect(liveQuiz()?.status()).toMatchObject({ phase: "question", question: 1, answered: 1 });
    expect(JSON.stringify(liveQuiz()?.status())).not.toContain("Alex");
    expect(liveQuiz()?.next()).toBe("Reveal this question's answer first, or skip it.");
    await act(async () => {
      expect(liveQuiz()?.reveal()).toBeNull();
    });
    await tick(500);
    expect(states(ch).at(-1)!.phase).toBe("reveal");
    expect(liveQuiz()?.openBoard()).toBe("This quiz shows its leaderboard only at the end.");
    // No countdown of the room-extras kind is ever sent: the quiz carries its own.
    expect(ch.sent(ROOM_TIMER_EVENT)).toEqual([]);
  });

  it("says when the open room has ended, before Close, and when its ended panel goes", async () => {
    const onLiveChange = vi.fn();
    const onRoomEndedChange = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <QuizRoomHost
          tool="quiz"
          toolName="Quiz"
          game={aGame(0)}
          onLiveChange={onLiveChange}
          onRoomEndedChange={onRoomEndedChange}
          crypto={fakeVoteCrypto()}
        />
      </LiveAnnouncerProvider>
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Run a live quiz" }));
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
    act(() => ch.connect());
    await flush();
    const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
    act(() => ch.setPresence([{ ...HOST, id: hostId }, A]));
    await flush();
    await tick(600);
    expect(onLiveChange).toHaveBeenLastCalledWith({ unsaved: false });
    // Open and live: nothing has ended.
    expect(onRoomEndedChange).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End room" }));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "End room" }));
    });
    await tick(500);
    // Ended, with its panel still showing: the room is still reported, and has ended.
    expect(onRoomEndedChange.mock.calls).toEqual([[true]]);
    expect(onLiveChange).not.toHaveBeenLastCalledWith(null);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
    });
    await flush();
    expect(onRoomEndedChange.mock.calls).toEqual([[true], [false]]);
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
  });
});
