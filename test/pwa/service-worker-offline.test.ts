// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { EP_PATTERN } from "@/lib/comics/entry";

const ORIGIN = "https://agile.test";
const SOURCE = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

type FakeRequest = { method: string; url: string; mode: string };
type FakePage = { name: string; ok: true; type: "basic"; headers: Headers; clone(): FakePage };
type FetchEvent = {
  request: FakeRequest;
  respondWith(answer: Promise<FakePage | Response>): void;
  waitUntil(work: Promise<unknown>): void;
};

const page = (name: string): FakePage => ({
  name,
  ok: true,
  type: "basic",
  headers: new Headers(),
  clone() {
    return this;
  },
});

const withoutQuery = (url: string) => url.split("?")[0];

/** Runs the real worker file against in-memory Caches with the browser's match rules. */
function loadWorker() {
  /** Each cache by name. The pages are in at-pages-v2; the worker keeps other caches beside it. */
  const caches = new Map<string, Map<string, FakePage | Response>>();
  const named = (name: string) => {
    if (!caches.has(name)) caches.set(name, new Map());
    return caches.get(name)!;
  };
  const stored = named("at-pages-v2");
  /** Like the real Cache, a key is a request or its URL. */
  const urlOf = (key: FakeRequest | string) => (typeof key === "string" ? key : key.url);
  /** The saved addresses a key matches, oldest first, as Cache Storage lists them. */
  const matching = (
    entries: Map<string, FakePage | Response>,
    key: FakeRequest | string,
    options?: { ignoreSearch?: boolean }
  ) => {
    const wanted = urlOf(key);
    return Array.from(entries.keys()).filter((saved) =>
      options?.ignoreSearch ? withoutQuery(saved) === withoutQuery(wanted) : saved === wanted
    );
  };
  const cacheOf = (entries: Map<string, FakePage | Response>) => ({
    // Like the real Cache, a copy saved again moves to the end of the list.
    put: async (key: FakeRequest | string, response: FakePage | Response) => {
      entries.delete(urlOf(key));
      entries.set(urlOf(key), response);
    },
    // Like the real Cache, the keys are requests.
    keys: async (key?: FakeRequest | string, options?: { ignoreSearch?: boolean }) =>
      (key === undefined ? Array.from(entries.keys()) : matching(entries, key, options)).map(
        (url) => ({ url })
      ),
    delete: async (key: FakeRequest | string) => entries.delete(urlOf(key)),
    match: async (key: FakeRequest | string, options?: { ignoreSearch?: boolean }) => {
      const [url] = matching(entries, key, options);
      return url === undefined ? undefined : entries.get(url);
    },
  });
  const listeners = new Map<string, (event: FetchEvent) => void>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: FetchEvent) => void) => {
      listeners.set(type, listener);
    },
  };
  const network = vi.fn<(request: FakeRequest) => Promise<FakePage>>();
  new Function("self", "caches", "fetch", SOURCE)(
    self,
    { open: async (name: string) => cacheOf(named(name)) },
    network
  );

  /** What the page gets, and the saving the worker does beside it. */
  const navigate = (path: string) => {
    let answer: Promise<FakePage | Response> | undefined;
    const saving: Promise<unknown>[] = [];
    listeners.get("fetch")!({
      request: { method: "GET", url: `${ORIGIN}${path}`, mode: "navigate" },
      respondWith: (a) => {
        answer = a;
      },
      waitUntil: (work) => {
        saving.push(work);
      },
    });
    return { answer: answer!, saving };
  };

  return {
    visit: async (path: string) => {
      network.mockResolvedValueOnce(page(path));
      const { answer, saving } = navigate(path);
      await answer;
      await Promise.all(saving);
    },
    offline: async (path: string) => {
      network.mockRejectedValueOnce(new TypeError("offline"));
      return navigate(path).answer;
    },
    /** A copy saved by the worker before pageKey, under the page's whole address. */
    saveAsBefore: (path: string) => {
      stored.set(`${ORIGIN}${path}`, page(path));
    },
  };
}

const isOfflinePage = (answer: FakePage | Response) =>
  answer instanceof Response && answer.status === 503;

describe("the service worker with no connection", () => {
  it("says only what's true on the offline page", async () => {
    const worker = loadWorker();
    const answer = await worker.offline("/retro");
    expect(isOfflinePage(answer)).toBe(true);
    const text = await (answer as Response).text();
    expect(text).toContain("This page isn't saved on this device");
    // A page can be missing though it was opened: before the worker ran, or
    // dropped since. And no promise that every tool used before still works.
    expect(text).not.toMatch(/hasn't been opened/);
    expect(text).not.toMatch(/used before still work/);
    expect(text).toContain("may still work offline");
  });

  it("shows the offline page for a comic this device hasn't opened", async () => {
    const worker = loadWorker();
    await worker.visit("/comics?ep=05&src=poster");
    expect(isOfflinePage(await worker.offline("/comics?ep=12&src=kudos"))).toBe(true);
  });

  it("gives a comic its own saved copy", async () => {
    const worker = loadWorker();
    await worker.visit("/comics?ep=05&src=poster");
    await worker.visit("/comics?ep=12&src=kudos");
    expect(await worker.offline("/comics?ep=05&src=poster")).toMatchObject({
      name: "/comics?ep=05&src=poster",
    });
    expect(await worker.offline("/comics?ep=12&src=kudos")).toMatchObject({
      name: "/comics?ep=12&src=kudos",
    });
  });

  it("finds a scanned comic under its tidied address", async () => {
    const worker = loadWorker();
    await worker.visit("/comics?ep=05&src=poster");
    expect(await worker.offline("/comics?ep=05")).toMatchObject({
      name: "/comics?ep=05&src=poster",
    });
  });

  it("finds the gallery opened from an open kudos card at plain /comics", async () => {
    const worker = loadWorker();
    await worker.visit("/comics?src=kudos");
    expect(await worker.offline("/comics")).toMatchObject({ name: "/comics?src=kudos" });
  });

  it("finds a printed ep=07 under the site's own ep=7, and back", async () => {
    const scanned = loadWorker();
    await scanned.visit("/comics?ep=07&src=poster");
    expect(await scanned.offline("/comics?ep=7")).toMatchObject({
      name: "/comics?ep=07&src=poster",
    });
    const browsed = loadWorker();
    await browsed.visit("/comics?ep=7");
    expect(await browsed.offline("/comics?ep=07&src=kudos")).toMatchObject({
      name: "/comics?ep=7",
    });
  });

  it("still finds a page the worker before saved under its whole address", async () => {
    const worker = loadWorker();
    worker.saveAsBefore("/comics?ep=05&src=poster");
    expect(await worker.offline("/comics?ep=05&src=poster")).toMatchObject({
      name: "/comics?ep=05&src=poster",
    });
  });

  it("reads an episode as the site does", () => {
    const sw = SOURCE.match(/const EP_PATTERN = (\/.*\/);/)?.[1];
    expect(sw).toBe(String(EP_PATTERN));
  });

  it("keeps the gallery and a single story apart", async () => {
    const storyOnly = loadWorker();
    await storyOnly.visit("/comics?ep=30");
    expect(isOfflinePage(await storyOnly.offline("/comics"))).toBe(true);

    const galleryOnly = loadWorker();
    await galleryOnly.visit("/comics");
    expect(isOfflinePage(await galleryOnly.offline("/comics?ep=30"))).toBe(true);
  });

  it("still treats a query as page state on every other route", async () => {
    const worker = loadWorker();
    await worker.visit("/comics/license");
    await worker.visit("/planning-poker?room=a");
    expect(await worker.offline("/planning-poker?room=b")).toMatchObject({
      name: "/planning-poker?room=a",
    });
    expect(await worker.offline("/comics/license?from=story")).toMatchObject({
      name: "/comics/license",
    });
  });
});
