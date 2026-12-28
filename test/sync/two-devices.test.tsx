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
import { stateWrites } from "./state-writes";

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
  /** Set: what the phone sends is on its way until it resolves. */
  way: undefined as Promise<void> | undefined,
  /** Set: it is there, and the answer is on its way. */
  back: undefined as Promise<void> | undefined,
  /** Its clock, ahead of the phone's by this much (ms): rises with every write. */
  ahead: 0,
  stamp: () => new Date(Date.now() + ++account.ahead).toISOString(),
};
let channelRow: ((row: Partial<Row> & { store_key: string }) => void) | null = null;

const offline = { data: null, error: { message: "Failed to fetch" } };

/** The account as one page sees it. Once the page is closed, nothing answers it. */
function client(closed: () => boolean): SupabaseClient {
  const never = () => new Promise<never>(() => {});
  const from = () => {
    const q: Record<string, unknown> = {};
    for (const step of ["select", "eq", "is", "in", "gt", "order", "limit"]) q[step] = () => q;
    Object.assign(
      q,
      stateWrites({
        read: () => account.row,
        refuse: () => (account.online ? null : { message: "Failed to fetch" }),
        save: ({ payload, client_id }) => {
          const updated_at = account.stamp();
          account.row = { payload: clone(payload) as Row["payload"], client_id, updated_at };
          account.sent += 1;
          return updated_at;
        },
        arrives: () => (closed() ? never() : account.way),
        answers: () => account.back,
      })
    );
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

/** The PC saves; `told`: this page hears of it ("cut": of a row too big for Realtime to carry). */
function pcSaves(items: Item[], unit = "days", told: boolean | "cut" = false) {
  account.row = { payload: { items, unit }, updated_at: account.stamp(), client_id: "c_pc" };
  const row: Partial<Row> & { store_key: string } = { ...clone(account.row), store_key: KEY };
  if (told === "cut") delete row.payload;
  if (told) channelRow?.(row);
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
    signOut: () => syncEngine.stop(),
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
  Object.assign(account, {
    row: null,
    online: true,
    reads: 0,
    sent: 0,
    hold: null,
    way: undefined,
    back: undefined,
    ahead: 0,
  });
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

  // The owner check takes a second or two, and the tool is there at once.
  it("goes beside them when made before sync runs", async () => {
    const phone = await staleCopy();
    phone.edit((items) => [...items, item("phone")]);
    phone.edit((items) => items.map((i) => (i.id === "phone" ? item("phone", "phone 2") : i)));
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC", "c", "pc", "phone 2"]);
    expect(phone.items().sort()).toEqual(["a, PC", "c", "pc", "phone 2"]);
    expect(phone.unit()).toBe("days");
    expect(Object.keys(localStorage).filter((k) => k.includes("sync:un"))).toEqual([]);
  });

  it("does so when the page was closed before sync ran", async () => {
    const early = await staleCopy();
    early.edit((items) => [...items.filter((i) => i.id !== "c"), item("phone")]);
    early.close();
    const phone = await openPage();
    await phone.signIn();
    await phone.send();
    // c, deleted here, stays deleted, as b does.
    expect(inAccount().sort()).toEqual(["a, PC", "pc", "phone"]);
  });

  it("does so over edits an earlier page never got through", async () => {
    const first = await changedOutOfReach();
    first.close();
    pcSaves([item("a", "a, PC"), item("b"), item("c"), item("pc")]);
    const phone = await openPage();
    phone.edit((items) => [...items, item("early")]);
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC", "c, phone", "early", "pc", "phone"]);
  });

  it("keeps the PC's next change too when what was merged couldn't be sent", async () => {
    const early = await staleCopy();
    early.edit((items) => [...items, item("phone")]);
    account.way = new Promise(() => {});
    await early.signIn();
    void early.send();
    await tick();
    account.way = undefined;
    early.close();
    pcSaves([item("a", "a, PC again"), item("c"), item("pc")]);
    const phone = await openPage();
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC again", "c", "pc", "phone"]);
  });

  it.each([
    ["cleared before the page opened", false],
    ["cleared in another tab, with sync off", true],
  ])("adds to the account from a browser that was %s", async (_, open) => {
    const before = await openPage();
    await before.signIn();
    if (open) before.signOut();
    else before.close();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
    const phone = open ? before : await openPage();
    expect(phone.items()).toEqual([]);
    phone.edit((items) => [...items, item("phone")]);
    await phone.signIn();
    await phone.send();
    expect(inAccount().sort()).toEqual(["a", "b", "c", "phone"]);
  });
});

describe("a row too big for Realtime to carry", () => {
  const saved = [item("a", "a, PC"), item("c"), item("pc")];

  it("is read from the account", async () => {
    const phone = await openPage();
    await phone.signIn();
    pcSaves(saved, "hours", "cut");
    await vi.waitFor(() => expect(phone.items()).toEqual(["a, PC", "c", "pc"]));
    expect(phone.unit()).toBe("hours");
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    expect(inAccount()).toEqual(["a, PC", "c", "pc", "phone"]);
  });

  it("goes together with an edit made here meanwhile", async () => {
    const phone = await openPage();
    await phone.signIn();
    phone.edit((items) => [...items, item("phone")]);
    pcSaves(saved, "days", "cut");
    await tick();
    expect(phone.items()).toContain("phone");
    await phone.send();
    expect(inAccount().sort()).toEqual(["a, PC", "c", "pc", "phone"]);
  });

  it("isn't read again when it is the one just sent from here", async () => {
    const phone = await openPage();
    await phone.signIn();
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    const { reads } = account;
    const { updated_at, client_id } = account.row!;
    channelRow?.({ store_key: KEY, updated_at, client_id });
    await tick();
    expect(account.reads).toBe(reads);
    expect(phone.items()).toEqual(["a", "b", "c", "phone"]);
  });
});

describe("the PC saves and this page hasn't heard of it", () => {
  const saved = [item("a", "a, PC"), item("b"), item("c"), item("pc")];
  const both = ["a, PC", "b", "c", "pc", "phone"];

  it("puts both together when nothing told the page", async () => {
    const phone = await openPage();
    await phone.signIn();
    pcSaves(saved);
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    expect(inAccount().sort()).toEqual(both);
    expect(phone.items().sort()).toEqual(both);
  });

  it("does so while the pull of a waking page is still on its way", async () => {
    const phone = await openPage();
    await phone.signIn();
    pcSaves(saved);
    let answer!: () => void;
    account.hold = new Promise((r) => (answer = r));
    window.dispatchEvent(new Event("focus"));
    await tick();
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    answer();
    await tick();
    await phone.send();
    expect(inAccount().sort()).toEqual(both);
  });

  it("does so when the waking page's pull had failed", async () => {
    const phone = await openPage();
    await phone.signIn();
    account.online = false;
    pcSaves(saved);
    window.dispatchEvent(new Event("focus"));
    await tick();
    account.online = true;
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    expect(inAccount().sort()).toEqual(both);
  });

  it.each([
    ["gets there first", true],
    ["comes after", false],
  ])("does so when the PC's row %s while ours is on its way", async (_, first) => {
    const phone = await openPage();
    await phone.signIn();
    let go!: () => void;
    const way = new Promise<void>((r) => (go = r));
    if (first) account.way = way;
    else account.back = way;
    phone.edit((items) => [...items, item("phone")]);
    const sent = phone.send();
    await tick();
    account.way = account.back = undefined;
    // After ours, the PC has seen the phone's item.
    pcSaves(first ? saved : [...saved, item("phone")], "days", true);
    go();
    await sent;
    await tick();
    expect(inAccount().sort()).toEqual(both);
    expect(phone.items().sort()).toEqual(both);
  });

  it("makes the row again when it was deleted meanwhile", async () => {
    const phone = await openPage();
    await phone.signIn();
    account.row = null;
    phone.edit((items) => [...items, item("phone")]);
    await phone.send();
    expect(inAccount()).toEqual(["a", "b", "c", "phone"]);
  });
});

it("keeps the phone's edit over an older one when the page closed out of reach", async () => {
  const first = await openPage();
  await first.signIn();
  account.online = false;
  pcSaves([item("a"), item("b"), item("c", "c, PC, earlier")]);
  const now = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => now + 2 * 60 * 60_000);
  first.edit((items) => items.map((i) => (i.id === "c" ? item("c", "c, phone, later") : i)));
  await first.send();
  first.close();
  const phone = await openPage();
  await phone.signIn();
  await phone.send();
  expect(inAccount()).toEqual(["a", "b", "c, phone, later"]);
});

/**
 * Two tabs of the phone. One asks for the row and waits; the other takes a
 * newer one, changes it and is closed before that is sent.
 */
describe("a tab whose answer is older than what another tab left behind", () => {
  const both = ["a", "b", "c", "pc", "phone"];

  async function answeredLate(): Promise<{ tab: Page; answer: () => Promise<void> }> {
    const tab = await openPage();
    let release = () => {};
    account.hold = new Promise<void>((r) => (release = r));
    const signedIn = tab.signIn();
    await vi.waitFor(() => expect(account.reads).toBe(1));
    pcSaves([item("a"), item("b"), item("c"), item("pc")]);

    const other = await openPage();
    await other.signIn();
    account.online = false;
    other.edit((items) => [...items, item("phone")]);
    await other.send();
    other.close();
    return {
      tab,
      answer: async () => {
        release();
        await signedIn;
        await tick();
        await tab.send();
      },
    };
  }

  it("reads the row again: the PC's new item isn't taken for a deleted one", async () => {
    const { tab, answer } = await answeredLate();
    await answer();
    expect(inAccount().sort()).toEqual(both);
    expect(tab.items().sort()).toEqual(both);
  });

  it("loses neither side's when an older row is all it can get", async () => {
    const { tab, answer } = await answeredLate();
    const newer = account.row!;
    // The account's copy was put back to one from before.
    account.row = {
      ...newer,
      payload: { items: [item("a"), item("b"), item("c"), item("old")], unit: "days" },
      updated_at: new Date(Date.parse(newer.updated_at) - 60_000).toISOString(),
    };
    await answer();
    expect(inAccount().sort()).toEqual(["a", "b", "c", "old", "pc", "phone"]);
    expect(tab.items().sort()).toEqual(["a", "b", "c", "old", "pc", "phone"]);
  });
});

describe("Clear data in another tab", () => {
  const clear = () => {
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
  };

  it("never empties the account, also while the page reads it before sending", async () => {
    const phone = await changedOutOfReach();
    account.online = true;
    let answer!: () => void;
    account.hold = new Promise((r) => (answer = r));
    const sent = phone.send();
    await tick();
    clear();
    expect(phone.items()).toEqual([]);
    answer();
    await sent;
    expect(inAccount()).toEqual(["a", "b", "c"]);
  });

  it("leaves no word of the edits it cleared", async () => {
    const phone = await changedOutOfReach();
    localStorage.clear();
    phone.close();
    expect(Object.keys(localStorage).filter((k) => k.includes("unsent"))).toEqual([]);
  });
});

/** What the browser does after a save: the other tab reads it. */
const told = () =>
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: KEY,
      newValue: localStorage.getItem(KEY),
      storageArea: localStorage,
    })
  );

it("keeps the edit another tab is still sending when a tool opens beside it", async () => {
  const one = await openPage();
  await one.signIn();
  let go!: () => void;
  account.way = new Promise((r) => (go = r));
  one.edit((items) => [...items, item("one")]);
  const slow = one.send();
  await tick();
  account.way = undefined;
  const two = await openPage();
  expect(two.items()).toEqual(["a", "b", "c", "one"]);
  await two.signIn();
  two.edit((items) => [...items, item("two")]);
  told();
  await two.send();
  told();
  go();
  await slow;
  await one.send();
  await tick();
  expect(inAccount()).toEqual(["a", "b", "c", "one", "two"]);
});

it("doesn't undo what another tab sent with an answer read before it", async () => {
  const one = await openPage();
  await one.signIn();
  const two = await openPage();
  await two.signIn();
  account.online = false;
  one.edit((items) => items.map((i) => (i.id === "a" ? item("a", "a, renamed") : i)));
  told();
  two.edit((items) => [...items, item("new")]);
  told();
  await one.send();
  await two.send();
  account.online = true;
  // Both read the account; the second tab's answer is slow.
  let answer!: () => void;
  account.hold = new Promise((r) => (answer = r));
  const slow = two.send();
  await tick();
  await one.send();
  told();
  channelRow?.({ ...clone(account.row!), store_key: KEY });
  answer();
  await slow;
  told();
  one.edit((items) => [...items, item("later")]);
  told();
  await one.send();
  await two.send();
  await tick();
  const all = ["a, renamed", "b", "c", "new", "later"];
  expect([one.items(), two.items(), inAccount()]).toEqual([all, all, all]);
});

it("knows its own first row when an answer from before it comes in", async () => {
  account.row = null;
  const phone = await openPage();
  await phone.signIn();
  let answer!: () => void;
  account.hold = new Promise((r) => (answer = r));
  window.dispatchEvent(new Event("focus"));
  await tick();
  phone.edit(() => [item("x"), item("y")]);
  await phone.send();
  answer();
  await tick();
  // The PC deletes y and renames x; this page didn't hear.
  account.ahead += 60_000;
  pcSaves([item("x", "x, PC")], "points");
  phone.edit((items) => [...items, item("z")]);
  await phone.send();
  expect(inAccount().sort()).toEqual(["x, PC", "z"]);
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
