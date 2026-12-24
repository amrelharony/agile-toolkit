import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";
import { installSignalBridge, uninstallSignalBridge } from "@/lib/signals/signal-bridge";
import { __resetSignalBus, subscribeSignals } from "@/lib/signals/signal-bus";
import { syncEngine } from "@/lib/sync/engine";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";
import {
  __resetKudosCloudSync,
  installKudosCloudSync,
  removeKudosFromCloud,
} from "@/lib/kudos/cloud-sync";
import { fakeDb } from "../mcp/fake-sync-tables";

/**
 * A kudos a squad guest sends while the owner's Kudos page is closed is
 * saved in the kudos table, and nothing ever read it from there onto the
 * owner's wall. The bridge, the loader, the store and the route are the real
 * ones, over an in-memory table.
 */

const h = vi.hoisted(() => ({ gate: true, path: "/kudos" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => h.path,
}));
vi.mock("@/lib/sync/owner-sync-gate", () => ({ useOwnerSyncGate: () => h.gate }));
vi.mock("@/lib/auth/require-user", async () => {
  const db = (await import("../mcp/fake-sync-tables")).fakeDb;
  return { requireAuthorizedUser: async () => ({ user: { id: "u1" }, supabase: db.client() }) };
});
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
}));

import { GET } from "@/app/api/kudos/route";
import { GuestKudosClient } from "@/app/(guest)/guest/kudos/[entityId]/guest-kudos-client";
import { KudosOwnerBridge } from "@/lib/kudos/owner-bridge";

const U = "u1";
const OMAR = "3f2b8c1e-9a4d-4c55-8f10-2d7e6b9a1c33";
/** A row of the kudos table, as the guest route writes it. */
const row = (id: string, day: number, over: Record<string, unknown> = {}) => ({
  id,
  owner_id: U,
  squad_id: "squad-1",
  theme: "open-thank-you",
  to_name: "Sara",
  to_profile_id: null,
  from_name: "Omar",
  from_profile_id: OMAR,
  message: `Card ${id}`,
  sent_at: `2026-12-0${day}T09:00:00+00:00`,
  version: 2,
  reactions: [],
  ...over,
});
const mine = (id: string, day: number): Kudos => ({
  id,
  version: 2,
  theme: "open-thank-you",
  toName: "Sara",
  fromName: "Mia",
  message: `Card ${id}`,
  sentAt: `2026-12-0${day}T10:00:00.000Z`,
});

const wall = () => (useWorkspaceStore.getState().kudos ?? []).map((k) => k.id);
/** Waits for the wall to hold these: loading takes a few turns, more on a busy machine. */
const wallIs = (ids: string[]) => waitFor(() => expect(wall()).toEqual(ids));
const wait = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
let requests: string[];
let ready: Promise<void>;

beforeAll(async () => {
  // workspace-store lazy-imports the sync registry; wait for it here.
  await import("@/lib/sync/register");
});
beforeEach(() => {
  h.gate = true;
  h.path = "/kudos";
  requests = [];
  ready = Promise.resolve();
  fakeDb.reset();
  __resetSignalBus();
  __resetKudosCloudSync();
  useWorkspaceStore.setState({ kudos: [] });
  vi.spyOn(syncEngine, "whenReady").mockImplementation(() => ready);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      requests.push(`${init?.method ?? "GET"} ${url}`);
      if (init?.method === "DELETE") return new Response(null, { status: 503 });
      if (init?.method) return Response.json({ ok: true });
      return GET({ url: `http://localhost${url}` } as NextRequest);
    })
  );
});
afterEach(() => {
  uninstallSignalBridge();
  __resetKudosCloudSync();
  useWorkspaceStore.setState({ kudos: [] });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the owner's wall", () => {
  it("shows the cards guests sent while it was closed, among the others by date", async () => {
    useWorkspaceStore.setState({ kudos: [mine("kud_mine", 3)] });
    fakeDb.write("kudos", row("kud_late", 4));
    fakeDb.write("kudos", row("kud_early", 2));
    // The sender has left the squad since: the card keeps only its squad.
    fakeDb.write("kudos", row("kud_left", 5, { from_profile_id: null }));
    fakeDb.write("kudos", row("kud_mine", 3, { squad_id: null, from_profile_id: null }));
    render(<KudosOwnerBridge />);
    await wallIs(["kud_early", "kud_mine", "kud_late", "kud_left"]);
    expect(useWorkspaceStore.getState().kudos![0]).toMatchObject({
      fromName: "Omar",
      fromProfileId: OMAR,
      sentAt: "2026-12-02T09:00:00.000Z",
    });
  });

  it("takes them in quietly: no sound, beacon or XP, and nothing posted back", async () => {
    installSignalBridge();
    const heard: string[] = [];
    subscribeSignals(["kudos.sent", "kudos.received"], (s) => heard.push(s.kind));
    fakeDb.write("kudos", row("kud_a", 2));
    render(<KudosOwnerBridge />);
    await wallIs(["kud_a"]);
    await wait();
    expect(heard).toEqual([]);
    expect(requests.filter((r) => !r.startsWith("GET"))).toEqual([]);
    // One that arrives live still counts.
    act(() =>
      useWorkspaceStore.getState().upsertKudos({
        ...mine("kud_b", 5),
        fromProfileId: OMAR,
        sentAt: new Date().toISOString(),
      })
    );
    await wait();
    expect(heard).toEqual(["kudos.sent", "kudos.received"]);
  });

  it("is as quiet about them in the owner's other tabs and devices", async () => {
    installSignalBridge();
    const heard: string[] = [];
    subscribeSignals(["kudos.sent", "kudos.received"], (s) => heard.push(s.kind));
    // They get the store the first tab saved, or its rows from the account.
    act(() =>
      useWorkspaceStore.setState({ kudos: [{ ...mine("kud_a", 2), fromProfileId: OMAR }] })
    );
    await wait();
    expect(heard).toEqual([]);
  });

  it("leaves out a card the owner removed, on this device or another", async () => {
    installKudosCloudSync();
    fakeDb.write("kudos", row("kud_removed_there", 2));
    fakeDb.write("user_entities", {
      user_id: U,
      kind: "workspace:kudos",
      entity_id: "kud_removed_there",
      payload: {},
      deleted: true,
    });
    // Removed here, and the server couldn't be reached yet.
    fakeDb.write("kudos", row("kud_removed_here", 3));
    removeKudosFromCloud({ ...mine("kud_removed_here", 3), fromProfileId: OMAR });
    fakeDb.write("kudos", row("kud_kept", 4));
    render(<KudosOwnerBridge />);
    await wallIs(["kud_kept"]);
  });

  it("leaves out a card removed while it was asking", async () => {
    useWorkspaceStore.setState({ kudos: [{ ...mine("kud_a", 2), fromProfileId: OMAR }] });
    const answer = Response.json({ kudos: [{ ...mine("kud_a", 2), fromProfileId: OMAR }] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        useWorkspaceStore.getState().removeKudos("kud_a");
        return answer;
      })
    );
    render(<KudosOwnerBridge />);
    await wallIs([]);
    await wait();
    expect(wall()).toEqual([]);
  });

  it("asks again on coming back to the tab, and on coming to /kudos", async () => {
    h.path = "/standup";
    const view = render(<KudosOwnerBridge />);
    await wait();
    fakeDb.write("kudos", row("kud_a", 2));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wallIs(["kud_a"]);
    fakeDb.write("kudos", row("kud_b", 3));
    h.path = "/kudos";
    view.rerender(<KudosOwnerBridge />);
    await wallIs(["kud_a", "kud_b"]);
  });

  it("waits until the account's own copy is read, and stops when the owner signs out", async () => {
    let arrived = () => {};
    ready = new Promise<void>((resolve) => (arrived = resolve));
    fakeDb.write("kudos", row("kud_a", 2));
    const view = render(<KudosOwnerBridge />);
    await wait();
    expect(requests).toEqual([]);
    h.gate = false;
    view.rerender(<KudosOwnerBridge />);
    arrived();
    await wait();
    expect(requests).toEqual([]);
    expect(wall()).toEqual([]);
  });
});

describe("a guest's send", () => {
  let answer: (kudos: Kudos) => Response | Promise<Response>;
  const send = async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        url === "/api/guest/kudos"
          ? answer(JSON.parse(String(init!.body)) as Kudos)
          : Response.json({ profiles: [{ id: "p-sara", displayName: "Sara", color: "#123456" }] })
      )
    );
    const { container } = render(
      <GuestKudosClient
        entityId="workspace"
        role="editor"
        roomKey={null}
        profile={{
          id: OMAR,
          displayName: "Omar",
          color: "#123456",
          squadId: "squad-1",
          squadOwnerId: U,
        }}
      />
    );
    fireEvent.change(await screen.findByLabelText("To"), { target: { value: "squad:p-sara" } });
    fireEvent.change(screen.getByLabelText("Thank you for"), { target: { value: "The demo" } });
    fireEvent.click(screen.getByRole("button", { name: /send kudos/i }));
    await wait();
    return { onWall: () => container.querySelectorAll('[data-kudos-id^="kud_"]').length };
  };
  const refuse = (status: number, error: string) => () => Response.json({ error }, { status });

  it("is on the wall once it is saved", async () => {
    answer = () => Response.json({ ok: true });
    const sent = await send();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Thank you for")).toHaveValue("");
    // The form's own preview is one of them.
    expect(sent.onWall()).toBe(2);
  });

  it.each([
    [
      "a sixth to one person in a day",
      refuse(429, "fairness_window_exceeded"),
      /five kudos to Sara/,
    ],
    ["too many at once", refuse(429, "rate_limited"), /Wait a minute/],
    ["an invite that has ended", refuse(403, "no_active_invite"), /invite to this wall has ended/],
    ["an invite that only reads now", refuse(403, "role_forbidden"), /only lets you read/],
    ["a clock that is ahead", refuse(400, "sent_at_in_future"), /clock is ahead/],
    ["a server error", refuse(500, "server_error"), /Couldn't send your kudos/],
    ["no connection", () => Promise.reject(new TypeError("offline")), /Couldn't send your kudos/],
  ])("says so when it is refused: %s", async (_why, refused, words) => {
    answer = refused;
    const sent = await send();
    expect(screen.getByRole("alert")).toHaveTextContent(words);
    // Not shown as sent, and nothing to type again.
    expect(sent.onWall()).toBe(1);
    expect(screen.getByLabelText("Thank you for")).toHaveValue("The demo");
  });

  it("sent again after its answer got lost is one kudos, not two", async () => {
    const saved = new Set<string>();
    let online = false;
    answer = (kudos) => {
      saved.add(kudos.id);
      return online ? Response.json({ ok: true }) : Promise.reject(new TypeError("offline"));
    };
    const sent = await send();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    online = true;
    const again = screen.getByRole("button", { name: /send kudos/i });
    fireEvent.click(again);
    await wait();
    expect(sent.onWall()).toBe(2);
    expect(saved.size).toBe(1);
    // The next card is a new one, even with the same words.
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "squad:p-sara" } });
    fireEvent.change(screen.getByLabelText("Thank you for"), { target: { value: "The demo" } });
    fireEvent.click(again);
    await wait();
    expect(saved.size).toBe(2);
  });
});
