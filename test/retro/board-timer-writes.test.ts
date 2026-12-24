import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return { ...actual, serverGetEntity: vi.fn(), serverUpsertEntity: vi.fn(async () => {}) };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { blankRetroBoard } from "@/lib/retro/board";
import { boardTimerLeft, withTimerRunning } from "@/lib/retro/board-timer";
import { retroFormats } from "@/lib/constants/retro-formats";

import "@/lib/actions/workspace";

/**
 * The generic retro board writes (Amr on the page, and over MCP) set the
 * timer's fields one by one: what the board then shows and keeps.
 */

// The first write loads every action: more time on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const NOW = Date.parse("2026-10-24T10:00:00Z");
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const later = (seconds: number) => vi.setSystemTime(NOW + seconds * 1000);

let saved: RetroBoard;

/** Both ways in: the page's store, and the server copy. */
const WAYS = {
  "on the page": async (patch: Record<string, unknown>) => {
    useWorkspaceStore.setState({ retroBoards: [saved] });
    await registry.get("workspace.retro_board.update")!.handler({ id: saved.id, patch }, ctx);
    return useWorkspaceStore.getState().retroBoards!.find((b) => b.id === saved.id)!;
  },
  "over MCP": async (patch: Record<string, unknown>) => {
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(saved);
    await registry.get("workspace.retro_board.update")!.mcpHandler!({ id: saved.id, patch }, ctx);
    return vi.mocked(serverStore.serverUpsertEntity).mock.lastCall![2] as RetroBoard;
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  saved = blankRetroBoard(retroFormats[0]);
  return () => vi.useRealTimers();
});

describe.each(Object.entries(WAYS))("the retro timer, written %s", (_way, update) => {
  it("stops at what is left, and starts again from there", async () => {
    saved = withTimerRunning(saved, 300);
    later(100);
    saved = await update({ timerRunning: false });
    expect(saved.timerRunning).toBe(false);
    expect(saved.timerSeconds).toBe(200);
    expect(saved).not.toHaveProperty("timerEndsAt");

    later(1_000);
    saved = await update({ timerRunning: true });
    expect(boardTimerLeft(saved)).toBe(200);
    later(1_050);
    expect(boardTimerLeft(saved)).toBe(150);
  });

  it("goes on with a new time while it runs, longer or shorter", async () => {
    saved = withTimerRunning(saved, 300);
    later(100);
    saved = await update({ timerSeconds: 600 });
    expect(boardTimerLeft(saved)).toBe(600);
    saved = await update({ timerSeconds: 60 });
    expect(boardTimerLeft(saved)).toBe(60);
  });

  it("starts over from the time it started with, running or stopped", async () => {
    saved = withTimerRunning(saved, 300);
    later(200);
    saved = await update({ timerSeconds: 300 });
    expect([saved.timerRunning, boardTimerLeft(saved)]).toEqual([true, 300]);
    later(400);
    saved = await update({ timerRunning: false, timerSeconds: 300 });
    expect([saved.timerRunning, boardTimerLeft(saved)]).toEqual([false, 300]);
    expect(saved).not.toHaveProperty("timerEndsAt");
  });

  it("ends when it is told to", async () => {
    saved = await update({ timerRunning: true, timerEndsAt: NOW + 600_000 });
    expect(boardTimerLeft(saved)).toBe(600);
    saved = await update({ timerEndsAt: NOW + 60_000 });
    expect(boardTimerLeft(saved)).toBe(60);
  });

  it("starts from the time sent, and any other change leaves it be", async () => {
    saved = await update({ timerRunning: true, timerSeconds: 420 });
    expect(boardTimerLeft(saved)).toBe(420);
    later(20);
    const running = saved;
    saved = await update({ phase: "vote" });
    expect(saved).toEqual({ ...running, phase: "vote" });
    // The whole board sent back with one change is that change alone.
    saved = await update({ ...running, phase: "discuss" });
    expect(boardTimerLeft(saved)).toBe(400);
    // A stopped board, too: a time of 0 or any other stays as written.
    saved = await update({ timerRunning: false, timerSeconds: 90 });
    expect([saved.timerRunning, boardTimerLeft(saved)]).toEqual([false, 90]);
  });
});
