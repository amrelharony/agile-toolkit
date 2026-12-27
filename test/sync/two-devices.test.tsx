/**
 * The owner's phone and PC both change one tool: neither loses its changes.
 *
 * A tool is one row in the account. A page that still had an edit to send
 * sent its whole copy over whatever the other device had saved since, and
 * that device then took it: the PC's work was gone from both. It happened
 * after the phone had been out of reach, when a tool was changed before its
 * first pull had answered, and when it was opened without a connection.
 *
 * Real paths: createPersistedStore and the real sync engine. Only the
 * account is a double, and "the other device" is a row it is given.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

type Item = { id: string; title: string };
type Row = { payload: { items: Item[]; unit: string }; updated_at: string; client_id: string };
type Page = Awaited<ReturnType<typeof openPage>>;

const NAME = "two-devices";
const KEY = `agile-toolkit:${NAME}`;
const item = (id: string, title = id): Item => ({ id, title });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The account: one row, a clock, and a line that can be cut. */
const account = {
  row: null as Row | null,
  online: true,
  reads: 0,
  sent: 0,
  /** Set: the next read's answer waits for it. */
  hold: null as Promise<void> | null,
  /** Its clock, ahead of the phone's by this much (ms): rises with every write. */
  ahead: 0,
  stamp: () => new Date(Date.now() + ++account.ahead).toISOString(),
};
let channelRow: ((row: Row & { store_key: string }) => void) | null = null;

const offline = { data: null, error: { message: "Failed to fetch" } };

/** The account as one page sees it. Once the page is closed, nothing answers it. */
function client(closed: () => boolean): SupabaseClient {
  const never = () => new Promise<never>(() => {});
  const from = () => {
    let sending: Row | null = null;
    const q: Record<string, unknown> = {};
    for (const step of ["select", "eq", "is", "in", "gt", "order", "limit"]) q[step] = () => q;
    q.upsert = (row: Row) => {
      sending = row;
      return q;
    };
    q.maybeSingle = async () => {
      if (closed()) return never();
      account.reads += 1;
      if (!account.online) return offline;
      const answer = { data: account.row && clone(account.row), error: null };
      const hold = account.hold;
      account.hold = null;
      await hold;
      return answer;
    };
    q.single = async () => {
      if (closed()) return never();
      if (!account.online) return offline;
      const updated_at = account.stamp();
      const { payload, client_id } = sending!;
      account.row = { payload: clone(payload), client_id, updated_at };
      account.sent += 1;
      return { data: { updated_at }, error: null };
    };
    q.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
    return q;
  };
  const channel = {
    topic: "realtime:user-sync:owner-1",
    on: (_: string, filter: { table: string }, cb: (p: unknown) => void) => {
      if (filter.table === "user_state") {
        channelRow = (row) => cb({ eventType: "UPDATE", new: row, old: null });
      }
      return channel;
    },
    subscribe: () => channel,
  };
  return {
    from,
    channel: () => channel,
    getChannels: () => [],
    removeChannel: async () => "ok",
  } as unknown as SupabaseClient;
}

/** The PC saves; `told`: this page hears of it. */
function pcSaves(items: Item[], unit = "days", told = false) {
  account.row = { payload: { items, unit }, updated_at: account.stamp(), client_id: "c_pc" };
  if (told) channelRow?.({ ...clone(account.row), store_key: KEY });
}

const pages: { stop: () => void }[] = [];

/** A page load on the phone, with what its browser has saved. */
async function openPage() {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { createPersistedStore } = await import("@/lib/stores/create-persisted-store");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const store = createPersistedStore(NAME, { items: [] as Item[], unit: "points" });
  void store.persist.rehydrate();
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  pages.push(syncEngine);
  let closed = false;
  const items = () => store.getState().items.map((i) => i.title);
  return {
    items,
    unit: () => store.getState().unit,
    edit: (change: (items: Item[]) => Item[]) =>
      store.setState({ items: change(store.getState().items) }),
    signIn: () =>
      syncEngine.start(
        client(() => closed),
        "owner-1"
      ),
    send: () => syncEngine.flushAllNow(),
    /** The page is closed; nothing it still had to do is done. */
    close: () => {
      closed = true;
      window.dispatchEvent(new Event("pagehide"));
      account.online = true;
    },
  };
}

const inAccount = () => account.row!.payload.items.map((i) => i.title);
const tick = () => new Promise<void>((r) => setTimeout(r, 10));

beforeEach(() => {
  localStorage.clear();
  Object.assign(account, { row: null, online: true, reads: 0, sent: 0, hold: null, ahead: 0 });
  channelRow = null;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  pcSaves([item("a"), item("b"), item("c")]);
});

afterEach(async () => {
  pages.splice(0).forEach((p) => p.stop());
  await tick();
  vi.restoreAllMocks();
});

/** The phone, changed out of reach: b deleted, c renamed, one added. */
async function changedOutOfReach(): Promise<Page> {
  const phone = await openPage();
  await phone.signIn();
  account.online = false;
  phone.edit((items) => [
    ...items.filter((i) => i.id !== "b").map((i) => (i.id === "c" ? item("c", "c, phone") : i)),
    item("phone"),
  ]);
  await phone.send();
  return phone;
}

describe("a phone out of reach while the PC works", () => {
  it("puts both sides' changes together when it is back, deletions included", async () => {
    const phone = await changedOutOfReach();
    pcSaves([item("a", "a, PC"), item("b"), item("c"), item("pc")], "hours");
    account.online = true;
    await phone.send();
    const both = ["a, PC", "c, phone", "phone", "pc"];
    expect(inAccount().sort()).toEqual([...both].sort());
    expect(phone.items().sort()).toEqual([...both].sort());
    // A setting nobody touched on the phone is the PC's.
    expect(phone.unit()).toBe("hours");
  });

  it.each([
    ["the PC's, made an hour after the phone's", 60 * 60_000, "c, PC"],
    ["the phone's, made after the PC's", 0, "c, phone"],
  ])("keeps the later edit to one item: %s", async (_, after, kept) => {
    const phone = await changedOutOfReach();
    account.ahead += after;
    pcSaves([item("a"), item("b"), item("c", "c, PC"), item("pc")]);
    account.online = true;
    await phone.send();
    expect(inAccount().sort()).toEqual(["a", kept, "pc", "phone"]);
  });

  it("does so when the page wakes, too", async () => {
    const phone = await changedOutOfReach();
    pcSaves([item("a"), item("b"), item("c"), item("pc")]);
    account.online = true;
    window.dispatchEvent(new Event("focus"));
    await tick();
    expect(phone.items()).toContain("pc");
    expect(phone.items()).not.toContain("b");
  });

  it("does so at the next load when the page was closed first", async () => {
    const first = await changedOutOfReach();
    first.close();
    pcSaves([item("a", "a, PC"), item("b"), item("c"), item("pc")]);
    const phone = await openPage();
    expect(phone.items()).toEqual(["a", "c, phone", "phone"]);
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC", "c, phone", "pc", "phone"]);
    // Nothing is left on record once it is sent.
    expect(Object.keys(localStorage).filter((k) => k.includes("unsent"))).toEqual([]);
  });
});

describe("an edit made before the page knows the account's row", () => {
  /** The phone's saved copy is from before the PC's last changes. */
  async function staleCopy() {
    const before = await openPage();
    await before.signIn();
    before.close();
    pcSaves([item("a", "a, PC"), item("c"), item("pc")]);
    return openPage();
  }

  it("goes beside the PC's changes when made during the first pull", async () => {
    const phone = await staleCopy();
    let answer!: () => void;
    account.hold = new Promise((r) => (answer = r));
    const started = phone.signIn();
    await tick();
    phone.edit((items) => [...items, item("phone")]);
    answer();
    await started;
    await phone.send();
    // b, which the PC deleted, stays deleted.
    expect(inAccount().sort()).toEqual(["a, PC", "c", "pc", "phone"]);
  });

  it("goes beside them when the tool was opened without a connection", async () => {
    const phone = await staleCopy();
    account.online = false;
    await phone.signIn();
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    account.online = true;
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC", "c", "pc", "phone"]);
    expect(phone.items().sort()).toEqual(["a, PC", "c", "pc", "phone"]);
  });
});

it("takes in the PC's change that comes in the second an edit waits", async () => {
  const phone = await openPage();
  await phone.signIn();
  phone.edit((items) => [...items, item("phone")]);
  pcSaves([item("a"), item("b"), item("c"), item("pc")], "days", true);
  await phone.send();
  expect(inAccount().sort()).toEqual(["a", "b", "c", "pc", "phone"]);
});

it("reads the account no more than before while nothing was missed", async () => {
  const phone = await openPage();
  await phone.signIn();
  const { reads } = account;
  for (const id of ["1", "2", "3"]) {
    phone.edit((items) => [...items, item(id)]);
    await phone.send();
  }
  expect(account.sent).toBe(3);
  expect(account.reads).toBe(reads);
});

describe("a page left within the second an edit waits", () => {
  const hide = (state: "hidden" | "visible") => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("sends the edit as it goes out of sight", async () => {
    const phone = await openPage();
    await phone.signIn();
    phone.edit((items) => [...items, item("phone")]);
    hide("hidden");
    await tick();
    expect(inAccount()).toContain("phone");
    expect(Object.keys(localStorage).filter((k) => k.includes("unsent"))).toEqual([]);
  });

  it("doesn't put it over the PC's later edit when it landed after all", async () => {
    const first = await openPage();
    await first.signIn();
    first.edit((items) => [...items.filter((i) => i.id !== "a"), item("c2", "c2, phone")]);
    // It gets there, and the page is gone before it hears so.
    const phones = [item("b"), item("c"), item("c2", "c2, phone")];
    first.close();
    // The PC goes on from the phone's copy.
    pcSaves([...phones.slice(0, 2), item("c2", "c2, then the PC")]);
    const phone = await openPage();
    await phone.signIn();
    await phone.send();
    expect(inAccount()).toEqual(["b", "c", "c2, then the PC"]);
    expect(phone.items()).toEqual(inAccount());
    expect(Object.keys(localStorage).filter((k) => k.includes("unsent"))).toEqual([]);
  });

  it("sends it at the next load when the system ended the page first", async () => {
    const first = await openPage();
    await first.signIn();
    first.edit((items) => [...items, item("phone")]);
    account.online = false;
    hide("hidden");
    first.close();
    pcSaves([item("a"), item("c"), item("pc")]);
    hide("visible");
    const phone = await openPage();
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a", "c", "pc", "phone"]);
  });
});
