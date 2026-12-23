import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef, type ReactNode } from "react";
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
import { liveWall } from "@/lib/audience-wall/live";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WorkshopRun } from "@/lib/stores/workspace-types";
import { STAR_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { NOW, fakeVoteCrypto, type FakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * A workshop run's live rooms (P3.8 a2), borrowed: "Collect from the room"
 * on the Audience Wall's room (its channel, not one of our own), whose
 * posts become lines of a section with no owner column, cut to the room it
 * has left, with the kit's Undo, registered for Amr while live (counts
 * only), and telling the panel while it is open, with unsaved posts, and
 * how to end it; "Vote in the room" on Quick Vote's room: STAR's ratings
 * from 5 answers (counted by hand here, the same totals and floor as a
 * live round), saved into the run as the rounded mean with Undo; and a dot
 * vote's lines picked before it opens.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
const history = vi.hoisted(() => ({ log: vi.fn() }));
const h = vi.hoisted(() => ({ realtime: true }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: history.log }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));

import {
  RunCollectRoom,
  RunVoteRoom,
  WORKSHOP_ROOM_KIND,
} from "@/app/(tools)/liberating-structures/run-rooms";
import type { RunHandle } from "@/app/(tools)/liberating-structures/run-handle";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { blankRun, readWorkshopRun } from "@/lib/liberating-structures/runs";

const A: FakeMember = { id: "alice_0000000000", name: "Alex", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bea", joinedAt: "2026-10-26T09:02:00Z" };

const ws = () => useWorkspaceStore.getState();
const row = (id: string) => readWorkshopRun((ws().workshopRuns ?? []).find((r) => r.id === id))!;

function handleFor(id: string): RunHandle {
  const run = row(id);
  return {
    run,
    structureName: "Run",
    example: false,
    done: false,
    read: () => row(id),
    write: (fn) => {
      const next = fn(row(id), new Date().toISOString());
      if (!next) return { ok: false, message: null };
      ws().upsertWorkshopRun(next);
      return { ok: true, run: next };
    },
    log: history.log,
  };
}

const wrap = (ui: ReactNode) =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
    </TooltipProvider>
  );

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

type State = WallStateBody & { sig: string };
const states = (ch: FakeChannel) => ch.sent(WALL_ROOM_EVENTS.state) as State[];

async function send(ch: FakeChannel, crypto: FakeVoteCrypto, by: string, intent: WallIntent) {
  const s = states(ch).at(-1)!;
  const iid = `iidr_${Math.random().toString(36).slice(2, 9).padEnd(7, "0")}`;
  const sealed = await crypto.seal(s.keys.ecdh, intentAad(by, iid), padIntent(intent)!);
  act(() => ch.deliver(WALL_ROOM_EVENTS.intent, { v: 1, by, iid, ...sealed }));
  await flush();
  await tick(600);
}

async function openRoom() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Open the room" }));
  });
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Audience Wall");
  const name = dialog.querySelector("input:not([type=checkbox])") as HTMLInputElement;
  await act(async () => {
    fireEvent.change(name, { target: { value: "Pat" } });
    fireEvent.click(dialog.querySelector("input[type=checkbox]")!);
    fireEvent.click(screen.getByRole("button", { name: "Start room" }));
  });
  await settle(() => fakeRealtime.channels.length > 0);
  const ch = fakeRealtime.last();
  act(() => ch.connect());
  await flush();
  const hostId = (ch.track.mock.calls.at(-1) as unknown as [{ id: string }])[0].id;
  act(() => ch.setPresence([{ id: hostId, name: "Pat", joinedAt: "2026-10-26T09:00:00Z" }, A, B]));
  await flush();
  await tick(600);
  return ch;
}

/** The host merges the post `from` into the post `into`, on the wall's own controls. */
async function mergeInto(from: string, into: string) {
  const merge = screen.getByRole("button", { name: `Merge: ${from}` });
  const pick = merge.parentElement!.querySelector("select")!;
  const target = Array.from(pick.options).find((o) => o.text === into)!;
  fireEvent.change(pick, { target: { value: target.value } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: `Merge: ${from}` }));
  });
  await tick(600);
}

beforeAll(() => import("@/components/collab/wall-room/host-wall-room"));

beforeEach(() => {
  toastSpy.mockReset();
  history.log.mockReset();
  sessionStorage.clear();
  h.realtime = true;
});

describe("Collect from the room", () => {
  const [ldj] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
  beforeEach(() => {
    vi.useFakeTimers({
      now: NOW,
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    fakeRealtime.reset();
    // The problems hold 29 of their 30 lines: one more fits.
    const run: WorkshopRun = {
      ...ldj,
      id: "wsrun_ldj",
      status: "open",
      sections: {
        ...ldj.sections,
        problems: Array.from({ length: 29 }, (_, i) => ({ id: `p${i}`, text: `Problem ${i}` })),
      },
    };
    useWorkspaceStore.setState({ workshopRuns: [run] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("offers only sections with no owner column, and saves a round cut to the room left, with Undo", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="problems"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const picker = screen.getByLabelText("Put the posts in") as HTMLSelectElement;
    expect(Array.from(picker.options).map((o) => o.value)).toEqual(["well", "problems", "ideas"]);
    expect(picker.value).toBe("problems");
    expect(
      screen.getByText(
        "Sections with an owner aren't offered: an answer there would name its poster."
      )
    ).toBeInTheDocument();
    const ch = await openRoom();
    // The Audience Wall's channel: a run hosts no room of its own.
    expect(ch.name).toMatch(/^visitor:audience-wall:/);
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: false,
      end: expect.any(Function),
    });
    expect(liveWall()?.status()).toMatchObject({ kind: WORKSHOP_ROOM_KIND, posts: 0 });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000001",
      text: "Builds break on Fridays",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    // A hidden round holding a post: leaving would lose it.
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
    expect(JSON.stringify(liveWall()!.status())).not.toContain("Builds");
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_ls000002",
      text: "Nobody owns the release",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const problems = row("wsrun_ldj").sections.problems;
    expect(problems).toHaveLength(30);
    expect(problems.at(-1)!.text).toMatch(/^(Builds break on Fridays|Nobody owns the release)$/);
    expect(screen.getByText(/1 post didn't fit: “Problems” holds 30\./)).toBeInTheDocument();
    expect(JSON.stringify(row("wsrun_ldj"))).not.toContain("Alex");
    expect(history.log).toHaveBeenCalledWith(LIBERATING_STRUCTURES_ACTIONS.ITEMS_COLLECTED, {
      structureId: "ws-lightning-decision-jam",
      section: "problems",
      count: 1,
    });
    const undo = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => undo![1].action.onClick());
    expect(row("wsrun_ldj").sections.problems).toHaveLength(29);
  });

  it("saves a round again as one line per post: a merge changes its line, a repeat adds nothing", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="well"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000011",
      text: "Builds are fast",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_ls000012",
      text: "Builds are quick",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const well = () => row("wsrun_ldj").sections.well.map((i) => i.text);
    const before = ldj.sections.well.map((i) => i.text);
    expect([...well()].sort()).toEqual([...before, "Builds are fast", "Builds are quick"].sort());

    // Merged after the save: unsaved again, and saving keeps one line for the one post.
    await mergeInto("Builds are quick", "Builds are fast");
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(well()).toEqual([...before, "Builds are fast (also: Builds are quick)"]);
    expect(
      screen.getByText("Updated this round's posts: 1 changed, 1 taken out.")
    ).toBeInTheDocument();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: false,
      end: expect.any(Function),
    });

    // A post the section held before the round: nothing to add, so the round is saved as it is.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take posts again" }));
    });
    await tick(5_000);
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000013",
      text: before[0],
      lock: lockOf("keyA3_0123456789abcd"),
    });
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(well()).toEqual([...before, "Builds are fast (also: Builds are quick)"]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByText("Every post from this round is in “What's going well” already.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: false,
      end: expect.any(Function),
    });
  });

  it("refuses a save again into a full section when no new post fits, though a saved post was hidden since", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="well"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const picker = screen.getByLabelText("Put the posts in");
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000031",
      text: "Demos are short",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_ls000032",
      text: "Reviews are kind",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const texts = (id: string) => (row("wsrun_ldj").sections[id] ?? []).map((i) => i.text);
    const well = [...texts("well")];
    expect(well).toEqual(expect.arrayContaining(["Demos are short", "Reviews are kind"]));
    // The problems fill up: 30 of their 30 lines.
    const run = row("wsrun_ldj");
    act(() =>
      ws().upsertWorkshopRun({
        ...run,
        sections: {
          ...run.sections,
          problems: [...run.sections.problems, { id: "p29", text: "Problem 29" }],
        },
      })
    );
    const problems = texts("problems");
    expect(problems).toHaveLength(30);

    // A new post, a saved one hidden, and the full section picked.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take posts again" }));
    });
    await tick(5_000);
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000033",
      text: "Nobody owns the release",
      lock: lockOf("keyA3_0123456789abcd"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Hide: Reviews are kind" }));
    });
    await tick(600);
    fireEvent.change(picker, { target: { value: "problems" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    // Refused: the new post has no line, so nothing changes and the round stays unsaved.
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“Problems” is full. Delete a line there, or pick another section."
    );
    expect(texts("well")).toEqual(well);
    expect(texts("problems")).toEqual(problems);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
  });

  it("leaves the saved posts where they were when the section picked next has no room, and keeps the round unsaved while a post has no line", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="well"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const picker = screen.getByLabelText("Put the posts in");
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    const round = states(ch).at(-1)!.round!.id;
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000021",
      text: "Demos are short",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await send(ch, crypto, B.id, {
      t: "post",
      r: round,
      pid: "pid_ls000022",
      text: "Reviews are kind",
      lock: lockOf("keyB_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    const texts = (id: string) => (row("wsrun_ldj").sections[id] ?? []).map((i) => i.text);
    const well = [...texts("well")];
    expect(well).toEqual(expect.arrayContaining(["Demos are short", "Reviews are kind"]));
    // The problems fill up: 30 of their 30 lines.
    const run = row("wsrun_ldj");
    act(() =>
      ws().upsertWorkshopRun({
        ...run,
        sections: {
          ...run.sections,
          problems: [...run.sections.problems, { id: "p29", text: "Problem 29" }],
        },
      })
    );
    const problems = texts("problems");
    expect(problems).toHaveLength(30);

    // A new post since, and the host picks the full section.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Take posts again" }));
    });
    await tick(5_000);
    await send(ch, crypto, A.id, {
      t: "post",
      r: round,
      pid: "pid_ls000023",
      text: "Nobody owns the release",
      lock: lockOf("keyA3_0123456789abcd"),
    });
    fireEvent.change(picker, { target: { value: "problems" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    // Refused: nothing taken out of the first section, nothing added, and the round stays unsaved.
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“Problems” is full. Delete a line there, or pick another section."
    );
    expect(texts("well")).toEqual(well);
    expect(texts("problems")).toEqual(problems);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });

    // Room for one: the post with no line takes it, and the saved ones stay where they were.
    const full = row("wsrun_ldj");
    act(() =>
      ws().upsertWorkshopRun({
        ...full,
        sections: { ...full.sections, problems: full.sections.problems.slice(1) },
      })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(texts("well")).toEqual(well);
    expect(texts("problems")).toEqual([...problems.slice(1), "Nobody owns the release"]);
    expect(
      screen.getByText("2 posts stay where they were: “Problems” holds 30.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: false,
      end: expect.any(Function),
    });
  });

  it("refuses to save the posts once the run has gone, saying why, and keeps them unsaved", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="well"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const ch = await openRoom();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open the wall" }));
    });
    await tick(600);
    await send(ch, crypto, A.id, {
      t: "post",
      r: states(ch).at(-1)!.round!.id,
      pid: "pid_ls000003",
      text: "Pairing works well",
      lock: lockOf("keyA_0123456789abcdef"),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reveal posts" }));
    });
    await flush();
    // Deleted elsewhere (Amr, another tab) while the room was up.
    act(() => useWorkspaceStore.setState({ workshopRuns: [] }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(
      screen.getAllByRole("status").filter((s) => s.textContent === "This run isn't here any more.")
    ).toHaveLength(1);
    expect(history.log).not.toHaveBeenCalled();
    expect(onRoomChange).toHaveBeenLastCalledWith({
      live: true,
      unsaved: true,
      end: expect.any(Function),
    });
  });

  it("ends the room for everyone with the end it hands the panel", async () => {
    const crypto = fakeVoteCrypto();
    const onRoomChange = vi.fn();
    const view = wrap(
      <RunCollectRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="well"
        onRoomChange={onRoomChange}
        crypto={crypto}
      />
    );
    await flush();
    const ch = await openRoom();
    const end = (onRoomChange.mock.lastCall?.[0] as { end: () => Promise<void> }).end;
    let ended = false;
    act(() => {
      void end().then(() => {
        ended = true;
      });
    });
    await tick(600);
    await flush();
    expect(ch.sent(WALL_ROOM_EVENTS.end)).toHaveLength(1);
    expect(ended).toBe(true);
    // Ended with nothing posted: no room left to ask about, though the wall shows until its Close.
    expect(screen.getByRole("heading", { name: "You ended the live wall" })).toBeInTheDocument();
    expect(onRoomChange).toHaveBeenLastCalledWith(null);
    view.unmount();
    expect(onRoomChange).toHaveBeenLastCalledWith(null);
    expect(liveWall()).toBeNull();
  });
});

describe("Vote in the room", () => {
  beforeEach(() => {
    // Live rounds off: the panel offers its count entry, with the same totals and floor.
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    const star = blankRun(
      "ls-star",
      { title: "How we work together" },
      "2026-12-06T10:00:00Z",
      "wsrun_star"
    )!;
    const [, ff] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
    const [ldj] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
    useWorkspaceStore.setState({
      workshopRuns: [star, { ...ff, id: "wsrun_ff" }, { ...ldj, id: "wsrun_ldj", status: "open" }],
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rates STAR's qualities from 5 answers, saved as the rounded mean, with Undo", async () => {
    wrap(
      <RunVoteRoom
        handle={handleFor("wsrun_star")}
        sectionId="ratings"
        kind="rating"
        onRoomChange={vi.fn()}
        endRoomRef={createRef() as never}
      />
    );
    expect(screen.getByText(STAR_ROOM_NOTE)).toBeInTheDocument();
    const box = (quality: string, point: string) =>
      within(screen.getByRole("group", { name: new RegExp(quality) })).getByLabelText(point);
    fireEvent.change(box("Listening to each other", "4"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Results show from 5 answers/);
    fireEvent.change(box("Listening to each other", "5 · Strong"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const ratings = row("wsrun_star").sections.ratings;
    expect(ratings.find((i) => i.id === "star-listening")?.strength).toBe(4);
    expect(history.log).toHaveBeenCalledWith(LIBERATING_STRUCTURES_ACTIONS.VOTES_SAVED, {
      structureId: "ls-star",
      section: "ratings",
      ballots: 5,
    });
    // The other three had no answers: withheld, so they keep what they had.
    expect(
      screen.getByText("Saved 1 line from 5 answers; 3 left as they were.")
    ).toBeInTheDocument();
    const undo = [...toastSpy.mock.calls].reverse().find((c) => c[0] === "Saved the round");
    act(() => undo![1].action.onClick());
    expect(
      row("wsrun_star").sections.ratings.find((i) => i.id === "star-listening")?.strength
    ).toBeUndefined();
  });

  it("rates Force Field's forces from 1 to 5", async () => {
    wrap(
      <RunVoteRoom
        handle={handleFor("wsrun_ff")}
        sectionId="hold"
        kind="strength"
        onRoomChange={vi.fn()}
        endRoomRef={createRef() as never}
      />
    );
    const group = screen.getByRole("group", { name: /Reviews happen in big batches/ });
    fireEvent.change(within(group).getByLabelText("1 · Weak"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(row("wsrun_ff").sections.hold[3].strength).toBe(1);
  });

  it("refuses to save a round once its run has gone, saying why", () => {
    wrap(
      <RunVoteRoom
        handle={handleFor("wsrun_ff")}
        sectionId="hold"
        kind="strength"
        onRoomChange={vi.fn()}
        endRoomRef={createRef() as never}
      />
    );
    const group = screen.getByRole("group", { name: /Reviews happen in big batches/ });
    fireEvent.change(within(group).getByLabelText("1 · Weak"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    // Deleted elsewhere (Amr, another tab) while the round was up.
    act(() => useWorkspaceStore.setState({ workshopRuns: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(
      screen.getAllByRole("status").filter((s) => s.textContent === "This run isn't here any more.")
    ).toHaveLength(1);
    expect(history.log).not.toHaveBeenCalled();
  });

  it("picks a dot vote's lines before it opens, the most voted first, up to 12", () => {
    const onTypeVotes = vi.fn();
    wrap(
      <RunVoteRoom
        handle={handleFor("wsrun_ldj")}
        sectionId="problems"
        kind="dots"
        onRoomChange={vi.fn()}
        endRoomRef={createRef() as never}
        onTypeVotes={onTypeVotes}
      />
    );
    const group = screen.getByRole("group", { name: "Lines to vote on (up to 12)" });
    expect(within(group).getByText(/Each person spreads 3 dots/)).toBeInTheDocument();
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes).toHaveLength(5);
    for (const b of boxes) expect(b).toBeChecked();
    fireEvent.click(boxes[4]);
    expect(boxes[4]).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Type the votes" }));
    expect(onTypeVotes).toHaveBeenCalled();
  });
});
