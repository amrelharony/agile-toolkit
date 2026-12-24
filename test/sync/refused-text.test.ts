/**
 * Half an emoji, left where a text was cut to its length, or a NUL out of a
 * pasted file: Postgres refuses a jsonb with either in it, and with it the
 * whole request. One such story kept every story out of the account, and one
 * such message kept Amr's answer from being saved. They go without it now.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { strictCloud, type StrictCloud } from "./strict-cloud";

const auth = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/auth/supabase-browser", () => ({ getAuthBrowserClient: () => auth.client }));

import { makeBlobAdapter } from "@/lib/sync/blob-adapter";
import { makeEntityAdapter } from "@/lib/sync/entity-adapter";
import { pushEvents } from "@/lib/history/sync";
import type { HistoryEvent } from "@/lib/history/types";

const OWNER = "00000000-0000-0000-0000-000000000001";
/** "Ship the 🚀" cut one unit short. */
const CUT = "Ship the \ud83d";

let cloud: StrictCloud;
beforeEach(() => {
  window.localStorage.clear();
  cloud = strictCloud();
  auth.client = cloud.client;
});

describe("text the database can't hold", () => {
  it("doesn't keep a collection out of the account", async () => {
    const stories = [
      { id: "s1", title: CUT },
      { id: "s2", title: "Pasted\u0000 title, 🚀 whole" },
      { id: "s3", title: "Plain" },
    ];
    const adapter = makeEntityAdapter({
      kind: "workspace:story",
      getEntities: () => stories,
      setEntities: () => {},
    });
    adapter.markDirty();
    await adapter.push(cloud.client, OWNER);
    expect(Object.fromEntries(cloud.held)).toEqual({
      s1: { id: "s1", title: "Ship the " },
      s2: { id: "s2", title: "Pasted title, 🚀 whole" },
      s3: { id: "s3", title: "Plain" },
    });
    expect(adapter.hasPendingWrites()).toBe(false);
  });

  it("nor a tool's saved state", async () => {
    const adapter = makeBlobAdapter({
      storeKey: "agile-toolkit:picker",
      getSnapshot: () => ({ lists: [{ id: "l1", names: [CUT, "Salma"] }] }),
      setSnapshot: () => {},
    });
    adapter.markDirty();
    await adapter.push(cloud.client, OWNER);
    expect(cloud.held.get("agile-toolkit:picker")).toEqual({
      lists: [{ id: "l1", names: ["Ship the ", "Salma"] }],
    });
  });

  it("nor the log of what was done", async () => {
    const event = (id: string, text: string) =>
      ({
        id,
        clientEventId: id,
        clientId: "tab",
        toolRunId: "run",
        userId: OWNER,
        toolId: "retro",
        action: "card_added",
        payload: { text },
        isMilestone: false,
        occurredAt: "2026-12-01T10:00:00.000Z",
        syncedAt: null,
      }) as HistoryEvent;
    expect(await pushEvents([event("e1", CUT), event("e2", "Plain")], OWNER)).toEqual(["e1", "e2"]);
    expect(cloud.held.get("e1")).toEqual({ text: "Ship the " });
  });
});
