/**
 * An event the database won't take: details over 32 KB, or a time ahead of
 * the server's (a clock set some minutes fast). The log goes up in requests
 * of 100, each taken or refused whole, and before it is read from the
 * account: one such event kept all the others out, and what was done on
 * another device from being read here.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { HistoryEvent } from "@/lib/history/types";
import { strictCloud, type StrictCloud } from "../sync/strict-cloud";

const OWNER = "00000000-0000-0000-0000-000000000001";
const h = vi.hoisted(() => ({
  user: { id: "00000000-0000-0000-0000-000000000001" },
  client: null as unknown,
  pulled: [] as unknown[],
}));

vi.mock("@/lib/sync/owner-sync-gate", () => ({ useOwnerSyncGate: () => true }));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuth: () => ({ status: "authenticated", user: h.user }),
}));
vi.mock("@/lib/auth/supabase-browser", () => ({ getAuthBrowserClient: () => h.client }));
vi.mock("@/lib/history/sync", async (original) => ({
  ...(await original<typeof import("@/lib/history/sync")>()),
  pullEvents: async () => h.pulled,
  subscribeToHistory: () => () => {},
}));

import { HistorySyncProvider } from "@/lib/history/sync-provider";
import { useHistoryStore } from "@/lib/history/history-store";
import { pushEvents } from "@/lib/history/sync";

const event = (id: string, over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id,
  clientEventId: id,
  clientId: "tab",
  toolRunId: "run",
  userId: OWNER,
  toolId: "retro",
  action: "card_added",
  payload: { text: `Card ${id}` },
  isMilestone: false,
  occurredAt: "2026-12-01T10:00:00.000Z",
  syncedAt: null,
  ...over,
});
const tooBig = event("big", { payload: { text: "a".repeat(33_000) } });
const ahead = () => event("ahead", { occurredAt: new Date(Date.now() + 3_600_000).toISOString() });

let cloud: StrictCloud;
beforeEach(() => {
  window.localStorage.clear();
  cloud = strictCloud();
  h.client = cloud.client;
  h.pulled = [event("from-phone", { syncedAt: "2026-12-02T10:00:00.000Z" })];
  useHistoryStore.setState({ events: [], lastSyncAt: null, syncStatus: "idle" });
});

describe("an event the account refuses", () => {
  it("keeps neither the others out of it nor its own from being read", async () => {
    useHistoryStore.setState({ events: [event("e1"), tooBig, event("e2"), ahead()] });
    render(<HistorySyncProvider>{null}</HistorySyncProvider>);
    await waitFor(() => expect(useHistoryStore.getState().lastSyncAt).not.toBeNull());

    expect(Array.from(cloud.held.keys()).sort()).toEqual(["e1", "e2"]);
    const { events, syncStatus } = useHistoryStore.getState();
    expect(events.find((e) => e.id === "from-phone")).toBeDefined();
    expect(events.filter((e) => !e.syncedAt).map((e) => e.id)).toEqual(["big", "ahead"]);
    // The History page still says that not everything went up.
    expect(syncStatus).toBe("error");

    // What is done next goes by itself.
    cloud.writes.length = 0;
    useHistoryStore.getState().addEvent(event("e3"));
    await waitFor(() => expect(cloud.held.has("e3")).toBe(true), { timeout: 5_000 });
    expect(cloud.writes).toEqual([1]);
    expect(useHistoryStore.getState().syncStatus).toBe("error");

    // With the log cleared nothing is held back, so there is no error to show.
    useHistoryStore.getState().clearAll();
    useHistoryStore.getState().addEvent(event("e4"));
    await waitFor(() => expect(cloud.held.has("e4")).toBe(true), { timeout: 5_000 });
    await waitFor(() => expect(useHistoryStore.getState().syncStatus).toBe("idle"));
  });

  it("costs no more than a request's worth of tries when it refuses them all", async () => {
    const all = Array.from({ length: 250 }, (_, i) => ({ ...ahead(), clientEventId: `e${i}` }));
    const refused = new Set<string>();
    expect(await pushEvents(all, OWNER, refused)).toEqual([]);
    expect(refused.size).toBe(100);
    expect(cloud.writes.length).toBe(199);
  });
});
