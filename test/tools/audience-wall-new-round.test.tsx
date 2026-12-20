/**
 * New round, then the setup form: the last round stays open on the room's
 * phones while the host writes the next prompt, and keeps taking posts.
 * New round asks (or not) when it is pressed, for what the round held
 * then; Open the wall asks again if anything came in since, rather than
 * clear a post nobody saw (FLOW-05). Nothing new since: no second question.
 *
 * Real path: LiveWall -> WallRoomHost -> HostWallRoom -> useWallRoom ->
 * host.ts; Save round -> the real saveWallRound and store. Only the realtime
 * channel and the crypto are doubles. A guest's post is a real sealed
 * intent naming the last round.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import {
  WALL_ROOM_EVENTS,
  intentAad,
  lockOf,
  padIntent,
  type WallIntent,
  type WallStateBody,
} from "@/lib/realtime/wall-room/protocol";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { NOW, fakeVoteCrypto, type FakeVoteCrypto } from "../realtime/vote-room-fixtures";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
const history = vi.hoisted(() => ({ log: vi.fn() }));

vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: history.log }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: vi.fn() }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => true, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));

import { LiveWall } from "@/app/(tools)/audience-wall/live-wall";
import { WALL_KIND_SETUP } from "@/app/(tools)/audience-wall/kinds";
import { saveWallRound } from "@/app/(tools)/audience-wall/save";
import { useAudienceWallStore } from "@/lib/audience-wall/store";
import type { WallKind } from "@/lib/audience-wall/model";

const A: FakeMember = { id: "alice_0000000000", name: "Alex", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bo", joinedAt: "2026-10-26T09:02:00Z" };
type State = WallStateBody & { sig: string };
const states = (ch: FakeChannel) => ch.sent(WALL_ROOM_EVENTS.state) as State[];
const walls = () => useAudienceWallStore.getState().sessions;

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
/** The open room loads only once it opens (next/dynamic): wait for it in real time. */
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
beforeAll(() => import("@/components/collab/wall-room/host-wall-room"));

let iidN = 0;
async function send(ch: FakeChannel, crypto: FakeVoteCrypto, by: string, intent: WallIntent) {
  const s = states(ch).at(-1)!;
  const iid = `iidn_${String(++iidN).padStart(7, "0")}`;
  const sealed = await crypto.seal(s.keys.ecdh, intentAad(by, iid), padIntent(intent)!);
  act(() => ch.deliver(WALL_ROOM_EVENTS.intent, { v: 1, by, iid, ...sealed }));
  await flush();
  await tick(600);
}
const post = (r: string, pid: string, text: string, key: string): WallIntent => ({
  t: "post",
  r,
  pid,
  text,
  lock: lockOf(key),
});

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

beforeEach(() => {
  toastSpy.mockReset();
  history.log.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  useAudienceWallStore.setState({ sessions: [] });
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  fakeRealtime.reset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** A wall of `kind` opened by Hana, with Alex and Bo in the room, saving with the tool's real save. */
async function openWall(kind: WallKind) {
  const crypto = fakeVoteCrypto();
  const onSave = vi.fn((r: Parameters<typeof saveWallRound>[0]) =>
    saveWallRound(r, kind, { log: vi.fn() })
  );
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <LiveWall kind={kind} onSave={onSave} crypto={crypto} />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await flush();
  await click(WALL_KIND_SETUP[kind].startLabel);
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
  act(() =>
    ch.setPresence([{ id: hostId, name: "Hana Ito", joinedAt: "2026-10-26T09:00:00Z" }, A, B])
  );
  await flush();
  await tick(600);
  await click("Open the wall");
  await tick(600);
  const round = states(ch).at(-1)!.round!.id;
  return { ch, crypto, onSave, round };
}

const newRound = () => screen.queryByRole("dialog", { name: "Start a new round?" });

/** Write the next prompt and press Open the wall. */
async function openNext(prompt: string) {
  fireEvent.change(screen.getByLabelText(/Prompt/), { target: { value: prompt } });
  await click("Open the wall");
  await tick(600);
}

async function answer(dialog: HTMLElement, name: "Cancel" | "New round") {
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name }));
  });
  await tick(600);
}

describe("a post that comes in while the host writes the next prompt", () => {
  it("on an empty live wall: Open the wall asks, Cancel keeps it and the draft, New round clears it", async () => {
    const { ch, crypto, round } = await openWall("questions");
    await click("New round");
    expect(newRound()).toBeNull(); // nothing to lose yet
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_l0000001", "Late question", "keyB_0123456789abcdef")
    );
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1, open: true });
    // The setup form says the last round still takes posts, and how many.
    expect(
      screen.getByText("The last round still takes posts until you open the wall: 1 post so far.")
    ).toBeInTheDocument();

    await openNext("Next topic?");
    let dialog = newRound()!;
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveTextContent(
      "The last round changed while you wrote this prompt, and it isn't saved as it stands."
    );
    await answer(dialog, "Cancel");
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1 });
    expect(screen.getByLabelText(/Prompt/)).toHaveValue("Next topic?");

    await click("Open the wall");
    dialog = newRound()!;
    await answer(dialog, "New round");
    const now = states(ch).at(-1)!.round!;
    expect(now.id).not.toBe(round);
    expect(now).toMatchObject({ prompt: "Next topic?", count: 0 });
  });

  it("on a saved wall: a straggler's post is asked about, and can be saved from the wall first", async () => {
    const { ch, crypto, round } = await openWall("questions");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_s0000001", "First question", "keyA_0123456789abcdef")
    );
    await click("Save round");
    expect(walls()).toHaveLength(1);
    await click("New round");
    expect(newRound()).toBeNull(); // saved: straight to setup
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_s0000002", "Straggler question", "keyB_0123456789abcdef")
    );

    await openNext("Next topic?");
    await answer(newRound()!, "Cancel");
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 2 });
    await click("Back to the wall");
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(
      walls()[0]
        .posts.map((p) => p.text)
        .sort()
    ).toEqual(["First question", "Straggler question"]);

    // Saved as it stands, and nothing new since: no question at all.
    await click("New round");
    expect(newRound()).toBeNull();
    await openNext("Next topic?");
    expect(newRound()).toBeNull();
    expect(states(ch).at(-1)!.round).toMatchObject({ prompt: "Next topic?", count: 0 });
  });

  it("on a hidden wall: clearing it at 0 posts doesn't cover a post that came after", async () => {
    const { ch, crypto, round } = await openWall("answers"); // hidden until reveal
    await click("New round");
    await answer(newRound()!, "New round"); // hidden rounds always ask
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_l0000002", "A late answer", "keyB_0123456789abcdef")
    );
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1, posts: null });

    await openNext("Next prompt?");
    const dialog = newRound()!;
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveTextContent(
      "Posts came in on the last round while you wrote this prompt, and they haven't been revealed."
    );
    // No post text on the host's page before Reveal, the question included.
    expect(dialog).not.toHaveTextContent("A late answer");
    await answer(dialog, "New round");
    expect(states(ch).at(-1)!.round).toMatchObject({ prompt: "Next prompt?", count: 0 });
  });

  it("on a hidden wall: a post taken back after New round isn't asked about again", async () => {
    const { ch, crypto, round } = await openWall("answers"); // hidden until reveal
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_t0000001", "First answer", "keyA_0123456789abcdef")
    );
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_t0000002", "Second answer", "keyB_0123456789abcdef")
    );
    await click("New round");
    await answer(newRound()!, "New round"); // agreed to clear 2 hidden posts
    await send(ch, crypto, B.id, {
      t: "withdraw",
      r: round,
      pid: "pid_t0000002",
      key: "keyB_0123456789abcdef",
    });
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1, posts: null });

    // Less to clear than the host agreed to, and nothing came in: no question.
    await openNext("Next prompt?");
    expect(newRound()).toBeNull();
    expect(states(ch).at(-1)!.round).toMatchObject({ prompt: "Next prompt?", count: 0 });
  });

  it("on a saved wall: a post taken back while the host writes is asked about as a change", async () => {
    const { ch, crypto, round } = await openWall("questions");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_v0000001", "First question", "keyA_0123456789abcdef")
    );
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_v0000002", "Second question", "keyB_0123456789abcdef")
    );
    await click("Save round");
    await click("New round");
    expect(newRound()).toBeNull(); // saved: straight to setup
    await send(ch, crypto, B.id, {
      t: "withdraw",
      r: round,
      pid: "pid_v0000002",
      key: "keyB_0123456789abcdef",
    });
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1 });

    // Not saved as it stands any more, but nothing came in: the question says so.
    await openNext("Next topic?");
    const dialog = newRound()!;
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveTextContent(
      "The last round changed while you wrote this prompt, and it isn't saved as it stands."
    );
    expect(dialog).not.toHaveTextContent(/came in/);
  });

  it("on a saved wall whose save is undone while the host writes: Open the wall asks", async () => {
    const { ch, crypto, round } = await openWall("questions");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_u0000001", "Who owns onboarding?", "keyA_0123456789abcdef")
    );
    await click("Save round");
    expect(walls()).toHaveLength(1);
    await click("New round");
    expect(newRound()).toBeNull(); // saved: straight to setup
    // The save toast's Undo, with the setup form up: the round is unsaved again.
    const saves = toastSpy.mock.calls.filter((c) => c[0] === "Saved the round");
    act(() => (saves.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
    await flush();
    expect(walls()).toHaveLength(0);

    await openNext("Next topic?");
    const dialog = newRound()!;
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveTextContent(
      "The last round's save was undone while you wrote this prompt, so its posts aren't saved."
    );
    await answer(dialog, "Cancel");
    expect(states(ch).at(-1)!.round).toMatchObject({ id: round, count: 1 });
    await click("Back to the wall");
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
  });

  it("asks once when nothing came in since New round was confirmed", async () => {
    const { ch, crypto, round } = await openWall("questions");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_c0000001", "Who owns onboarding?", "keyA_0123456789abcdef")
    );
    await click("New round");
    await answer(newRound()!, "New round");
    await openNext("Next topic?");
    expect(newRound()).toBeNull();
    const now = states(ch).at(-1)!.round!;
    expect(now.id).not.toBe(round);
    expect(now).toMatchObject({ prompt: "Next topic?", count: 0 });
  });
});
