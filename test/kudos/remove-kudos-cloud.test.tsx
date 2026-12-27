import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { NextRequest } from "next/server";
import { registry } from "@/lib/actions/registry";
import { runInWriteUnit } from "@/lib/mcp/write-unit-runner";
import { makeContext } from "@/lib/actions/context";
import {
  __pendingKudosSyncSize,
  __resetKudosCloudSync,
  installKudosCloudSync,
  uninstallKudosCloudSync,
} from "@/lib/kudos/cloud-sync";
import { __resetSignalBus, emitSignal } from "@/lib/signals/signal-bus";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";
import { fakeDb } from "../mcp/fake-sync-tables";
import "@/lib/actions/tools/kudos";

/**
 * A kudos the assistant removes has two copies: the workspace's, which the
 * wall shows, and a row in the kudos table, which the header's Recent kudos
 * reads. Removing it used to leave the row, so the header went on showing a
 * card sent to the wrong person. The removal handler, the queue, the routes
 * and the header are the real ones, over an in-memory table.
 */

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", async () => {
  const db = (await import("../mcp/fake-sync-tables")).fakeDb;
  return { createClient: () => db.client() };
});
vi.mock("@/lib/auth/require-user", async () => {
  const db = (await import("../mcp/fake-sync-tables")).fakeDb;
  return { requireAuthorizedUser: async () => ({ user: { id: "u1" }, supabase: db.client() }) };
});
vi.mock("@/lib/auth/use-is-owner", () => ({ useIsOwner: () => true }));

import { DELETE } from "@/app/api/kudos/[id]/route";
import { GET } from "@/app/api/kudos/route";
import { KudosHeaderBeacon } from "@/lib/kudos/beacon/header-beacon";

const U = "u1";
const kudos = (id: string, over: Partial<Kudos> = {}): Kudos => ({
  id,
  version: 2,
  theme: "open-thank-you",
  toName: "Sara",
  fromName: "Mia",
  message: "Sent to the wrong person",
  sentAt: "2026-12-01T09:00:00.000Z",
  ...over,
});
const inTable = (id: string, over: Record<string, unknown> = {}) =>
  fakeDb.write("kudos", {
    id,
    owner_id: U,
    theme: "open-thank-you",
    to_name: "Sara",
    from_name: "Mia",
    message: `Card ${id}`,
    sent_at: "2026-12-01T09:00:00+00:00",
    version: 2,
    reactions: [],
    reply_to: null,
    ...over,
  });
/** What the account's synced copy of the wall keeps of a removed card. */
const removedFromWall = (id: string) =>
  fakeDb.write("user_entities", {
    user_id: U,
    kind: "workspace:kudos",
    entity_id: id,
    payload: {},
    deleted: true,
  });

const remove = (id: string) =>
  registry
    .get("tool.kudos.remove_kudos")!
    .handler({ id }, { userId: U, source: "agent", squadProfileIds: [] });
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const sent = (k: Kudos) => {
  useWorkspaceStore.setState({ kudos: [k] });
  emitSignal({ kind: "kudos.sent", toolId: "kudos", at: k.sentAt, payload: { id: k.id } });
};

let requests: string[];
/** Answers the next requests with this instead of the server. */
let down: Response | null;
/** Holds a POST until it's let through, when set. */
let hold: Promise<void> | null;

beforeAll(async () => {
  // workspace-store lazy-imports the sync registry; wait for it here.
  await import("@/lib/sync/register");
});

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
  fakeDb.reset();
  __resetSignalBus();
  __resetKudosCloudSync();
  requests = [];
  down = null;
  hold = null;
  useWorkspaceStore.setState({ kudos: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push(`${method} ${url.split("?")[0]}`);
      if (down) return down.clone();
      if (method === "POST") {
        await hold;
        inTable((JSON.parse(String(init!.body)) as Kudos).id);
        return Response.json({ ok: true });
      }
      if (method === "DELETE") {
        return DELETE({} as never, { params: { id: decodeURIComponent(url.split("/").pop()!) } });
      }
      return GET({ url: `http://localhost${url}` } as NextRequest);
    })
  );
});
afterEach(() => {
  uninstallKudosCloudSync();
  __resetKudosCloudSync();
  useWorkspaceStore.setState({ kudos: [] });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("removing a kudos through the assistant", () => {
  it("takes it out of the header's Recent kudos too", async () => {
    installKudosCloudSync();
    sent(kudos("kud_a"));
    await wait(40);
    expect(fakeDb.kudos("kud_a")).toBeDefined();

    expect(await remove("kud_a")).toEqual({ removed: true });
    await wait(40);
    expect(fakeDb.kudos("kud_a")).toBeUndefined();
    expect(__pendingKudosSyncSize()).toBe(0);
    render(<KudosHeaderBeacon />);
    fireEvent.click(screen.getByRole("button", { name: "Kudos beacon" }));
    expect(await screen.findByText(/No kudos yet/)).toBeInTheDocument();
  });

  it("wins over a post of the same kudos that is still on its way", async () => {
    let letGo = () => {};
    hold = new Promise<void>((resolve) => (letGo = resolve));
    installKudosCloudSync();
    sent(kudos("kud_a"));
    await wait(40);
    await remove("kud_a");
    await wait(300);
    // It waits its turn: deleting first would let the post put the row back.
    expect(requests).toEqual(["POST /api/kudos"]);
    letGo();
    await wait(320);
    expect(requests).toEqual(["POST /api/kudos", "DELETE /api/kudos/kud_a"]);
    expect(fakeDb.kudos("kud_a")).toBeUndefined();
  });

  it("is still done after a reload when the server couldn't be reached", async () => {
    inTable("kud_a");
    useWorkspaceStore.setState({ kudos: [kudos("kud_a", { fromProfileId: "guest" })] });
    installKudosCloudSync();
    down = new Response(null, { status: 503 });
    await remove("kud_a");
    await wait(40);
    expect(fakeDb.kudos("kud_a")).toBeDefined();
    // The next page load starts from what the browser kept.
    const kept = localStorage.getItem("agile-toolkit:kudos:pending-sync")!;
    uninstallKudosCloudSync();
    __resetKudosCloudSync();
    localStorage.setItem("agile-toolkit:kudos:pending-sync", kept);
    down = null;
    installKudosCloudSync();
    await wait(300);
    expect(fakeDb.kudos("kud_a")).toBeUndefined();
  });

  it("isn't forgotten when another tab hears of it and saves its own queue", async () => {
    // A tab with nothing waiting: it only listens and saves.
    const heard: Array<(e: { data: string }) => void> = [];
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(fn: (e: { data: string }) => void) {
          heard.push(fn);
        }
        postMessage() {}
        close() {}
      }
    );
    installKudosCloudSync();
    const waiting = JSON.stringify([
      { kudos: kudos("kud_a"), attempt: 1, notBefore: 0, remove: true },
    ]);
    localStorage.setItem("agile-toolkit:kudos:pending-sync", waiting);
    heard[0]({ data: "kud_a" });
    expect(localStorage.getItem("agile-toolkit:kudos:pending-sync")).toBe(waiting);
  });

  it("sends nothing for a visitor, or for an example", async () => {
    useWorkspaceStore.setState({ kudos: [kudos("kud_a")] });
    expect(await remove("kud_a")).toEqual({ removed: true });
    installKudosCloudSync();
    useWorkspaceStore.setState({ kudos: [kudos("example-kudos-1")] });
    expect(await remove("example-kudos-1")).toEqual({ removed: true });
    await wait(300);
    expect(requests).toEqual([]);
  });
});

describe("the header's Recent kudos", () => {
  const open = async () => {
    render(<KudosHeaderBeacon />);
    fireEvent.click(screen.getByRole("button", { name: "Kudos beacon" }));
    const list = await screen.findByRole("list");
    return Array.from(list.querySelectorAll("p"), (p) => p.textContent);
  };

  it("leaves out a card that is off the wall though its row is still in the table", async () => {
    // Removed before removing deleted the row, or posted again from the copy
    // another device still had.
    // Newest first by id too: the fake table sorts by that alone.
    for (let n = 1; n <= 9; n++) {
      inTable(`kud_${n}`, { sent_at: `2026-12-0${10 - n}T09:00:00+00:00` });
    }
    removedFromWall("kud_1");
    removedFromWall("kud_3");
    const kept = ["kud_2", "kud_4", "kud_5", "kud_6", "kud_7"];
    expect(await open()).toEqual(kept.map((id) => `Card ${id}`));
  });
});

describe("DELETE /api/kudos/[id]", () => {
  const del = (id: string) => DELETE({} as never, { params: { id } });

  it("deletes the owner's row and keeps its replies, as the wall does", async () => {
    inTable("kud_a");
    inTable("kud_reply", { reply_to: "kud_a" });
    expect((await del("kud_a")).status).toBe(200);
    expect(fakeDb.kudos("kud_a")).toBeUndefined();
    expect(fakeDb.kudos("kud_reply")).toMatchObject({ reply_to: null });
    // Gone already is fine.
    expect((await del("kud_a")).status).toBe(200);
  });

  it("leaves another owner's row alone", async () => {
    inTable("kud_theirs", { owner_id: "u2" });
    await del("kud_theirs");
    expect(fakeDb.kudos("kud_theirs")).toBeDefined();
  });

  it("refuses an id no kudos can have", async () => {
    expect((await del("x".repeat(65))).status).toBe(400);
  });
});

describe("remove_kudos over MCP", () => {
  it("deletes the wall's copy and the table's", async () => {
    inTable("kud_a");
    fakeDb.write("user_entities", {
      user_id: U,
      kind: "workspace:kudos",
      entity_id: "kud_a",
      payload: kudos("kud_a"),
    });
    const action = registry.get("tool.kudos.remove_kudos")!;
    const run = () =>
      runInWriteUnit(() => action.mcpHandler!({ id: "kud_a" }, makeContext(U, "mcp")));
    expect(await run()).toEqual({ removed: true });
    expect(fakeDb.entity(U, "workspace:kudos", "kud_a")).toMatchObject({ deleted: true });
    expect(fakeDb.kudos("kud_a")).toBeUndefined();
    expect(await run()).toEqual({ removed: false });
  });
});
