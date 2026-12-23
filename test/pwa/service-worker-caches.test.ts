// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * The real public/sw.js against an in-memory Cache Storage, a stub network, a
 * clock the test moves, and fetch events that record what the worker hands
 * to waitUntil. Each cache operation can be made to fail, never settle, or
 * wait for the test.
 */
const ORIGIN = "https://agile.test";
const SOURCE = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
const PAGES = "at-pages-v2";
const TIMES = "at-page-times-v2";
const DAY = 24 * 60 * 60 * 1000;

type FakeRequest = { method: string; url: string; mode: string; offline: boolean };
type FakeResponse = {
  name: string;
  ok: true;
  type: "basic";
  headers: Headers;
  clone(): FakeResponse;
};
type Answer = FakeResponse | Response;
type Op = "open" | "match" | "put" | "keys";
/** An operation on every cache, or on one cache by name ("put at-page-times-v2"). */
type Where = Op | `${Op} ${string}`;
type Fault = "reject" | "hang" | Promise<void>;
type Listener = (event: unknown) => void;

/**
 * A response as the server sends it. Its Date is years off, as a CDN's cached
 * copy or a wrong server clock can be: the worker must go by its own clock.
 */
const response = (name: string): FakeResponse => ({
  name,
  ok: true,
  type: "basic",
  headers: new Headers({ Date: "Mon, 01 Jan 2018 00:00:00 GMT" }),
  clone() {
    return this;
  },
});

/** A request, as the worker passes one or the cache lists one, or its URL. */
type Key = { url: string } | string;
const urlOf = (key: Key) => (typeof key === "string" ? key : key.url);
const withoutQuery = (url: string) => url.split("?")[0];
/** Cache Storage tells addresses apart without their fragments. */
const withoutFragment = (url: string) => url.split("#")[0];
const chunk = (file: string) => `/_next/static/chunks/${file}`;

/** A promise the test resolves when it chooses. */
function gate() {
  let open!: () => void;
  const shut = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { shut, open };
}

/** Lets every pending promise callback run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Whether a promise has settled by now. */
async function settled(promise: Promise<unknown>) {
  let done = false;
  void promise.then(
    () => (done = true),
    () => (done = true)
  );
  await flush();
  return done;
}

function loadWorker() {
  // Monday midday: the worker's weeks start on Thursdays (UTC), so every load
  // below is days from a week's edge.
  let now = Date.UTC(2026, 11, 14, 12);
  /** The worker's Date: the test's clock. */
  class WorkerDate extends Date {
    static now() {
      return now;
    }
  }

  const faults = new Map<Where, Fault>();
  const step = async (op: Op, cache?: string) => {
    const fault = (cache && faults.get(`${op} ${cache}`)) || faults.get(op);
    if (fault === "reject") throw new DOMException("Storage is full", "QuotaExceededError");
    if (fault === "hang") await new Promise(() => {});
    if (fault) await fault;
  };

  /** Pages and files, and the worker's own records of when pages were saved. */
  type Entry = FakeResponse | Response;
  const stores = new Map<string, Map<string, Entry>>();
  /** The saved addresses a key matches, oldest first, as Cache Storage lists them. */
  const matching = (
    entries: Map<string, Entry>,
    key: Key,
    options?: { ignoreSearch?: boolean }
  ) => {
    const address = (url: string) =>
      options?.ignoreSearch ? withoutQuery(withoutFragment(url)) : withoutFragment(url);
    return Array.from(entries.keys()).filter((saved) => address(saved) === address(urlOf(key)));
  };
  const cacheFor = (name: string, entries: Map<string, Entry>) => ({
    // Like the real Cache, a copy saved again replaces the one at its address
    // and moves to the end of the list.
    put: async (key: Key, value: Entry) => {
      await step("put", name);
      for (const url of matching(entries, key)) entries.delete(url);
      entries.set(urlOf(key), value);
    },
    // Like the real Cache, each match is a fresh copy whose body can be read.
    match: async (key: Key, options?: { ignoreSearch?: boolean }) => {
      await step("match", name);
      const [url] = matching(entries, key, options);
      return url === undefined ? undefined : entries.get(url)?.clone();
    },
    // Like the real Cache, the keys are requests.
    keys: async (key?: Key, options?: { ignoreSearch?: boolean }) => {
      await step("keys", name);
      const urls = key === undefined ? Array.from(entries.keys()) : matching(entries, key, options);
      return urls.map((url) => ({ url }));
    },
    delete: async (key: Key) => {
      const urls = matching(entries, key);
      for (const url of urls) entries.delete(url);
      return urls.length > 0;
    },
  });
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  /** Like the real CacheStorage, match looks through every cache, oldest first. */
  const caches = {
    open: async (name: string) => {
      await step("open", name);
      return cacheFor(name, open(name));
    },
    has: async (name: string) => stores.has(name),
    keys: async () => Array.from(stores.keys()),
    delete: async (name: string) => stores.delete(name),
    match: async (key: Key) => {
      await step("match");
      const hit = Array.from(stores.values())
        .map((entries) => entries.get(urlOf(key)))
        .find(Boolean);
      return hit?.clone();
    },
  };

  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    clients: { claim: async () => {} },
  };
  const network = vi.fn(async (request: FakeRequest) => {
    if (request.offline) throw new TypeError("Failed to fetch");
    return response(`fresh ${request.url.slice(ORIGIN.length)}`);
  });
  new Function("self", "caches", "fetch", "Date", SOURCE)(self, caches, network, WorkerDate);

  /** Sends one GET to the worker: what the page gets, and the work kept alive beside it. */
  const request = (path: string, mode: string, offline: boolean) => {
    let answer: Promise<Answer> | undefined;
    const background: Promise<unknown>[] = [];
    listeners.get("fetch")!({
      request: { method: "GET", url: `${ORIGIN}${path}`, mode, offline },
      respondWith: (promise: Promise<Answer>) => {
        answer = promise;
      },
      waitUntil: (promise: Promise<unknown>) => {
        background.push(promise);
      },
    });
    /** Resolves once everything handed to waitUntil, including work added later, is done. */
    const done = async () => {
      await answer!.catch(() => {});
      for (let seen = 0; seen < background.length; seen = background.length) {
        await Promise.all(background);
      }
    };
    return { answer: answer!, background, done };
  };

  return {
    faults,
    /** The network, for a test that wants a page's next answer to differ. */
    network,
    /** What one cache holds, by URL. */
    saved: (name: string) => Array.from(open(name).keys()),
    /** The text of the worker's record of when a page was saved, if it has one. */
    record: async (path: string) => {
      const entry = open(TIMES).get(`${ORIGIN}${path}`);
      return entry instanceof Response ? entry.clone().text() : undefined;
    },
    /** Every static file still saved, whichever cache holds it. */
    staticFiles: () =>
      Array.from(stores)
        .filter(([name]) => name.startsWith("at-static-"))
        .flatMap(([, entries]) => Array.from(entries.keys(), (url) => url.slice(ORIGIN.length))),
    cacheNames: () => Array.from(stores.keys()),
    seed: (name: string, path: string) => {
      open(name).set(`${ORIGIN}${path}`, response(`saved ${path}`));
    },
    /**
     * A page's copy and its time, stored now by another worker sharing these
     * caches: the one this worker replaced, finishing its last saves.
     */
    savedElsewhere: (path: string) => {
      const url = `${ORIGIN}${path}`;
      for (const [name, entry] of [
        [PAGES, response(`saved elsewhere ${path}`)],
        [TIMES, new Response(String(now))],
      ] as const) {
        open(name).delete(url);
        open(name).set(url, entry);
      }
    },
    later: (days: number) => {
      now += days * DAY;
    },
    /** Sets the clock to this moment. */
    at: (time: number) => {
      now = time;
    },
    online: (path: string, mode = "navigate") => request(path, mode, false),
    offline: (path: string, mode = "navigate") => request(path, mode, true),
    /** A full page load: the page, then its files, each one's saving done before the next. */
    load: async (path: string, files: string[]) => {
      await request(path, "navigate", false).done();
      for (const file of files) await request(chunk(file), "no-cors", false).done();
    },
    /** A new worker of this version takes over, as after a deploy that changes sw.js. */
    activate: async () => {
      const work: Promise<unknown>[] = [];
      listeners.get("activate")!({ waitUntil: (promise: Promise<unknown>) => work.push(promise) });
      await Promise.all(work);
    },
  };
}

const nameOf = async (answer: Promise<Answer>) => {
  const got = await answer;
  return got instanceof Response ? `status ${got.status}` : got.name;
};

describe("the service worker saves copies beside the response", () => {
  it("hands the page its HTML while the copy is still being saved", async () => {
    const worker = loadWorker();
    const save = gate();
    worker.faults.set("put", save.shut);
    const visit = worker.online("/retro");

    expect(await settled(visit.answer)).toBe(true);
    expect(await nameOf(visit.answer)).toBe("fresh /retro");
    // The worker is kept alive for the save, which lands once the cache is ready.
    expect(await settled(visit.done())).toBe(false);
    save.open();
    await visit.done();
    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/retro`]);
  });

  it("hands a script over while its copy is still being saved", async () => {
    const worker = loadWorker();
    const save = gate();
    worker.faults.set("put", save.shut);
    const script = worker.online(chunk("retro.js"), "no-cors");

    expect(await settled(script.answer)).toBe(true);
    expect(await nameOf(script.answer)).toBe(`fresh ${chunk("retro.js")}`);
    expect(await settled(script.done())).toBe(false);
    save.open();
    await script.done();
    expect(worker.staticFiles()).toEqual([chunk("retro.js")]);
  });

  it("gives the fresh page, not an older copy, when the save fails", async () => {
    const worker = loadWorker();
    worker.seed(PAGES, "/retro");
    worker.faults.set("put", "reject");
    const visit = worker.online("/retro");

    expect(await nameOf(visit.answer)).toBe("fresh /retro");
    await visit.done();
  });

  it("gives the fresh page when the page cache won't open", async () => {
    const worker = loadWorker();
    worker.faults.set("open", "reject");
    const visit = worker.online("/retro");

    expect(await nameOf(visit.answer)).toBe("fresh /retro");
    await visit.done();
  });

  it("hands the script over when its save fails", async () => {
    const worker = loadWorker();
    worker.faults.set("put", "reject");
    const script = worker.online(chunk("retro.js"), "no-cors");

    expect(await nameOf(script.answer)).toBe(`fresh ${chunk("retro.js")}`);
    await script.done();
  });

  it("keeps the worker alive until the saved pages are trimmed to 60", async () => {
    const worker = loadWorker();
    for (let i = 1; i <= 60; i++) worker.seed(PAGES, `/tool-${i}`);
    const trim = gate();
    worker.faults.set("keys", trim.shut);
    const visit = worker.online("/retro");

    expect(await nameOf(visit.answer)).toBe("fresh /retro");
    expect(await settled(visit.done())).toBe(false);
    trim.open();
    await visit.done();
    const pages = worker.saved(PAGES);
    expect(pages).toHaveLength(60);
    expect(pages).not.toContain(`${ORIGIN}/tool-1`);
    expect(pages).toContain(`${ORIGIN}/retro`);
  });

  it("still saves the page when trimming fails", async () => {
    const worker = loadWorker();
    worker.faults.set("keys", "reject");
    const visit = worker.online("/retro");

    expect(await nameOf(visit.answer)).toBe("fresh /retro");
    await visit.done();
    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/retro`]);
  });

  it("still answers offline with the page's own copy", async () => {
    const worker = loadWorker();
    await worker.online("/retro").done();
    expect(await nameOf(worker.offline("/retro").answer)).toBe("fresh /retro");
    expect(await nameOf(worker.offline("/standup").answer)).toBe("status 503");
  });
});

describe("the service worker with a cache it can't read", () => {
  it("fetches a script when its cache won't open", async () => {
    const worker = loadWorker();
    worker.faults.set("open", "reject");
    const script = worker.online(chunk("retro.js"), "no-cors");

    expect(await nameOf(script.answer)).toBe(`fresh ${chunk("retro.js")}`);
    await script.done();
  });

  it("fetches a script when looking it up fails", async () => {
    const worker = loadWorker();
    await worker.load("/retro", ["retro.js"]);
    worker.faults.set("match", "reject");
    const script = worker.online(chunk("retro.js"), "no-cors");

    expect(await nameOf(script.answer)).toBe(`fresh ${chunk("retro.js")}`);
    await script.done();
  });

  it("shows the offline page, not a browser error, when there's no connection either", async () => {
    const worker = loadWorker();
    await worker.load("/retro", []);
    worker.faults.set("match", "reject");
    expect(await nameOf(worker.offline("/retro").answer)).toBe("status 503");
    worker.faults.set("open", "reject");
    expect(await nameOf(worker.offline("/retro").answer)).toBe("status 503");
  });
});

describe("the service worker keeps static files only while they're needed", () => {
  /** What a script request gets with no connection. */
  const offlineFile = async (worker: ReturnType<typeof loadWorker>, file: string) =>
    nameOf(worker.offline(chunk(file), "no-cors").answer).catch(() => "network error");

  it("lets an old deploy's files go once nothing uses them", async () => {
    const worker = loadWorker();
    await worker.load("/retro", ["app-1.js", "framework.js"]);
    for (let week = 1; week <= 6; week++) {
      worker.later(7);
      await worker.load("/retro", ["app-2.js", "framework.js"]);
    }
    const files = worker.staticFiles();
    expect(files).not.toContain(chunk("app-1.js"));
    expect(files).toContain(chunk("app-2.js"));
    expect(files).toContain(chunk("framework.js"));
  });

  it("keeps a file used in the last three weeks, then lets it go", async () => {
    const worker = loadWorker();
    await worker.load("/retro", ["framework.js", "export-dialog.js"]);
    for (let week = 1; week <= 3; week++) {
      worker.later(7);
      await worker.load("/retro", ["framework.js"]);
    }
    expect(worker.staticFiles()).toContain(chunk("export-dialog.js"));
    worker.later(7);
    await worker.load("/retro", ["framework.js"]);
    expect(worker.staticFiles()).not.toContain(chunk("export-dialog.js"));
  });

  it("keeps what a saved page needs offline, however long ago it was saved", async () => {
    const worker = loadWorker();
    await worker.load("/old-tool", ["old-tool.js", "framework-1.js"]);
    worker.later(7);
    await worker.load("/retro", ["retro.js", "framework-2.js", "one-off.js"]);
    for (let week = 2; week <= 8; week++) {
      worker.later(7);
      await worker.load("/retro", ["retro.js", "framework-2.js"]);
    }
    // A week no saved page arrived in has gone...
    expect(worker.staticFiles()).not.toContain(chunk("one-off.js"));
    // ...but the old page still works offline.
    expect(await nameOf(worker.offline("/old-tool").answer)).toBe("fresh /old-tool");
    expect(await offlineFile(worker, "old-tool.js")).toBe(`fresh ${chunk("old-tool.js")}`);
    expect(await offlineFile(worker, "framework-1.js")).toBe(`fresh ${chunk("framework-1.js")}`);
  });

  it("keeps a page's scripts when its HTML is still arriving as a new week starts", async () => {
    const worker = loadWorker();
    const weekStart = Date.UTC(2026, 11, 17); // a Thursday, 00:00 UTC
    const store = gate();
    worker.faults.set("put", store.shut);
    // A second before the week starts, the HTML begins to arrive and the page asks for its script...
    worker.at(weekStart - 1000);
    const visit = worker.online("/rare-tool");
    expect(await nameOf(visit.answer)).toBe("fresh /rare-tool");
    const script = worker.online(chunk("rare.js"), "no-cors");
    expect(await nameOf(script.answer)).toBe(`fresh ${chunk("rare.js")}`);
    // ...and the whole HTML is stored a second after it started.
    worker.at(weekStart + 1000);
    store.open();
    await visit.done();
    await script.done();
    // The same visit loads one more file, which starts the new week's cache.
    await worker.online(chunk("rare-dialog.js"), "no-cors").done();
    for (let week = 1; week <= 5; week++) {
      worker.later(7);
      await worker.load("/retro", ["retro.js"]);
    }

    expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool");
    expect(await offlineFile(worker, "rare.js")).toBe(`fresh ${chunk("rare.js")}`);
    expect(await offlineFile(worker, "rare-dialog.js")).toBe(`fresh ${chunk("rare-dialog.js")}`);
  });

  describe("a page's copy and its time, when one of their writes fails", () => {
    /** Five weekly loads of another page, each starting a new week's cache and trimming old ones. */
    const fiveWeeksLater = async (worker: ReturnType<typeof loadWorker>) => {
      for (let week = 1; week <= 5; week++) {
        worker.later(7);
        await worker.load("/retro", ["retro.js"]);
      }
    };
    /** A page saved last week with its file, and a new copy of it coming from the network now. */
    const savedLastWeek = async () => {
      const worker = loadWorker();
      await worker.load("/rare-tool", ["rare-1.js"]);
      const first = await worker.record("/rare-tool");
      worker.later(7);
      worker.network.mockImplementationOnce(async () => response("new /rare-tool"));
      return { worker, first };
    };

    it("keeps the earlier copy and its time when the new time can't be saved", async () => {
      const { worker, first } = await savedLastWeek();
      worker.faults.set(`put ${TIMES}`, "reject");
      await worker.load("/rare-tool", ["rare-2.js"]);
      worker.faults.delete(`put ${TIMES}`);

      expect(await worker.record("/rare-tool")).toBe(first);
      await fiveWeeksLater(worker);
      // Not the offline page's "This page isn't saved on this device".
      expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool");
      expect(await offlineFile(worker, "rare-1.js")).toBe(`fresh ${chunk("rare-1.js")}`);
    });

    it("keeps the earlier copy and its time while the new time is never written", async () => {
      const { worker, first } = await savedLastWeek();
      worker.faults.set(`put ${TIMES}`, "hang");
      expect(await nameOf(worker.online("/rare-tool").answer)).toBe("new /rare-tool");
      await worker.online(chunk("rare-2.js"), "no-cors").done();
      await flush();
      worker.faults.delete(`put ${TIMES}`);

      expect(await worker.record("/rare-tool")).toBe(first);
      await fiveWeeksLater(worker);
      expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool");
      expect(await offlineFile(worker, "rare-1.js")).toBe(`fresh ${chunk("rare-1.js")}`);
    });

    it("keeps the earlier copy and its time when the new copy can't be stored", async () => {
      const { worker, first } = await savedLastWeek();
      worker.faults.set(`put ${PAGES}`, "reject");
      await worker.load("/rare-tool", ["rare-2.js"]);
      worker.faults.delete(`put ${PAGES}`);

      // The new time, written first, goes back to the earlier copy's.
      expect(await worker.record("/rare-tool")).toBe(first);
      await fiveWeeksLater(worker);
      expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool");
      expect(await offlineFile(worker, "rare-1.js")).toBe(`fresh ${chunk("rare-1.js")}`);
    });

    it("keeps a copy saved before weeks, and its files, while a new copy is still being stored", async () => {
      const worker = loadWorker();
      worker.seed(PAGES, "/old-tool");
      worker.seed("at-static-v2", chunk("old-tool.js"));
      worker.faults.set(`put ${PAGES}`, "hang");
      // The new copy is a new deploy's, so it loads new files into this week.
      expect(await nameOf(worker.online("/old-tool").answer)).toBe("fresh /old-tool");
      await worker.online(chunk("new-tool.js"), "no-cors").done();
      await flush();
      worker.faults.delete(`put ${PAGES}`);

      await fiveWeeksLater(worker);
      expect(await nameOf(worker.offline("/old-tool").answer)).toBe("saved /old-tool");
      expect(await offlineFile(worker, "old-tool.js")).toBe(`saved ${chunk("old-tool.js")}`);
    });

    it("keeps the new copy's files when its time can't replace the earlier one", async () => {
      const { worker } = await savedLastWeek();
      const held = gate();
      worker.faults.set(`put ${TIMES}`, held.shut);
      const visit = worker.online("/rare-tool");
      await flush();
      // The first time write goes through; the one after the copy is stored fails.
      worker.faults.set(`put ${TIMES}`, "reject");
      held.open();
      await visit.done();
      await worker.online(chunk("rare-2.js"), "no-cors").done();
      worker.faults.delete(`put ${TIMES}`);

      await fiveWeeksLater(worker);
      expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("new /rare-tool");
      expect(await offlineFile(worker, "rare-2.js")).toBe(`fresh ${chunk("rare-2.js")}`);
    });

    it("leaves no time behind when a page's first copy can't be stored", async () => {
      const worker = loadWorker();
      worker.faults.set(`put ${PAGES}`, "reject");
      await worker.online("/rare-tool").done();

      expect(worker.saved(PAGES)).toEqual([]);
      expect(worker.saved(TIMES)).toEqual([]);
    });
  });

  it("doesn't save a page whose time can't be kept", async () => {
    const worker = loadWorker();
    worker.faults.set(`open ${TIMES}`, "reject");
    const visit = worker.online("/rare-tool");

    expect(await nameOf(visit.answer)).toBe("fresh /rare-tool");
    await visit.done();
    expect(worker.saved(PAGES)).toEqual([]);
    worker.faults.delete(`open ${TIMES}`);
    worker.faults.set(`put ${TIMES}`, "reject");
    await worker.online("/rare-tool").done();
    expect(worker.saved(PAGES)).toEqual([]);
  });

  it("forgets when a page was saved once the page itself is dropped", async () => {
    const worker = loadWorker();
    for (let i = 1; i <= 61; i++) await worker.online(`/tool-${i}`).done();
    const times = worker.saved(TIMES);
    expect(times).toEqual(worker.saved(PAGES));
    expect(times).toHaveLength(60);
    expect(times).not.toContain(`${ORIGIN}/tool-1`);
  });

  it("never drops the week in use, even after the device's clock goes back", async () => {
    const worker = loadWorker();
    await worker.load("/retro", ["app-0.js"]);
    for (let week = 1; week <= 5; week++) {
      worker.later(7);
      await worker.load("/retro", [`app-${week}.js`]);
    }
    worker.later(-8 * 7);
    // Client-side navigation: new files, no page load.
    await worker.online(chunk("standup.js"), "no-cors").done();
    expect(await offlineFile(worker, "standup.js")).toBe(`fresh ${chunk("standup.js")}`);
  });

  it("keeps this version's files through a new worker, and drops older versions' caches", async () => {
    const worker = loadWorker();
    worker.seed("at-static-v1", chunk("v1.js"));
    worker.seed("at-pages-v1", "/retro");
    worker.seed("at-static-v2", chunk("before-weeks.js"));
    await worker.load("/retro", ["framework.js"]);
    await worker.activate();

    expect(worker.cacheNames().filter((name) => name.endsWith("-v1"))).toEqual([]);
    expect(await nameOf(worker.offline("/retro").answer)).toBe("fresh /retro");
    expect(await offlineFile(worker, "framework.js")).toBe(`fresh ${chunk("framework.js")}`);
    expect(await offlineFile(worker, "before-weeks.js")).toBe(`saved ${chunk("before-weeks.js")}`);
  });
});

describe("the service worker keeps one copy of a page saved under other queries", () => {
  it("keeps the earlier copy when the new one can't be stored", async () => {
    const worker = loadWorker();
    await worker.online("/rare-tool?s=a").done();
    worker.later(1);
    worker.faults.set(`put ${PAGES}`, "reject");
    await worker.online("/rare-tool?s=b").done();
    worker.faults.delete(`put ${PAGES}`);

    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/rare-tool?s=a`]);
    expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool?s=a");
  });

  it("stores a later load's copy after an earlier load's, which then goes", async () => {
    const worker = loadWorker();
    const store = gate();
    worker.faults.set(`put ${PAGES}`, store.shut);
    const first = worker.online("/rare-tool?s=a");
    await flush();
    worker.faults.delete(`put ${PAGES}`);
    // Meanwhile another tab loads the page with another query, later by the clock.
    worker.later(1);
    const second = worker.online("/rare-tool?s=b");
    // It gets its page at once, but its copy waits for the earlier load's.
    expect(await nameOf(second.answer)).toBe("fresh /rare-tool?s=b");
    await flush();
    expect(worker.saved(PAGES)).toEqual([]);
    store.open();
    await Promise.all([first.done(), second.done()]);

    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/rare-tool?s=b`]);
    expect(worker.saved(TIMES)).toEqual([`${ORIGIN}/rare-tool?s=b`]);
    expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("fresh /rare-tool?s=b");
  });

  it("keeps a later copy that the worker this one replaced stored under another query", async () => {
    const worker = loadWorker();
    // This worker's copy is stored, and it is slow to look for the page's other copies...
    const look = gate();
    worker.faults.set(`keys ${PAGES}`, look.shut);
    const load = worker.online("/rare-tool?s=a");
    await flush();
    worker.faults.delete(`keys ${PAGES}`);
    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/rare-tool?s=a`]);
    // ...while the worker it replaced, finishing its last saves, stores the page
    // under another query: later than this copy's time, but not later than now.
    worker.later(0.001);
    worker.savedElsewhere("/rare-tool?s=b");
    worker.later(0.001);
    look.open();
    await load.done();

    // Dropping it would leave the page no copy once that worker's own drop ran.
    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/rare-tool?s=a`, `${ORIGIN}/rare-tool?s=b`]);
    expect(worker.saved(TIMES)).toEqual([`${ORIGIN}/rare-tool?s=a`, `${ORIGIN}/rare-tool?s=b`]);
  });

  it.each([
    ["the same address", "/rare-tool?s=a", "/rare-tool?s=a"],
    ["the same address with another fragment", "/rare-tool?s=a#one", "/rare-tool?s=a#two"],
  ])(
    "keeps the later copy when an earlier save of %s is still being stored",
    async (_, first, second) => {
      const worker = loadWorker();
      const store = gate();
      worker.faults.set(`put ${PAGES}`, store.shut);
      const earlier = worker.online(first);
      await flush();
      worker.faults.delete(`put ${PAGES}`);
      // Meanwhile another tab loads the page at that address, from a newer deploy.
      worker.later(0.001);
      worker.network.mockImplementationOnce(async () => response(`new ${second}`));
      const again = worker.online(second);
      await flush();
      store.open();
      await Promise.all([earlier.done(), again.done()]);

      expect(worker.saved(PAGES)).toEqual([`${ORIGIN}${second}`]);
      expect(await nameOf(worker.offline("/rare-tool").answer)).toBe(`new ${second}`);
    }
  );

  it("keeps the latest copy when three loads of the page overlap, two of them at one address", async () => {
    const worker = loadWorker();
    // The first load's copy is slow to store...
    const firstStore = gate();
    worker.faults.set(`put ${PAGES}`, firstStore.shut);
    const first = worker.online("/rare-tool?s=a");
    await flush();
    worker.faults.delete(`put ${PAGES}`);
    // ...and so is a second tab's, under another query...
    worker.later(0.001);
    const secondStore = gate();
    worker.faults.set(`put ${PAGES}`, secondStore.shut);
    const second = worker.online("/rare-tool?s=b");
    await flush();
    worker.faults.delete(`put ${PAGES}`);
    // ...while the first address is loaded again from a newer deploy, and
    // that load is slow to look for earlier copies.
    worker.later(0.001);
    const look = gate();
    worker.faults.set(`keys ${PAGES}`, look.shut);
    worker.network.mockImplementationOnce(async () => response("new /rare-tool?s=a"));
    const third = worker.online("/rare-tool?s=a");
    await flush();
    worker.faults.delete(`keys ${PAGES}`);
    firstStore.open();
    await flush();
    secondStore.open();
    await flush();
    look.open();
    await Promise.all([first.done(), second.done(), third.done()]);

    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/rare-tool?s=a`]);
    expect(worker.saved(TIMES)).toEqual([`${ORIGIN}/rare-tool?s=a`]);
    // Not the offline page's "This page isn't saved on this device".
    expect(await nameOf(worker.offline("/rare-tool").answer)).toBe("new /rare-tool?s=a");
  });

  it("stores another page's copy while one page's copy is still being stored", async () => {
    const worker = loadWorker();
    worker.faults.set(`put ${PAGES}`, "hang");
    const stalled = worker.online("/rare-tool");
    await flush();
    worker.faults.delete(`put ${PAGES}`);
    await worker.online("/retro").done();

    expect(worker.saved(PAGES)).toEqual([`${ORIGIN}/retro`]);
    expect(await settled(stalled.done())).toBe(false);
  });

  it("drops the earlier copy before trimming to 60, so no other page goes in its place", async () => {
    const worker = loadWorker();
    await worker.online("/page-0").done();
    await worker.online("/rare-tool?s=a").done();
    for (let i = 1; i <= 58; i++) await worker.online(`/page-${i}`).done();
    expect(worker.saved(PAGES)).toHaveLength(60);
    worker.later(1);
    await worker.online("/rare-tool?s=b").done();

    const pages = worker.saved(PAGES);
    expect(pages).toHaveLength(60);
    expect(pages).toContain(`${ORIGIN}/page-0`);
    expect(pages).not.toContain(`${ORIGIN}/rare-tool?s=a`);
    expect(pages).toContain(`${ORIGIN}/rare-tool?s=b`);
  });
});
