/**
 * workspace.whiteboard.* CRUD and the board session (Canvas round 2,
 * PR 13). A board keeps its session's lasting part (lib/whiteboard/
 * session: its owner, co-facilitators and "Show who wrote stickies"),
 * saved by the owner's canvas. The CRUD's update parses the merged board
 * through its schema, which drops what it doesn't list: an agent renaming
 * a board used to wipe the session, so an anonymous retro showed its
 * writers again and the co-facilitators lost their star.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Whiteboard } from "@/lib/stores/workspace-types";
import { defaultSession, savedSession } from "@/lib/whiteboard/session";

// Side-effect import: registers the actions on the singleton.
import "@/lib/actions/workspace/index";

const ctx = () => ({ userId: "test-user", source: "agent" as const, squadProfileIds: [] });

const SESSION = savedSession({
  ...defaultSession("wb_retro", "owner-1"),
  epoch: 4,
  facilitators: ["ana-1"],
  settings: { showAuthors: false },
  updatedAt: 1000,
});

const BOARD: Whiteboard = {
  id: "wb_retro",
  name: "Retro",
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  session: SESSION,
};

const stored = () =>
  (useWorkspaceStore.getState().whiteboards ?? []).find((b) => b.id === BOARD.id);

beforeEach(() => {
  useWorkspaceStore.setState({ whiteboards: [structuredClone(BOARD)] });
});

describe("workspace.whiteboard and the board session", () => {
  it("an update keeps the session the owner's canvas saved", async () => {
    const update = registry.get("workspace.whiteboard.update")!;
    const result = (await update.handler(
      { id: BOARD.id, patch: { name: "Sprint 12 retro" } },
      ctx()
    )) as { updated: boolean };
    expect(result.updated).toBe(true);
    expect(stored()).toMatchObject({ name: "Sprint 12 retro", session: SESSION });
  });

  it("keeps only a session record for the board, and never its live run", async () => {
    const update = registry.get("workspace.whiteboard.update")!;
    await update.handler(
      { id: BOARD.id, patch: { session: { ...SESSION, timer: { endsAt: 9 } } } },
      ctx()
    );
    expect(stored()?.session).toEqual(SESSION);
    // Not a record of this board: dropped, the board kept.
    await update.handler(
      { id: BOARD.id, patch: { session: { ...SESSION, boardId: "wb_other" } } },
      ctx()
    );
    expect(stored()).toMatchObject({ name: "Retro" });
    expect(stored()).not.toHaveProperty("session");
  });

  it("lists the session with the board", async () => {
    const list = registry.get("workspace.whiteboard.list")!;
    const { items } = (await list.handler({}, ctx())) as { items: Whiteboard[] };
    expect(items[0].session).toEqual(SESSION);
  });
});
