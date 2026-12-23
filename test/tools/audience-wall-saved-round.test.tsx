/**
 * A live wall saved while its round is still open keeps changing: questions
 * come in, the host marks them answered, 25/10 scores are shown, the host
 * takes posts again. Each change makes the round unsaved again, so Save
 * round is offered again, New round and Close ask first, Amr's open_round
 * needs `discard`, and the ended room doesn't claim the posts are saved.
 * Saving again updates the wall the round was saved as: one wall a round.
 *
 * Real path: LiveWall -> WallRoomHost -> HostWallRoom -> useWallRoom ->
 * host.ts; Save round -> the real saveWallRound -> the real audience-wall
 * store; Amr -> the real registry action tool.audience_wall.open_round.
 * Only the realtime channel and the crypto are doubles.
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
vi.mock("@/lib/actions/server-store", () => ({
  serverGetUserStateBlob: vi.fn(async () => null),
}));

import { LiveWall } from "@/app/(tools)/audience-wall/live-wall";
import { WALL_KIND_SETUP } from "@/app/(tools)/audience-wall/kinds";
import { saveWallRound } from "@/app/(tools)/audience-wall/save";
import { updateWall, useAudienceWallStore } from "@/lib/audience-wall/store";
import { liveWall } from "@/lib/audience-wall/live";
import { mergeSessionPosts, type WallKind } from "@/lib/audience-wall/model";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/audience-wall";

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
  const iid = `iids_${String(++iidN).padStart(7, "0")}`;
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

const ctx = { userId: "user-1", source: "agent" as const, squadProfileIds: [] as string[] };
const runAgent = (name: string, params: unknown) => {
  const action = registry.get(`tool.audience_wall.${name}`)!;
  return action.handler(action.paramsSchema.parse(params), ctx) as Promise<Record<string, unknown>>;
};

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

/** A questions wall with one question, saved: where a host saves mid-meeting. */
async function savedWithOne() {
  const env = await openWall("questions");
  await send(
    env.ch,
    env.crypto,
    A.id,
    post(env.round, "pid_q0000001", "Which sprint?", "keyA_0123456789abcdef")
  );
  await click("Save round");
  expect(walls()).toHaveLength(1);
  return env;
}

/** Bo asks a second question after the save. */
async function laterQuestion(env: Awaited<ReturnType<typeof savedWithOne>>) {
  await send(
    env.ch,
    env.crypto,
    B.id,
    post(env.round, "pid_q0000002", "When is the release?", "keyB_0123456789abcdef")
  );
  expect(states(env.ch).at(-1)!.round!.id).toBe(env.round);
  expect(liveWall()!.status().posts).toBe(2);
}

const savedTexts = () => walls().flatMap((w) => w.posts.map((p) => p.text));

describe("a saved live wall that doesn't change", () => {
  it("stays saved: one wall, Round saved, and a second click stores nothing more", async () => {
    const { ch, crypto, round, onSave } = await openWall("questions");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_q0000001", "Which sprint?", "keyA_0123456789abcdef")
    );
    expect(liveWall()!.status().unsaved).toBe(true);
    expect(await runAgent("open_round", { prompt: "Next?", mode: "live" })).toMatchObject({
      ok: false,
      error: "unsaved_round",
    });
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(savedTexts()).toEqual(["Which sprint?"]);
    expect(liveWall()!.status().unsaved).toBe(false);
    const btn = screen.getByRole("button", { name: "Round saved" });
    expect(btn).toBeDisabled();
    await act(async () => {
      fireEvent.click(btn);
    });
    // Re-renders stamp a new closedAt: that alone is no change.
    await tick(600);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(walls()).toHaveLength(1);
  });
});

describe("a saved live wall that changes", () => {
  it("is unsaved again once a saved question is marked answered, and saving again updates the same wall", async () => {
    const { ch, onSave } = await savedWithOne();
    const wallId = walls()[0].id;
    await click(/^Answered: Which sprint/);
    await tick(600);
    expect(states(ch).at(-1)!.round!.posts![0]).toMatchObject({ answered: true });
    expect(liveWall()!.status().unsaved).toBe(true);
    await click("Save round");
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(walls()).toHaveLength(1);
    expect(walls()[0].id).toBe(wallId);
    expect(walls()[0].posts[0]).toMatchObject({ text: "Which sprint?", answered: true });
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(liveWall()!.status().unsaved).toBe(false);
  });

  it("is unsaved again once a question comes in: Save round is offered and Amr needs discard", async () => {
    const env = await savedWithOne();
    await laterQuestion(env);
    expect(liveWall()!.status().unsaved).toBe(true);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    const agent = await runAgent("open_round", { prompt: "Next question?", mode: "live" });
    await tick(600);
    expect(agent).toMatchObject({ ok: false, error: "unsaved_round" });
    // The round and both questions are still there.
    const now = states(env.ch).at(-1)!.round!;
    expect(now.id).toBe(env.round);
    expect(now.count).toBe(2);
  });

  it("asks before New round clears a question that came in after the save", async () => {
    const env = await savedWithOne();
    await laterQuestion(env);
    await click("New round");
    const dialog = screen.getByRole("dialog", { name: "Start a new round?" });
    expect(dialog).toHaveTextContent("These posts aren't saved yet. A new round clears them.");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    });
    expect(states(env.ch).at(-1)!.round!.id).toBe(env.round);
    expect(states(env.ch).at(-1)!.round!.count).toBe(2);
  });

  it("saving again keeps one wall with every question, and its Undo puts the earlier wall back", async () => {
    const env = await savedWithOne();
    const wallId = walls()[0].id;
    await laterQuestion(env);
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(walls()[0].id).toBe(wallId);
    expect(savedTexts().sort()).toEqual(["When is the release?", "Which sprint?"]);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();

    const saves = toastSpy.mock.calls.filter((c) => c[0] === "Saved the round");
    expect(saves).toHaveLength(2);
    act(() => (saves[1][1] as { action: { onClick: () => void } }).action.onClick());
    expect(walls()).toHaveLength(1);
    expect(savedTexts()).toEqual(["Which sprint?"]);
    // The earlier save still stands, but not the question since: unsaved, and Save round is back.
    expect(liveWall()!.status().unsaved).toBe(true);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();

    // The first save's Undo, still open, takes the wall away: nothing is saved.
    act(() => (saves[0][1] as { action: { onClick: () => void } }).action.onClick());
    expect(walls()).toEqual([]);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(savedTexts().sort()).toEqual(["When is the release?", "Which sprint?"]);
  });

  it("once ended, doesn't say the posts are saved: it offers Save round, and Close asks first", async () => {
    const env = await savedWithOne();
    await laterQuestion(env);
    await click("End room");
    const dlg = screen.getByRole("dialog", { name: "End the live wall?" });
    await act(async () => {
      fireEvent.click(within(dlg).getByRole("button", { name: "End room" }));
    });
    await flush();
    await tick(600);
    expect(screen.getByRole("heading", { name: "You ended the live wall" })).toBeInTheDocument();
    expect(screen.queryByText("This round's posts are saved.")).toBeNull();
    expect(
      screen.getByText(
        "Save the posts below if you want to keep them. Nothing else from the room was kept."
      )
    ).toBeInTheDocument();
    await click("Close");
    expect(screen.getByRole("dialog", { name: "Close without saving?" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(savedTexts().sort()).toEqual(["When is the release?", "Which sprint?"]);
    expect(screen.getByText("This round's posts are saved.")).toBeInTheDocument();
  });

  it("25/10: scores shown after a save during scoring make the round unsaved, and saving again keeps them", async () => {
    const { ch, crypto, round, onSave } = await openWall("crowd");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_c0000001", "Ship every day", "keyA_0123456789abcdef")
    );
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_c0000002", "No meetings on Wed", "keyB_0123456789abcdef")
    );
    await click("Start the scoring");
    await tick(600);
    expect(states(ch).at(-1)!.round).toMatchObject({ scoring: "open", revealed: true });
    // Save is offered while scoring is open: the copy has no scores yet.
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(walls()[0].posts.some((p) => p.score !== undefined)).toBe(false);

    await send(ch, crypto, B.id, {
      t: "score",
      r: round,
      pid: "pid_c0000001",
      value: 5,
      lock: lockOf("keyB2_0123456789abcd"),
    });
    await click("Show the top ten");
    await tick(600);
    expect(screen.getByText("5 on average from 1 person")).toBeInTheDocument();
    expect(liveWall()!.status().unsaved).toBe(true);
    await click("Save round");
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(walls()).toHaveLength(1);
    expect(walls()[0].posts.find((p) => p.text === "Ship every day")).toMatchObject({
      score: 5,
      scorers: 1,
    });
  });

  it("hidden until reveal: a post refused after Reveal changes nothing, one taken after Take posts again does", async () => {
    const { ch, crypto, round } = await openWall("answers");
    expect(WALL_KIND_SETUP.answers.mode).toBe("hidden");
    await send(
      ch,
      crypto,
      A.id,
      post(round, "pid_h0000001", "Clear owners", "keyA_0123456789abcdef")
    );
    await click("Reveal posts");
    await tick(600);
    expect(states(ch).at(-1)!.round).toMatchObject({ open: false, revealed: true, count: 1 });
    await click("Save round");
    expect(walls()).toHaveLength(1);
    // Reveal stopped posts: one sent now is refused, and the round stays saved.
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_h0000002", "Shorter standups", "keyB_0123456789abcdef")
    );
    expect(states(ch).at(-1)!.round!.count).toBe(1);
    expect(liveWall()!.status().unsaved).toBe(false);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();

    await click("Take posts again");
    await tick(600);
    await send(
      ch,
      crypto,
      B.id,
      post(round, "pid_h0000003", "More pairing", "keyB2_0123456789abcd")
    );
    expect(states(ch).at(-1)!.round!.count).toBe(2);
    expect(liveWall()!.status().unsaved).toBe(true);
    await click("Save round");
    expect(walls()).toHaveLength(1);
    expect(savedTexts().sort()).toEqual(["Clear owners", "More pairing"]);
  });
});

describe("saveWallRound saved again", () => {
  const RESULT = {
    roundId: "round_resave_01",
    tool: "audience-wall" as const,
    prompt: "What should we stop doing?",
    closedAt: "2026-11-12T10:00:00.000Z",
    mode: "live" as const,
    posts: [
      { text: "Long status meetings", votes: 2, merged: [] },
      { text: "Late reviews", votes: 1, merged: [] },
    ],
  };

  it("updates the wall the round made, keeping its sent items and its themes on posts still there", () => {
    const undoFirst = saveWallRound(RESULT, "answers", { log: history.log }) as () => void;
    expect(walls()).toHaveLength(1);
    const first = walls()[0];
    const late = first.posts.find((p) => p.text === "Late reviews")!;
    const meetings = first.posts.find((p) => p.text === "Long status meetings")!;
    const link: HandoffLink = {
      route: "backlog-story",
      targetId: "item_1",
      at: "2026-11-12T10:05:00.000Z",
    };
    updateWall(first.id, (s) => ({
      ...s,
      themes: [{ id: "th1", name: "Slow flow", postIds: [late.id, meetings.id] }],
      sent: [{ key: "late-reviews", title: "Late reviews", sentTo: [link] }],
    }));

    const undoAgain = saveWallRound(
      {
        ...RESULT,
        closedAt: "2026-11-12T10:10:00.000Z",
        posts: [
          { text: "Late reviews", votes: 4, merged: [] },
          { text: "Status emails", votes: 1, merged: [] },
        ],
      },
      "answers",
      { log: history.log }
    ) as () => void;
    expect(walls()).toHaveLength(1);
    const again = walls()[0];
    expect(again.id).toBe(first.id);
    expect(again.posts.map((p) => [p.text, p.votes])).toEqual([
      ["Late reviews", 4],
      ["Status emails", 1],
    ]);
    const lateNow = again.posts.find((p) => p.text === "Late reviews")!;
    // The theme follows its post by text; a post that went leaves it.
    expect(again.themes).toEqual([{ id: "th1", name: "Slow flow", postIds: [lateNow.id] }]);
    expect(again.sent).toEqual([{ key: "late-reviews", title: "Late reviews", sentTo: [link] }]);

    undoAgain();
    expect(walls()).toHaveLength(1);
    expect(walls()[0].posts.map((p) => p.text)).toEqual(["Long status meetings", "Late reviews"]);
    undoFirst();
    expect(walls()).toEqual([]);
  });

  it("keeps a merge the host made on the saved wall when the round is saved again", () => {
    saveWallRound({ ...RESULT, roundId: "round_resave_03" }, "answers", { log: history.log });
    const first = walls()[0];
    const late = first.posts.find((p) => p.text === "Late reviews")!;
    const meetings = first.posts.find((p) => p.text === "Long status meetings")!;
    // On the saved wall (its Duplicates panel), not in the room.
    updateWall(first.id, (s) => mergeSessionPosts(s, late.id, meetings.id));
    expect(walls()[0].posts.map((p) => [p.text, p.merged])).toEqual([
      ["Long status meetings", ["Late reviews"]],
    ]);

    saveWallRound(
      {
        ...RESULT,
        roundId: "round_resave_03",
        posts: [...RESULT.posts, { text: "Status emails", votes: 1, merged: [] }],
      },
      "answers",
      { log: history.log }
    );
    expect(walls()).toHaveLength(1);
    expect(walls()[0].posts.map((p) => [p.text, p.votes, p.merged])).toEqual([
      ["Long status meetings", 3, ["Late reviews"]],
      ["Status emails", 1, []],
    ]);
  });

  it("follows the room when a merge the room made is taken back before the round is saved again", () => {
    saveWallRound(
      {
        ...RESULT,
        roundId: "round_resave_04",
        posts: [{ text: "Long status meetings", votes: 3, merged: ["Late reviews"] }],
      },
      "answers",
      { log: history.log }
    );
    saveWallRound({ ...RESULT, roundId: "round_resave_04" }, "answers", { log: history.log });
    expect(walls()).toHaveLength(1);
    expect(walls()[0].posts.map((p) => [p.text, p.merged])).toEqual([
      ["Long status meetings", []],
      ["Late reviews", []],
    ]);
  });

  it("adds a new wall when the one it made was deleted since", () => {
    saveWallRound({ ...RESULT, roundId: "round_resave_02" }, "answers", { log: history.log });
    const gone = walls()[0].id;
    useAudienceWallStore.setState({ sessions: [] });
    saveWallRound({ ...RESULT, roundId: "round_resave_02" }, "answers", { log: history.log });
    expect(walls()).toHaveLength(1);
    expect(walls()[0].id).not.toBe(gone);
  });
});
