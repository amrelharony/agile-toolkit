// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * The real public/sw.js against an in-memory Cache Storage, a stub network and
 * fetch events that record what the worker hands to waitUntil. Each cache
 * operation can be made to fail, never settle, or wait for the test.
 */
const ORIGIN = "https://agile.test";
const SOURCE = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
const PAGES = "at-pages-v2";

type FakeRequest = { method: string; url: string; mode: string };
type FakeResponse = {
  name: string;
  ok: true;
  type: "basic";
  headers: Headers;
  clone(): FakeResponse;
};
type Answer = FakeResponse | Response;
type Op = "open" | "match" | "put" | "keys";
type Fault = "reject" | "hang" | Promise<void>;
type Listener = (event: unknown) => void;

const response = (name: string): FakeResponse => ({
  name,
  ok: true,
  type: "basic",
  headers: new Headers(),
  clone() {
    return this;
  },
});

const urlOf = (key: FakeRequest | string) => (typeof key === "string" ? key : key.url);
const withoutQuery = (url: string) => url.split("?")[0];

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
  const faults = new Map<Op, Fault>();
  const step = async (op: Op) => {
    const fault = faults.get(op);
    if (fault === "reject") throw new DOMException("Storage is full", "QuotaExceededError");
    if (fault === "hang") await new Promise(() => {});
    if (fault) await fault;
  };

  const stores = new Map<string, Map<string, FakeResponse>>();
  const cacheFor = (entries: Map<string, FakeResponse>) => ({
    put: async (key: FakeRequest | string, value: FakeResponse) => {
      await step("put");
      entries.delete(urlOf(key));
      entries.set(urlOf(key), value);
    },
    match: async (key: FakeRequest | string, options?: { ignoreSearch?: boolean }) => {
      await step("match");
      const wanted = urlOf(key);
      if (!options?.ignoreSearch) return entries.get(wanted);
      const url = Array.from(entries.keys()).find(
        (saved) => withoutQuery(saved) === withoutQuery(wanted)
      );
      return url === undefined ? undefined : entries.get(url);
    },
    keys: async () => {
      await step("keys");
      return Array.from(entries.keys());
    },
    delete: async (key: FakeRequest | string) => entries.delete(urlOf(key)),
  });
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  const caches = {
    open: async (name: string) => {
      await step("open");
      return cacheFor(open(name));
    },
    keys: async () => Array.from(stores.keys()),
    delete: async (name: string) => stores.delete(name),
  };

  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  const network = vi.fn<(request: FakeRequest) => Promise<FakeResponse>>();
  new Function("self", "caches", "fetch", SOURCE)(self, caches, network);

  /** Sends one GET to the worker: what the page gets, and the work kept alive beside it. */
  const request = (path: string, mode: string) => {
    let answer: Promise<Answer> | undefined;
    const background: Promise<unknown>[] = [];
    listeners.get("fetch")!({
      request: { method: "GET", url: `${ORIGIN}${path}`, mode },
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
    /** What each cache holds, by URL. */
    saved: (name: string) => Array.from(open(name).keys()),
    seed: (name: string, path: string, value = response(`saved ${path}`)) => {
      open(name).set(`${ORIGIN}${path}`, value);
    },
    online: (path: string, mode = "navigate") => {
      network.mockResolvedValueOnce(response(`fresh ${path}`));
      return request(path, mode);
    },
    offline: (path: string, mode = "navigate") => {
      network.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      return request(path, mode);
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
    const chunk = worker.online("/_next/static/chunks/retro.js", "no-cors");

    expect(await settled(chunk.answer)).toBe(true);
    expect(await nameOf(chunk.answer)).toBe("fresh /_next/static/chunks/retro.js");
    expect(chunk.background).toHaveLength(1);
    save.open();
    await chunk.done();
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
    const chunk = worker.online("/_next/static/chunks/retro.js", "no-cors");

    expect(await nameOf(chunk.answer)).toBe("fresh /_next/static/chunks/retro.js");
    await chunk.done();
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
