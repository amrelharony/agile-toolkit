/**
 * Work the owner's account refuses for good (over a limit, or a name its
 * rules don't take) was only a line in the console: the owner found out on
 * another device that it had never left this one. The banner at the top of
 * every page says so now, for as long as it is true.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("@/lib/data/download-backup", () => ({ downloadBackup: vi.fn() }));

import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import { downloadBackup } from "@/lib/data/download-backup";
import { syncEngine, type SyncAdapter } from "@/lib/sync/engine";
import { refusedNames } from "@/lib/sync/refused";

const channel = { on: () => channel, subscribe: () => channel };
const client = {
  getChannels: () => [],
  channel: () => channel,
  removeChannel: async () => "ok",
} as unknown as SupabaseClient;

/** What a push of each adapter comes back with; null is a push that lands. */
const answers = new Map<string, { code?: string } | null>();
const registered: string[] = [];

async function edit(id: string, answer: { code?: string } | null): Promise<void> {
  answers.set(id, answer);
  if (!registered.includes(id)) {
    registered.push(id);
    const adapter: SyncAdapter = {
      id,
      realtimeTable: "user_entities",
      pull: async () => {},
      push: async () => {
        const error = answers.get(id);
        if (error) throw error;
      },
      onRemote: () => {},
      hasPendingWrites: () => false,
    };
    syncEngine.register(adapter);
    // Its first pull, before which nothing is pushed.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Every adapter's push, and what it changed on the page. */
const push = () => act(async () => syncEngine.flushAllNow());

const REFUSED = { code: "23514" };
const STORY = "entity:workspace:story";
const HEALTH = "entity:workspace:healthCheck";

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await syncEngine.start(client, "u1");
});

afterEach(() => {
  cleanup();
  act(() => syncEngine.stop());
  registered.splice(0).forEach((id) => syncEngine.unregister(id));
  answers.clear();
  vi.restoreAllMocks();
});

describe("work the account refused", () => {
  it("is said at the top of the page, by name, with a backup to download", async () => {
    render(<StorageHealthBanner />);
    await edit(STORY, REFUSED);
    await edit("blob:agile-toolkit:picker", null);
    await push();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your account refused some of your changes. They're saved in this browser only, so your other devices won't have them: story. Download a backup to keep them safe."
    );
    fireEvent.click(screen.getByRole("button", { name: /Download backup/ }));
    expect(downloadBackup).toHaveBeenCalled();
  });

  it("goes once the account takes it", async () => {
    render(<StorageHealthBanner />);
    await edit(STORY, REFUSED);
    await push();
    await edit(STORY, null);
    await push();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays away when closed, until something else is refused", async () => {
    render(<StorageHealthBanner />);
    await edit(STORY, REFUSED);
    await push();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss account warning" }));
    await push();
    expect(screen.queryByRole("alert")).toBeNull();
    await edit(HEALTH, { code: "22P05" });
    await push();
    expect(screen.getByRole("alert")).toHaveTextContent("story, health check.");
  });

  it("stays as it was while a push waits behind one still on the wire", async () => {
    render(<StorageHealthBanner />);
    let land = () => {};
    let onTheWire = false;
    registered.push(STORY);
    syncEngine.register({
      id: STORY,
      realtimeTable: "user_entities",
      pull: async () => {},
      // As the adapters do: a push that finds one on the wire leaves it to that one.
      push: async () => {
        if (onTheWire) return;
        onTheWire = true;
        await new Promise<void>((resolve) => (land = resolve));
        onTheWire = false;
        throw REFUSED;
      },
      onRemote: () => {},
      hasPendingWrites: () => false,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const slowly = async (meanwhile = async () => {}) => {
      const first = syncEngine.flushAllNow();
      await meanwhile();
      land();
      await act(async () => first);
    };
    await slowly();
    await slowly(async () => {
      await push();
      expect(screen.getByRole("alert")).toHaveTextContent("story");
    });

    fireEvent.click(screen.getByRole("button", { name: "Dismiss account warning" }));
    await slowly(push);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("isn't a lost connection, which is tried again", async () => {
    render(<StorageHealthBanner />);
    await edit(STORY, { code: "" });
    await push();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(syncEngine.isPushScheduled(STORY)).toBe(true);
  });

  it("isn't said to whoever is there after a sign-out", async () => {
    render(<StorageHealthBanner />);
    await edit(STORY, REFUSED);
    await push();
    act(() => syncEngine.stop());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the names it gives", () => {
  it("are words, three at most", () => {
    expect(refusedNames(["blob:agile-toolkit:retro-plan", "blob:agile-toolkit:picker"])).toBe(
      "retro plan, picker"
    );
    expect(refusedNames([STORY, HEALTH, "entity:workspace:okr", "a", "b"])).toBe(
      "story, health check, okr and 2 more"
    );
  });
});
