/**
 * workspace.whiteboard.delete over MCP takes the board's objects, comment
 * threads, groups and activity log with it, as deleting a board in the app
 * does. It used to delete the board's own row only, and everything on it
 * stayed in the account, with nothing left to open it from.
 *
 * The real action through the real transport, over the stateful fake of the
 * sync tables (fake-sync-tables.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@supabase/supabase-js", async () => {
  const { fakeDb } = await import("./fake-sync-tables");
  return { createClient: () => fakeDb.client() };
});

import { fakeDb } from "./fake-sync-tables";
import { handleJsonRpc } from "@/lib/mcp/transport-http";
import { registry } from "@/lib/actions/registry";
import { serverDeleteContents } from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/workspace";

const U = "u1";
const BOARD = "workspace:whiteboard";
/** What a board holds, by kind; each row names its board. */
const CONTENTS = [
  "workspace:whiteboardObject",
  "workspace:whiteboardCommentThread",
  "workspace:whiteboardGroup",
  "workspace:whiteboardActivity",
];

const put = (kind: string, id: string, payload: Record<string, unknown>, user = U) =>
  fakeDb.write("user_entities", {
    user_id: user,
    kind,
    entity_id: id,
    payload: { id, ...payload },
  });
const gone = (kind: string, id: string, user = U) => fakeDb.entity(user, kind, id)?.deleted;

async function deleteBoard(id: string) {
  const res = await handleJsonRpc(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "workspace.whiteboard.delete", arguments: { id } },
    },
    U
  );
  const r = res!.result as { content: { text: string }[]; isError: boolean };
  return { isError: r.isError, body: JSON.parse(r.content[0].text) };
}

beforeEach(() => {
  fakeDb.reset();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  for (const board of ["wb_a", "wb_b"]) {
    put(BOARD, board, { name: board });
    for (const kind of CONTENTS) {
      for (let i = 0; i < 3; i++) put(kind, `${board}-${i}`, { boardId: board });
    }
  }
  // Someone else's board of the same id.
  put(CONTENTS[0], "wb_a-0", { boardId: "wb_a" }, "u2");
});

describe("workspace.whiteboard.delete over MCP", () => {
  it("takes everything on the board with it, and nothing of another board or person", async () => {
    expect(await deleteBoard("wb_a")).toEqual({ isError: false, body: { deleted: true } });
    expect(gone(BOARD, "wb_a")).toBe(true);
    expect(gone(BOARD, "wb_b")).toBe(false);
    for (const kind of CONTENTS) {
      for (let i = 0; i < 3; i++) {
        expect(fakeDb.entity(U, kind, `wb_a-${i}`)).toMatchObject({
          deleted: true,
          payload: {},
          client_id: "server-mcp",
        });
        expect(gone(kind, `wb_b-${i}`), kind).toBe(false);
      }
    }
    expect(gone(CONTENTS[0], "wb_a-0", "u2")).toBe(false);
  });

  it("sends one statement for the contents, however many there are", async () => {
    for (let i = 0; i < 300; i++) put(CONTENTS[0], `many-${i}`, { boardId: "wb_a" });
    await deleteBoard("wb_a");
    expect(gone(CONTENTS[0], "many-299")).toBe(true);
    expect(fakeDb.statements.length).toBeLessThan(6);
  });

  it("leaves the contents alone when the board itself can't be deleted, and a second call ends it", async () => {
    fakeDb.beforeStatement = (s) =>
      s.verb === "update" && s.filters.some((f) => f.col === "entity_id" && f.value === "wb_a")
        ? { error: { message: "no connection" } }
        : undefined;
    expect((await deleteBoard("wb_a")).isError).toBe(true);
    expect(gone(BOARD, "wb_a")).toBe(false);
    expect(gone(CONTENTS[0], "wb_a-0")).toBe(false);
    // The board goes and the contents fail: the next call takes them.
    fakeDb.beforeStatement = (s) =>
      s.filters.some((f) => f.col === "payload->>boardId")
        ? { error: { message: "no connection" } }
        : undefined;
    expect((await deleteBoard("wb_a")).isError).toBe(true);
    expect(gone(BOARD, "wb_a")).toBe(true);
    fakeDb.beforeStatement = null;
    expect((await deleteBoard("wb_a")).isError).toBe(false);
    expect(gone(CONTENTS[0], "wb_a-0")).toBe(true);
  });

  it("works outside a call too, and leaves what is already deleted as it is", async () => {
    await serverDeleteContents(U, CONTENTS, "boardId", "wb_a");
    const before = fakeDb.entity(U, CONTENTS[1], "wb_a-1")?.updated_at;
    await serverDeleteContents(U, CONTENTS, "boardId", "wb_a");
    expect(before).toBeTruthy();
    expect(fakeDb.entity(U, CONTENTS[1], "wb_a-1")?.updated_at).toBe(before);
  });

  it("says what goes with the board, which the app's own delete takes too", async () => {
    const action = registry.resolve("workspace.whiteboard.delete")!;
    expect(action.description).toMatch(/objects, comment threads, groups and activity log/);
    const at = "2026-12-01T09:00:00.000Z";
    useWorkspaceStore.setState({
      whiteboards: [{ id: "wb_a", name: "A", createdAt: at, updatedAt: at }],
      whiteboardGroups: [{ id: "g", boardId: "wb_a" }] as never,
      whiteboardActivityLog: [{ id: "e", boardId: "wb_a" }] as never,
    });
    await action.handler({ id: "wb_a" }, { userId: U, source: "agent", squadProfileIds: [] });
    const s = useWorkspaceStore.getState();
    expect([s.whiteboards, s.whiteboardGroups, s.whiteboardActivityLog]).toEqual([[], [], []]);
  });
});
