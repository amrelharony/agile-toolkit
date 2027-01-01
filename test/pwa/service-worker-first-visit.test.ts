// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * Audit V3 D04: the first page a visitor opens arrives before the worker
 * exists, and a page reached by an in-app link never passes through it as a
 * page load, so no page load saves them. The real public/sw.js, through
 * install and activate, then the app's message naming such a page, against
 * an in-memory Cache Storage, a stub network and a clock the test moves.
 */
const ORIGIN = "https://agile.test";
const SOURCE = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");
const PAGES = "at-pages-v2";
const DAY = 24 * 60 * 60 * 1000;

type FakeRequest = { url: string; method?: string; mode?: string };
type FakeResponse = {
  name: string;
  ok: boolean;
  status: number;
  type: string;
  headers: Headers;
  /** The HTML, for a page. */
  body: string;
  clone(): FakeResponse;
  text(): Promise<string>;
};
type Answer = FakeResponse | Response;
type Entry = FakeResponse | Response;
type Listener = (event: unknown) => void;
type Special = (init?: RequestInit) => FakeResponse | Promise<FakeResponse>;

const response = (name: string, more: Partial<FakeResponse> = {}): FakeResponse => ({
  name,
  ok: true,
  status: 200,
  type: "basic",
  headers: new Headers(),
  body: "",
  clone() {
    return this;
  },
  async text() {
    return this.body;
  },
  ...more,
});

const urlOf = (key: FakeRequest | string) => (typeof key === "string" ? key : key.url);
const withoutQuery = (url: string) => url.split("?")[0];
const chunk = (file: string) => `/_next/static/chunks/${file}`;
const at = (path: string) => `${ORIGIN}${path}`;

/** Waits for everything handed to waitUntil, including work added while waiting. */
async function settle(work: Promise<unknown>[]) {
  for (let seen = 0; seen < work.length; seen = work.length) await Promise.all(work);
}

function loadWorker() {
  // Monday midday: the worker's weeks start on Thursdays (UTC).
  let now = Date.UTC(2026, 11, 14, 12);
  class WorkerDate extends Date {
    static now() {
      return now;
    }
  }

  const stores = new Map<string, Map<string, Entry>>();
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  /** The saved addresses a key matches, oldest first, as Cache Storage lists them. */
  const matching = (
    entries: Map<string, Entry>,
    key: FakeRequest | string,
    options?: { ignoreSearch?: boolean }
  ) => {
    const wanted = urlOf(key);
    return Array.from(entries.keys()).filter((saved) =>
      options?.ignoreSearch ? withoutQuery(saved) === withoutQuery(wanted) : saved === wanted
    );
  };
  const cacheFor = (entries: Map<string, Entry>) => ({
    put: async (key: FakeRequest | string, value: Entry) => {
      entries.delete(urlOf(key));
      entries.set(urlOf(key), value);
    },
    match: async (key: FakeRequest | string, options?: { ignoreSearch?: boolean }) => {
      const [url] = matching(entries, key, options);
      return url === undefined ? undefined : entries.get(url)?.clone();
    },
    // Like the real Cache, the keys are requests.
    keys: async (key?: FakeRequest | string, options?: { ignoreSearch?: boolean }) =>
      (key === undefined ? Array.from(entries.keys()) : matching(entries, key, options)).map(
        (url) => ({ url })
      ),
    delete: async (key: FakeRequest | string) => entries.delete(urlOf(key)),
  });
  const caches = {
    open: async (name: string) => cacheFor(open(name)),
    has: async (name: string) => stores.has(name),
    keys: async () => Array.from(stores.keys()),
    delete: async (name: string) => stores.delete(name),
    match: async (key: FakeRequest | string) =>
      Array.from(stores.values())
        .map((entries) => entries.get(urlOf(key)))
        .find(Boolean)
        ?.clone(),
  };

  let online = true;
  /** Answers for particular paths; every other path gets "fresh <path>". */
  const special = new Map<string, Special>();
  const network = vi.fn(async (request: FakeRequest, init?: RequestInit) => {
    if (!online) throw new TypeError("Failed to fetch");
    const path = request.url.slice(ORIGIN.length);
    return special.get(path)?.(init) ?? response(`fresh ${path}`);
  });

  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  new Function("self", "caches", "fetch", "Date", SOURCE)(self, caches, network, WorkerDate);

  /** One GET through the worker: what the page gets, once its saving is done. */
  const request = async (path: string, mode: string) => {
    let answer: Promise<Answer> | undefined;
    const work: Promise<unknown>[] = [];
    listeners.get("fetch")!({
      request: { method: "GET", url: at(path), mode },
      respondWith: (promise: Promise<Answer>) => {
        answer = promise;
      },
      waitUntil: (promise: Promise<unknown>) => work.push(promise),
    });
    const got = await answer!.catch(() => undefined);
    await settle(work);
    if (!got) return "network error";
    return got instanceof Response ? `status ${got.status}` : got.name;
  };

  return {
    network,
    special,
    setOnline: (value: boolean) => {
      online = value;
    },
    later: (days: number) => {
      now += days * DAY;
    },
    /** The worker installed and activated, as after register() on a first visit. */
    start: async () => {
      const before = network.mock.calls.length;
      const work: Promise<unknown>[] = [];
      const event = { waitUntil: (promise: Promise<unknown>) => work.push(promise) };
      listeners.get("install")!(event);
      listeners.get("activate")!(event);
      await settle(work);
      // The tests count what pages and messages fetch, not what the worker fetched for itself.
      network.mock.calls.splice(before);
    },
    /** A message from a page, and the work it starts. */
    tell: async (data: unknown) => {
      const work: Promise<unknown>[] = [];
      listeners.get("message")?.({
        data,
        waitUntil: (promise: Promise<unknown>) => work.push(promise),
      });
      await settle(work);
    },
    /** A full page load while the worker controls the page: the page, then its files. */
    load: async (path: string, files: string[]) => {
      await request(path, "navigate");
      for (const file of files) await request(chunk(file), "no-cors");
    },
    /** A script the page asks for while online, as a link's new page does. */
    script: (file: string) => request(chunk(file), "no-cors"),
    /** A file of the site's own, by path, while online. */
    file: (path: string) => request(path, "no-cors"),
    /** What a page load gets with no connection. */
    offline: async (path: string) => {
      online = false;
      try {
        return await request(path, "navigate");
      } finally {
        online = true;
      }
    },
    /** What a request for a chunk, or a static file by path, gets with no connection. */
    offlineFile: async (file: string) => {
      online = false;
      try {
        return await request(file.startsWith("/") ? file : chunk(file), "no-cors");
      } finally {
        online = true;
      }
    },
    savedPages: () => Array.from(open(PAGES).keys()),
    // A previous worker could cache a fallback page under a script's URL.
    seedStatic: async (file: string, value: Entry) => {
      const name = Array.from(stores.keys()).find((n) => n.startsWith("at-static-"))!;
      await cacheFor(open(name)).put(at(chunk(file)), value);
    },
    staticFiles: () =>
      Array.from(stores)
        .filter(([name]) => name.startsWith("at-static-"))
        .flatMap(([, entries]) => Array.from(entries.keys(), (url) => url.slice(ORIGIN.length))),
  };
}

const savePage = (path: string, files: string[] = []) => ({
  type: "save-page",
  url: at(path),
  files: files.map((file) => at(chunk(file))),
});

/** A tool's page as one deploy serves it: its HTML names that deploy's script. */
const deployed = (deploy: number) => () =>
  response(`rice-scoring, deploy ${deploy}`, {
    body: `<script src="${chunk(`rice-${deploy}.js`)}" async=""></script>`,
  });

describe("the first page a visitor opens", () => {
  it("is saved once the app names it, and opens offline", async () => {
    const worker = loadWorker();
    await worker.start();
    // The page and its scripts arrived before the worker existed.
    expect(worker.savedPages()).toEqual([]);

    await worker.tell(savePage("/planning-poker", ["framework.js", "poker.js"]));

    expect(await worker.offline("/planning-poker")).toBe("fresh /planning-poker");
    expect(await worker.offlineFile("framework.js")).toBe(`fresh ${chunk("framework.js")}`);
    expect(await worker.offlineFile("poker.js")).toBe(`fresh ${chunk("poker.js")}`);
  });

  it("waits for a slow chunk before offering a page offline while saving other files in parallel", async () => {
    const worker = loadWorker();
    await worker.start();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const files = Array.from({ length: 24 }, (_, i) => `chunk-${i}.js`);
    let waiting = 0;
    for (const file of files)
      worker.special.set(chunk(file), async () => {
        waiting++;
        await gate;
        return response(file);
      });
    const done = worker.tell(savePage("/sm-notebook", files));
    try {
      await vi.waitFor(() => expect(waiting).toBeGreaterThan(1));
      expect(waiting).toBeLessThan(files.length);
      expect(worker.savedPages()).toEqual([]);
    } finally {
      release();
      await done;
    }
    expect(worker.savedPages()).toEqual([at("/sm-notebook")]);
    expect(await worker.offlineFile(files[0])).toBe(files[0]);
    expect(await worker.offlineFile(files[23])).toBe(files[23]);
  });

  it("keeps a working copy if a new build is missing a required asset and retries the next visit", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.special.set("/rice-scoring", deployed(1));
    await worker.tell(savePage("/rice-scoring"));
    worker.later(8);
    worker.special.set("/rice-scoring", deployed(2));
    worker.special.set(chunk("rice-2.js"), () =>
      response("unavailable", { ok: false, status: 503 })
    );
    await worker.tell(savePage("/rice-scoring"));
    expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 1");
    worker.special.delete(chunk("rice-2.js"));
    await worker.tell(savePage("/rice-scoring"));
    expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 2");
    expect(await worker.offlineFile("rice-2.js")).toBe(`fresh ${chunk("rice-2.js")}`);
  });

  it.each(["js", "css"])(
    "preserves the previous page when a full navigation loses a %s file",
    async (ext) => {
      const worker = loadWorker();
      await worker.start();
      const path = "/rice-scoring";
      worker.special.set(path, deployed(1));
      await worker.tell(savePage(path));

      const file = chunk(`rice-2.${ext}`);
      const html =
        ext === "js" ? `<script src="${file}"></script>` : `<link rel="stylesheet" href="${file}">`;
      worker.special.set(path, () =>
        response("deploy 2", {
          headers: new Headers({ "Content-Type": "text/html; charset=utf-8" }),
          body: html,
        })
      );
      worker.special.set(file, () => response("unavailable", { ok: false, status: 503 }));
      await worker.load(path, []);
      expect(await worker.offline(path)).toBe("rice-scoring, deploy 1");
      expect(await worker.offlineFile("rice-1.js")).toBe(`fresh ${chunk("rice-1.js")}`);
      worker.special.delete(file);
      await worker.load(path, []);
      expect(await worker.offline(path)).toBe("deploy 2");
      expect(await worker.offlineFile(file)).toBe(`fresh ${file}`);
    }
  );

  it.each(["js", "css"])(
    "retries after a server sends an HTML fallback with status 200 for %s",
    async (ext) => {
      const worker = loadWorker();
      await worker.start();
      worker.special.set("/rice-scoring", deployed(1));
      await worker.tell(savePage("/rice-scoring"));
      const name = `rice-2.${ext}`;
      const file = chunk(name);
      const html = new Headers({ "Content-Type": "text/html; charset=UTF-8" });
      const body =
        ext === "js" ? `<script src="${file}"></script>` : `<link rel="stylesheet" href="${file}">`;
      worker.special.set("/rice-scoring", () => response("new build", { headers: html, body }));
      worker.special.set(file, () =>
        response("fallback page", { headers: html, body: "<h1>Please try later</h1>" })
      );
      await worker.load("/rice-scoring", [name]);
      expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 1");
      expect(await worker.offlineFile(name)).toBe("network error");
      worker.special.delete(file);
      await worker.load("/rice-scoring", []);
      expect(await worker.offline("/rice-scoring")).toBe("new build");
      expect(await worker.offlineFile(name)).toBe(`fresh ${file}`);
    }
  );

  it("repairs a script that an earlier worker saved as HTML", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.script("valid.js");
    await worker.seedStatic(
      "bundle.js",
      response("unusable", { headers: new Headers({ "Content-Type": "text/html" }) })
    );
    expect(await worker.script("bundle.js")).toBe(`fresh ${chunk("bundle.js")}`);
    expect(await worker.offlineFile("bundle.js")).toBe(`fresh ${chunk("bundle.js")}`);
    expect(await worker.offlineFile("valid.js")).toBe(`fresh ${chunk("valid.js")}`);
  });

  it("keeps its files through the weekly trim, as a page load's are kept", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.tell(savePage("/planning-poker", ["framework-1.js", "poker.js"]));
    for (let week = 1; week <= 6; week++) {
      worker.later(7);
      await worker.load("/retro", ["framework-2.js", "retro.js"]);
    }

    expect(await worker.offline("/planning-poker")).toBe("fresh /planning-poker");
    expect(await worker.offlineFile("framework-1.js")).toBe(`fresh ${chunk("framework-1.js")}`);
    expect(await worker.offlineFile("poker.js")).toBe(`fresh ${chunk("poker.js")}`);
  });

  it("is saved under its episode when it's a comic", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.tell(savePage("/comics?ep=07&src=poster"));

    expect(await worker.offline("/comics?ep=7")).toBe("fresh /comics?ep=07&src=poster");
    expect(await worker.offline("/comics?ep=8")).toBe("status 503");
  });

  it("isn't fetched again when a copy is already saved", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.load("/retro", ["retro.js"]);
    await worker.load("/comics?ep=7", []);
    const fetched = worker.network.mock.calls.length;

    await worker.tell(savePage("/retro?tab=actions", ["retro.js"]));
    await worker.tell(savePage("/comics?ep=07&src=poster"));

    expect(worker.network.mock.calls.length).toBe(fetched);
  });

  it("is saved only where a page load would be saved", async () => {
    const worker = loadWorker();
    await worker.start();
    // An owner page sends a visitor to sign in: that answer isn't this page.
    worker.special.set("/sprint-cockpit", (init) =>
      init?.redirect === "manual"
        ? response("redirect", { ok: false, status: 0, type: "opaqueredirect" })
        : response("the sign-in page")
    );
    worker.special.set("/private", () =>
      response("private", { headers: new Headers({ "Cache-Control": "no-store" }) })
    );

    await worker.tell(savePage("/settings"));
    await worker.tell(savePage("/auth/sign-in"));
    await worker.tell(savePage("/sprint-cockpit"));
    await worker.tell(savePage("/private"));
    await worker.tell({ type: "save-page", url: "https://elsewhere.test/retro", files: [] });
    worker.setOnline(false);
    await worker.tell(savePage("/retro"));
    worker.setOnline(true);

    expect(worker.savedPages()).toEqual([]);
    // Pages never saved aren't even fetched.
    expect(worker.network.mock.calls.map(([request]) => request.url)).toEqual([
      at("/sprint-cockpit"),
      at("/private"),
      at("/retro"),
    ]);
  });

  it("takes only the site's own static files from the list", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.tell({
      type: "save-page",
      url: at("/retro"),
      files: [
        at(chunk("retro.js")),
        `https://cdn.elsewhere.test${chunk("other.js")}`,
        at("/api/health"),
        at("/_next/static/css/app.css"),
        42,
        "not an address",
      ],
    });

    expect(worker.savedPages()).toEqual([at("/retro")]);
    expect(worker.staticFiles().sort()).toEqual([chunk("retro.js"), "/_next/static/css/app.css"]);
  });

  it("leaves every other message alone", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.tell(null);
    await worker.tell("save-page");
    await worker.tell({ type: "skip-waiting" });
    await worker.tell({ type: "save-page", url: 42 });

    expect(worker.network).not.toHaveBeenCalled();
    expect(worker.savedPages()).toEqual([]);
  });
});

describe("a page reached by an in-app link", () => {
  it("is saved once the app names it, fetching only its HTML", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.load("/", ["framework.js"]);
    // The link fetches the page's RSC payload, which the worker leaves to the
    // network, and the page's own script, which it saves.
    await worker.script("rice.js");
    worker.special.set("/rice-scoring", () =>
      response("fresh /rice-scoring", {
        body: `<script src="${chunk("framework.js")}" async=""></script><script src="${chunk("rice.js")}" async=""></script>`,
      })
    );
    const fetched = worker.network.mock.calls.length;

    await worker.tell(savePage("/rice-scoring", ["framework.js", "rice.js"]));

    expect(worker.network.mock.calls.slice(fetched).map(([request]) => request.url)).toEqual([
      at("/rice-scoring"),
    ]);
    expect(await worker.offline("/rice-scoring")).toBe("fresh /rice-scoring");
    expect(await worker.offlineFile("rice.js")).toBe(`fresh ${chunk("rice.js")}`);
  });

  it("is saved with the files its HTML names, in a tab open since an older deploy", async () => {
    const worker = loadWorker();
    await worker.start();
    await worker.load("/", ["framework-1.js"]);
    // Weeks and a deploy later, the same tab follows a link to a tool not
    // used before, loading its own deploy's script for it...
    worker.later(21);
    await worker.script("rice-1.js");
    // ...while the page's HTML fetched now is the new deploy's.
    const page = chunk("app/(tools)/rice-scoring/page-2.js");
    const style = "/_next/static/css/app-2.css?dpl=d2&v=2";
    const font = "/_next/static/media/font-2.woff2";
    worker.special.set("/rice-scoring", () =>
      response("fresh /rice-scoring", {
        body: [
          `<link rel="stylesheet" href="${style.replace("&", "&amp;")}"/>`,
          `<script src="${chunk("framework-2.js")}" async=""></script>`,
          `<script src="${page}" async=""></script>`,
          `<script>self.__next_f.push([1,":HL[\\"${font}\\",\\"font\\"]"])</script>`,
        ].join(""),
      })
    );
    await worker.tell(savePage("/rice-scoring", ["framework-1.js", "rice-1.js"]));
    // The home page is loaded again each week, so the first week's cache goes.
    for (let week = 1; week <= 6; week++) {
      worker.later(7);
      await worker.load("/", ["framework-3.js"]);
    }

    expect(await worker.offline("/rice-scoring")).toBe("fresh /rice-scoring");
    for (const file of [chunk("framework-2.js"), page, style, font]) {
      expect(await worker.offlineFile(file)).toBe(`fresh ${file}`);
    }
  });
});

describe("a page the app names again", () => {
  /** Next sends a page it renders for each visit like this. */
  const rendered = () =>
    response("rendered for this visit", {
      headers: new Headers({
        "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
      }),
    });
  const signIn = (init?: RequestInit) =>
    init?.redirect === "manual"
      ? response("redirect", { ok: false, status: 0, type: "opaqueredirect" })
      : response("the sign-in page");
  /** The pages the worker has asked the network for, leaving out static files. */
  const fetchedPaths = (worker: ReturnType<typeof loadWorker>) =>
    worker.network.mock.calls
      .map(([request]) => request.url.slice(ORIGIN.length))
      .filter((path) => !path.startsWith("/_next/static/"));

  it("isn't fetched again for a week when its answer can't be saved", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.special.set("/which-colleague", rendered);
    for (let ep = 1; ep <= 4; ep++) worker.special.set(`/squad-session?ep=${ep}`, rendered);
    worker.special.set("/sprint-cockpit", signIn);

    for (let ep = 1; ep <= 3; ep++) {
      await worker.tell(savePage("/which-colleague"));
      await worker.tell(savePage(`/squad-session?ep=${ep}`));
      await worker.tell(savePage("/sprint-cockpit"));
    }
    // A new worker of the same version still knows.
    await worker.start();
    worker.later(6);
    await worker.tell(savePage("/which-colleague"));
    await worker.tell(savePage("/squad-session?ep=3"));

    expect(fetchedPaths(worker)).toEqual([
      "/which-colleague",
      "/squad-session?ep=1",
      "/sprint-cockpit",
    ]);

    worker.later(1);
    await worker.tell(savePage("/which-colleague"));
    await worker.tell(savePage("/squad-session?ep=4"));

    expect(fetchedPaths(worker).slice(3)).toEqual(["/which-colleague", "/squad-session?ep=4"]);
    expect(worker.savedPages()).toEqual([]);
  });

  it("is still saved after a try that never reached the server", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.setOnline(false);
    await worker.tell(savePage("/retro"));
    worker.setOnline(true);
    await worker.tell(savePage("/retro"));

    expect(worker.savedPages()).toEqual([at("/retro")]);
  });

  it("is remembered as unsaved among the latest 60 such pages only", async () => {
    const worker = loadWorker();
    await worker.start();
    for (let page = 0; page <= 60; page++) {
      worker.special.set(`/room/${page}`, rendered);
      await worker.tell(savePage(`/room/${page}`));
    }
    const fetched = worker.network.mock.calls.length;

    await worker.tell(savePage("/room/1"));
    await worker.tell(savePage("/room/0"));

    expect(fetchedPaths(worker).slice(fetched)).toEqual(["/room/0"]);
  });

  it("is fetched again once its copy is a week old, in place of the copy offline gives", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.special.set("/rice-scoring?view=grid", deployed(1));
    await worker.tell(savePage("/rice-scoring?view=grid", ["rice-1.js"]));
    // A deploy later, a tab still on the first one follows a link to it again.
    for (const view of ["grid", "list"]) {
      worker.special.set(`/rice-scoring?view=${view}`, deployed(2));
    }
    worker.later(6);
    await worker.tell(savePage("/rice-scoring?view=list", ["rice-1.js"]));

    expect(fetchedPaths(worker)).toEqual(["/rice-scoring?view=grid"]);

    worker.later(1);
    await worker.tell(savePage("/rice-scoring?view=list", ["rice-1.js"]));

    expect(fetchedPaths(worker)).toEqual(["/rice-scoring?view=grid", "/rice-scoring?view=list"]);
    expect(worker.savedPages()).toEqual([at("/rice-scoring?view=list")]);
    expect(await worker.offline("/rice-scoring?view=list")).toBe("rice-scoring, deploy 2");
    expect(await worker.offlineFile("rice-2.js")).toBe(`fresh ${chunk("rice-2.js")}`);
  });

  it("moves its save on when fetched again, so the week of its first save can go", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.special.set("/rice-scoring", deployed(1));
    await worker.tell(savePage("/rice-scoring", ["rice-1.js"]));
    worker.later(7);
    worker.special.set("/rice-scoring", deployed(2));
    // A tab opened on the new deploy.
    await worker.tell(savePage("/rice-scoring", ["rice-2.js"]));
    for (let week = 1; week <= 6; week++) {
      worker.later(7);
      await worker.load("/", [`home-${week}.js`]);
    }

    expect(worker.staticFiles()).not.toContain(chunk("rice-1.js"));
    expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 2");
    expect(await worker.offlineFile("rice-2.js")).toBe(`fresh ${chunk("rice-2.js")}`);
  });
});

/**
 * Review note on D04: a page load saves a page under its whole address, so a
 * tool opened by two share links had two copies, and offline gave whichever
 * the cache lists first. A copy saved again moves to the end of that list.
 */
describe("a page saved under more than one query", () => {
  /** Outside the comics the query is read in the browser: each address gets the same HTML. */
  const serve = (worker: ReturnType<typeof loadWorker>, deploy: number) => {
    for (const query of ["", "?s=a", "?s=b"]) {
      worker.special.set(`/rice-scoring${query}`, deployed(deploy));
    }
  };
  /** The pages the worker asks the network for while this runs, leaving out static files. */
  const pagesFetched = async (worker: ReturnType<typeof loadWorker>, run: () => Promise<void>) => {
    const from = worker.network.mock.calls.length;
    await run();
    return worker.network.mock.calls
      .slice(from)
      .map(([request]) => request.url.slice(ORIGIN.length))
      .filter((path) => !path.startsWith("/_next/static/"));
  };

  it("gives offline the copy its latest page load saved", async () => {
    const worker = loadWorker();
    await worker.start();
    serve(worker, 1);
    await worker.load("/rice-scoring?s=a", ["rice-1.js"]);
    worker.later(1);
    await worker.load("/rice-scoring?s=b", ["rice-1.js"]);
    await worker.load("/retro", []);
    await worker.load("/comics?ep=5", []);
    // Each comic is a page of its own, so a later episode leaves the earlier one.
    worker.later(1);
    await worker.load("/comics?ep=6", []);
    // A deploy later, the first share link is opened again.
    worker.later(1);
    serve(worker, 2);
    await worker.load("/rice-scoring?s=a", ["rice-2.js"]);

    expect(await worker.offline("/rice-scoring?s=b")).toBe("rice-scoring, deploy 2");
    // Other pages, and each comic, keep their own copies.
    expect(worker.savedPages()).toEqual([
      at("/retro"),
      at("/comics?ep=5"),
      at("/comics?ep=6"),
      at("/rice-scoring?s=a"),
    ]);
  });

  it("gives offline the copy a link saves again, and fetches it once that week", async () => {
    const worker = loadWorker();
    await worker.start();
    serve(worker, 1);
    await worker.load("/rice-scoring?s=a", ["rice-1.js"]);
    worker.later(1);
    await worker.load("/rice-scoring?s=b", ["rice-1.js"]);
    // A week and a deploy later, an in-app link opens the tool.
    worker.later(7);
    serve(worker, 2);

    expect(
      await pagesFetched(worker, () => worker.tell(savePage("/rice-scoring", ["rice-2.js"])))
    ).toEqual(["/rice-scoring"]);
    expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 2");
    expect(await worker.offline("/rice-scoring?s=b")).toBe("rice-scoring, deploy 2");
    expect(
      await pagesFetched(worker, () => worker.tell(savePage("/rice-scoring?s=b", ["rice-2.js"])))
    ).toEqual([]);
    expect(worker.savedPages()).toEqual([at("/rice-scoring")]);
  });

  it("gives offline a link's fresh copy, not one saved while the device's clock was ahead", async () => {
    const worker = loadWorker();
    await worker.start();
    serve(worker, 1);
    // A share link is opened while the device's clock runs a month ahead...
    worker.later(30);
    await worker.load("/rice-scoring?s=a", ["rice-1.js"]);
    // ...then the clock is put right, and a deploy later an in-app link opens the tool, three times.
    worker.later(-30);
    serve(worker, 2);

    expect(
      await pagesFetched(worker, async () => {
        for (let visit = 1; visit <= 3; visit++) {
          await worker.tell(savePage("/rice-scoring", ["rice-2.js"]));
        }
      })
    ).toEqual(["/rice-scoring"]);
    expect(await worker.offline("/rice-scoring")).toBe("rice-scoring, deploy 2");
    expect(await worker.offline("/rice-scoring?s=a")).toBe("rice-scoring, deploy 2");
    expect(worker.savedPages()).toEqual([at("/rice-scoring")]);
  });

  it("lets the week of an earlier copy's files go once a later copy is saved", async () => {
    const worker = loadWorker();
    await worker.start();
    serve(worker, 1);
    await worker.load("/rice-scoring?s=a", ["rice-1.js"]);
    worker.later(7);
    serve(worker, 2);
    await worker.load("/rice-scoring?s=b", ["rice-2.js"]);
    for (let week = 1; week <= 6; week++) {
      worker.later(7);
      await worker.load("/", [`home-${week}.js`]);
    }

    expect(worker.staticFiles()).not.toContain(chunk("rice-1.js"));
    expect(await worker.offline("/rice-scoring?s=a")).toBe("rice-scoring, deploy 2");
    expect(await worker.offlineFile("rice-2.js")).toBe(`fresh ${chunk("rice-2.js")}`);
  });
});

describe("the files every page needs under a name that stays the same", () => {
  const FILES = ["/amr-network.css", "/amr-network.js", "/AT.svg"];

  it("are there offline from the first visit on, though no page asked this worker for them", async () => {
    const worker = loadWorker();
    await worker.start();
    for (const file of FILES) expect(await worker.offlineFile(file)).toBe(`fresh ${file}`);
    // A file the worker doesn't keep stays the browser's own business.
    await expect(worker.offlineFile("/ae-outcomes.js")).rejects.toThrow();
  });

  it("come from the server while there is one, and offline as they last were", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.special.set("/amr-network.css", () => response("the header's next look"));
    expect(await worker.file("/amr-network.css")).toBe("the header's next look");
    expect(await worker.offlineFile("/amr-network.css")).toBe("the header's next look");
    // An error page isn't kept in its place.
    worker.special.set("/amr-network.css", () => response("error", { ok: false, status: 502 }));
    expect(await worker.file("/amr-network.css")).toBe("error");
    expect(await worker.offlineFile("/amr-network.css")).toBe("the header's next look");
  });

  it("keeps a working header when a fallback page arrives instead of a stylesheet", async () => {
    const worker = loadWorker();
    await worker.start();
    const file = "/amr-network.css";
    worker.special.set(file, () =>
      response("fallback", { headers: new Headers({ "Content-Type": "text/html; charset=utf-8" }) })
    );
    await worker.file(file);
    expect(await worker.offlineFile(file)).toBe(`fresh ${file}`);
  });

  it("outlive the next worker's start", async () => {
    const worker = loadWorker();
    await worker.start();
    worker.setOnline(false);
    await worker.start();
    expect(await worker.offlineFile("/AT.svg")).toBe("fresh /AT.svg");
  });

  it("are the ones the pages ask for", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const sidebar = readFileSync(join(process.cwd(), "src/components/layout/sidebar.tsx"), "utf8");
    expect(layout).toContain('href="/amr-network.css"');
    expect(layout).toContain('src="/amr-network.js"');
    expect(sidebar).toContain('"/AT.svg"');
  });
});
