/*
 * Agile Toolkit service worker — offline support for pages you've visited.
 *
 * Visitors' work already lives in localStorage, so once a tool's page and
 * its scripts are cached the tool keeps working without a connection.
 *
 *  - /_next/static/* (content-hashed, immutable): cache first, in one cache
 *    per week (see "Static files by week" below), so old deploys' files go.
 *  - The few files every page needs under a name that stays the same (the
 *    header all of Amr's sites share, the logo): network first; on failure,
 *    the last copy. Saved as this worker installs, too: the first page asked
 *    for them before it was here.
 *  - Page navigations: network first; on failure, the last copy of that
 *    same page; failing that, a small offline page.
 *  - A page the app names in a message (the first one opened, and those
 *    reached by in-app links): fetched and saved with its files if no copy
 *    of it is, or its copy is a week old (see "Pages this worker never saw"
 *    below).
 *  - A share from another app (the manifest's share_target posts it to
 *    /canvas?shared=1): kept in a cache of its own for the board to take
 *    (lib/whiteboard/shared-in), and never sent to the server.
 *  - Everything else (API, auth, Supabase, AI providers, RSC fetches, the
 *    mascot sheet) is left to the network and the browser's HTTP cache.
 *
 * A response from the network goes to the page as soon as it arrives, so a
 * page's HTML streams in as the server sends it. Saving the copy runs beside
 * it, kept alive with waitUntil, and a save that fails or stalls never holds
 * the response back or swaps it for an older copy. A cache that can't be
 * read (a full or broken disk) is treated as holding nothing.
 *
 * Bump VERSION to drop every cache on the next activation. The app can
 * switch this worker off with NEXT_PUBLIC_DISABLE_SW=1 (see
 * components/pwa/service-worker.tsx), which unregisters it.
 */
const VERSION = "v2";
const STATIC_CACHE = `at-static-${VERSION}`;
const PAGE_CACHE = `at-pages-${VERSION}`;
/**
 * When each saved page was saved, by this device's clock, under the page's own
 * key. While a new copy is being stored, its time sits beside the earlier
 * copy's, separated by a space (see handleNavigation).
 */
const PAGE_TIMES = `at-page-times-${VERSION}`;
const MAX_PAGES = 60;
/** SITE_FILES, as last had from the server. */
const SITE_CACHE = `at-site-${VERSION}`;
/** Without these a page saved here opens with its header in pieces. */
const SITE_FILES = ["/amr-network.css", "/amr-network.js", "/AT.svg"];
/**
 * Pages the app named whose answer couldn't be saved, with when it came
 * (see "Pages this worker never saw").
 */
const UNSAVED_PAGES = `at-unsaved-pages-${VERSION}`;

/*
 * Static files by week. Every deploy brings new file names, and a cache that
 * only ever grows fills the device's storage. So files are kept in one cache
 * per week, `${STATIC_CACHE}-w<week>`; STATIC_CACHE itself holds what was
 * saved before weeks. A file found in an earlier week's cache is copied into
 * this week's, so each week's cache holds the files used that week. When a
 * new week starts, the caches older than the newest KEEP_WEEKS are dropped,
 * except a week in which a page still saved here was saved: that page's
 * files were loaded with it, so they are in that week, and it needs them
 * offline. A page saved before these times were kept counts as saved before
 * weeks.
 *
 * Known limit, a tab left open: its page goes on asking for files after it
 * was saved (a dialog's script the first time the dialog opens, say), and
 * each lands in the week it is first asked for. The page keeps only its save
 * time's week, and the next one if it was saved less than SLACK_MS before
 * that one started. A file first asked for in any later week is only in
 * that week's cache or newer ones, which can be dropped while the page stays
 * saved. Offline, the page then opens without it (that dialog won't load).
 * Keeping it would need to know which saved page asked for each file.
 */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_WEEKS = 4;
/** A page saved this close to a week's start may load more files in that week. */
const SLACK_MS = 24 * 60 * 60 * 1000;
/** What another app shared, until the board takes it (lib/whiteboard/shared-in names it too). */
const SHARED_CACHE = "canvas-shared";
const SHARED_MAX_FILES = 20;

/** Routes that must never come from a cache. */
const NEVER_CACHE = /^\/(api|auth|settings|guest|not-authorized)(\/|$)/;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  for (const file of SITE_FILES) {
    inBackground(event, () =>
      fetchSiteFile(event, new Request(new URL(file, self.location.origin)))
    );
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        const ours =
          key === PAGE_CACHE ||
          key === PAGE_TIMES ||
          key === UNSAVED_PAGES ||
          key === SITE_CACHE ||
          staticWeekOf(key) !== null;
        if (key.startsWith("at-") && !ours) {
          await caches.delete(key);
        }
      }
      await self.clients.claim();
    })()
  );
});

const staticCacheFor = (week) => `${STATIC_CACHE}-w${week}`;

/**
 * The week a cache of this version's static files holds: -Infinity for the
 * one from before weeks, null for any other cache.
 */
function staticWeekOf(name) {
  if (name === STATIC_CACHE) return -Infinity;
  const week = name.startsWith(`${STATIC_CACHE}-w`) ? name.slice(STATIC_CACHE.length + 2) : "";
  return /^\d+$/.test(week) ? Number(week) : null;
}

/**
 * The times in a page's record: -Infinity alone for a copy saved before these
 * times were kept.
 */
async function timesOf(times, key) {
  const record = await times.match(key);
  const saved = record ? (await record.text()).split(" ").map(Number).filter(Boolean) : [];
  return saved.length ? saved : [-Infinity];
}

/** When each saved page was saved; -Infinity for one saved before these times were kept. */
async function savedPageTimes() {
  const pages = await caches.open(PAGE_CACHE);
  const times = await caches.open(PAGE_TIMES);
  const saved = [];
  for (const page of await pages.keys()) saved.push(...(await timesOf(times, page)));
  return saved;
}

/** Drops the static caches no saved page and no recent week needs. */
async function trimStatic(current) {
  const names = new Set(await caches.keys());
  names.add(staticCacheFor(current));
  const weeks = Array.from(names, (name) => ({ name, week: staticWeekOf(name) }))
    .filter(({ week }) => week !== null)
    .sort((a, b) => a.week - b.week);
  const old = weeks.slice(0, Math.max(0, weeks.length - KEEP_WEEKS));
  if (!old.length) return;
  const saved = await savedPageTimes();
  for (const [i, { name, week }] of old.entries()) {
    // Only a clock set back can make the week in use look old.
    if (week === current) continue;
    // A week's cache took new files until the next one started.
    const from = week * WEEK_MS - SLACK_MS;
    const until = weeks[i + 1].week * WEEK_MS;
    if (!saved.some((time) => time >= from && time < until)) await caches.delete(name);
  }
}

/** The week this worker last checked for a new start, and that check. */
let weekCheck = null;

/**
 * Before the first static file of a new week, drops the weeks nothing needs
 * any more. Once per week and worker, shared by the requests that start it.
 */
function startWeek(event, week) {
  if (!weekCheck || weekCheck.week !== week) {
    const ready = caches.has(staticCacheFor(week)).then(
      (started) => {
        if (!started) inBackground(event, () => trimStatic(week));
      },
      () => {}
    );
    weekCheck = { week, ready };
  }
  return weekCheck.ready;
}

async function trimPages() {
  const cache = await caches.open(PAGE_CACHE);
  const times = await caches.open(PAGE_TIMES);
  const keys = await cache.keys();
  for (const request of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) {
    await cache.delete(request);
    await times.delete(request);
  }
}

// A server can answer a missing file with a successful HTML fallback.
// It cannot replace a script or a style, including one saved by an older worker.
function isHTML(response) {
  return /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(
    response.headers.get("Content-Type") || ""
  );
}

function cacheable(response) {
  if (!response || !response.ok || response.type !== "basic") return false;
  const cc = response.headers.get("Cache-Control") || "";
  return !/no-store/i.test(cc) && !response.headers.has("Set-Cookie");
}

/**
 * Runs cache upkeep beside the response instead of before it. waitUntil keeps
 * the worker alive until the work is done; a failure there only means a copy
 * isn't saved. Call it before the response is handed over, while the event
 * still accepts more work.
 */
function inBackground(event, work) {
  event.waitUntil(work().catch(() => {}));
}

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | Agile Toolkit</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f1e6;color:#1d1a18;font:16px/1.5 system-ui,sans-serif;padding:24px}main{max-width:28rem;background:#fffcf5;border:2px solid #2b2622;border-radius:9px 7px 10px 6px/7px 10px 6px 9px;box-shadow:3px 3px 0 0 #1d1a18;padding:24px}a{color:#873a16}</style></head><body><main><h1>You're offline</h1><p>This page isn't saved on this device, so it can't open until you're back online. Other pages you've opened here may still work offline. Your data is saved in this browser.</p><p><a href="/">Go to the home page</a></p></main></body></html>`;

/** lib/comics/entry's EP_PATTERN: 1-99999, with a leading zero allowed on 1-9. */
const EP_PATTERN = /^(?:0?[1-9]|[1-9]\d{1,4})$/;

/**
 * What a page is saved under. Every comic is /comics?ep=NN, so there the episode
 * says which page this is, and nothing else does: a printed QR's `src` is tidied
 * away once it's counted, so the copy saved under a scan must still be found
 * under the tidied address, and the printed ep=07 is the site's own ep=7.
 * Elsewhere the query is only page state.
 */
function pageKey(request) {
  const url = new URL(request.url);
  if (url.pathname !== "/comics") return { key: request, ignoreSearch: true };
  const ep = url.searchParams.getAll("ep");
  const key = new URL("/comics", url.origin);
  if (ep.length === 1)
    key.searchParams.set("ep", EP_PATTERN.test(ep[0]) ? String(Number(ep[0])) : ep[0]);
  return { key: key.href, ignoreSearch: false };
}

/**
 * This page's saved copy, if there is one. Only this page's own copy: serving
 * another page's HTML under this URL would hydrate the wrong route. Then this
 * exact address, as the worker before pageKey saved pages.
 */
async function savedCopy(request) {
  const { key, ignoreSearch } = pageKey(request);
  const cache = await caches.open(PAGE_CACHE);
  return (await cache.match(key, { ignoreSearch })) || (await cache.match(request));
}

/** Each page's saves still being stored, by pageOf (see storePage). */
const pageSaves = new Map();

/**
 * Stores a page's copy under its key, with the time it was saved, once the
 * page's saves that began before this one are done. Outside the comics, the
 * page's copies saved before it under other queries then go.
 *
 * A page's saves are stored one at a time, in the order they began. Two tabs
 * loading one tool, or a link naming a page while its load is still storing
 * it, start saves that overlap. Stored side by side, an earlier save's copy
 * could land over a later one's, or between a later one's copy and its drop
 * of earlier copies, leaving the older copy, or with a third save no copy at
 * all. In order, the latest copy is the one left. A save whose HTML is slow
 * to arrive holds back only its own page's later saves, never a response or
 * another page's save; one that never finishes holds them until the browser
 * stops the worker, which drops them.
 */
async function storePage(request, copy, savedAt, prepare) {
  const page = pageOf(request);
  const save = (pageSaves.get(page) || Promise.resolve()).then(async () => {
    // Queue this save before waiting on its files so a more recent page load
    // always wins, even if the older build takes longer to download.
    if (prepare) await prepare();
    return storeCopy(request, copy, savedAt);
  });
  const done = save.catch(() => {});
  pageSaves.set(page, done);
  done.then(() => {
    if (pageSaves.get(page) === done) pageSaves.delete(page);
  });
  return save;
}

async function storeCopy(request, copy, savedAt) {
  const { key, ignoreSearch } = pageKey(request);
  const cache = await caches.open(PAGE_CACHE);
  const times = await caches.open(PAGE_TIMES);
  // Whichever copy the cache holds, its time must be in the record, or
  // the week holding its files could go while it stays. So this time
  // joins the earlier copy's before this copy is stored, and replaces it
  // only after. A write that fails or never finishes leaves the earlier
  // copy with its own time, or at worst keeps a week the page no longer
  // needs until its next save.
  const earlier = (await cache.match(key)) ? await timesOf(times, key) : [];
  await times.put(key, new Response([...earlier, savedAt].join(" ")));
  try {
    await cache.put(key, copy);
  } catch (error) {
    await (earlier.length ? times.put(key, new Response(earlier.join(" "))) : times.delete(key));
    throw error;
  }
  await times.put(key, new Response(String(savedAt))).catch(() => {});
  // Before the trim, so a dropped copy never pushes out another page.
  if (ignoreSearch) await dropEarlierCopies(cache, times, request, savedAt).catch(() => {});
  await trimPages();
}

/**
 * Outside the comics a page's HTML is the same whatever its query, but a page
 * load saves it under its whole address, so a tool opened by two share links
 * has two copies. Offline gives the first one the cache lists, and a copy
 * saved again moves to the end of that list, so the older copy would be the
 * one given, and its time would keep its week of files. So once a copy is
 * stored, the page's copies saved before it under other queries go, with
 * their times. So does one whose time is later than now: only a clock that
 * ran ahead saved it then, and it would stay the copy offline gives, and
 * the one a link finds too old to trust, until the clock caught up. A copy
 * saved between this copy's time and now stays: this worker stores a page's
 * saves one at a time, so only another worker's save (the one this worker
 * replaced, finishing its last saves) can have stored it meanwhile.
 *
 * The copy at this copy's own address always stays. Cache.put already
 * replaced the one before it, so it is this copy, or one such other worker's
 * save stored over it since. The caches tell addresses apart without their
 * fragments, so this does too.
 */
async function dropEarlierCopies(cache, times, request, savedAt) {
  const address = (url) => url.split("#")[0];
  for (const copy of await cache.keys(request, { ignoreSearch: true })) {
    if (address(copy.url) === address(request.url)) continue;
    const latest = Math.max(...(await timesOf(times, copy)));
    if (latest < savedAt || latest > Date.now()) {
      await cache.delete(copy);
      await times.delete(copy);
    }
  }
}

async function handleNavigation(event) {
  const { request } = event;
  let response;
  try {
    response = await fetch(request);
  } catch {
    let cached;
    try {
      cached = await savedCopy(request);
    } catch {
      // A cache that can't be read has no copy to give.
    }
    return (
      cached ||
      new Response(OFFLINE_HTML, {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      })
    );
  }
  if (cacheable(response)) {
    // The time and the copy are taken now, as the HTML starts to arrive and
    // before the page asks for its files: those land in this time's week or a
    // later one, never an earlier one, however long the HTML takes to store
    // or waits for the page's earlier saves.
    // A later week isn't always kept: see "Known limit" under "Static files
    // by week".
    const savedAt = Date.now();
    const copy = response.clone();
    // Reloads reach the worker before the app starts. A broken deploy
    // must leave the last working page available offline, just as it does
    // when the first visit or a link asks us to save a page by name.
    const prepare = isHTML(response) ? () => savePageFiles(event, copy, []) : undefined;
    inBackground(event, () => storePage(request, copy, savedAt, prepare));
  }
  return response;
}

/*
 * Pages this worker never saw. The app registers it once the first page has
 * loaded, so that page's HTML and first files arrive before any worker does,
 * and nothing saves them. A page reached by an in-app link arrives as an RSC
 * fetch, which isn't a page load, so it isn't saved either (see the fetch
 * listener). Once this worker is active, the app names each such page in a
 * message (components/pwa/service-worker.tsx), with the site's static files
 * the page has loaded. A page with no saved copy, or whose copy was saved
 * REFETCH_MS ago or more, is then fetched. Keep its original save time, but
 * only replace the offline HTML once its scripts and styles are stored. The
 * earlier working copy survives a partial update. Its files are the ones
 * its HTML refers to (a tab open since an earlier deploy loaded that
 * deploy's files, and the HTML fetched now is this deploy's), then the ones
 * the page loaded (fonts its styles asked for, say). They usually come from
 * the browser's HTTP cache, not the network.
 *
 * A page load saves its page again each time; a page reached only by links
 * is saved again this way. The fresh copy is then the one offline gives
 * (storePage drops the page's earlier copies), so that copy stays near the
 * live deploy, and its save time moves on, so the weekly trim can drop the
 * week of its first save.
 *
 * An answer that can't be saved (a page rendered for each visit, which Next
 * sends with no-store; a redirect to sign in; an error) is remembered for
 * REFETCH_MS, and the page isn't fetched again by name until then, so each
 * visit by link doesn't cost the server a second render. A try that never
 * reached the server isn't remembered. The latest MAX_PAGES such pages are
 * kept, each under its page's key without the query (outside the comics,
 * the query is only page state).
 */
const MAX_NAMED_FILES = 500;
const REFETCH_MS = WEEK_MS;

self.addEventListener("message", (event) => {
  const { data } = event;
  if (!data || data.type !== "save-page" || typeof data.url !== "string") return;
  inBackground(event, () => keepPage(event, data.url, data.files));
});

async function keepPage(event, url, files) {
  const page = new URL(url);
  page.hash = "";
  if (page.origin !== self.location.origin || NEVER_CACHE.test(page.pathname)) return;
  const request = new Request(page.href);
  const saved = await savedKey(request);
  if (saved && recent(Math.max(...(await timesOf(await caches.open(PAGE_TIMES), saved))))) {
    return;
  }
  const unsaved = await caches.open(UNSAVED_PAGES);
  const tried = await unsaved.match(pageOf(request));
  if (tried && recent(Number(await tried.text()))) return;
  // A redirect answers for another page, so it isn't followed, as a page
  // load doesn't follow one through here either; cacheable turns it away.
  const response = await fetch(request, { redirect: "manual" });
  if (!cacheable(response)) {
    await unsaved.put(pageOf(request), new Response(String(Date.now())));
    const keys = await unsaved.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) {
      await unsaved.delete(old);
    }
    return;
  }
  await storePage(request, response, Date.now(), () => savePageFiles(event, response, files));
}

/** Check the files named by this exact HTML before publishing it offline. */
async function savePageFiles(event, response, files) {
  const htmlFiles = namedFiles(filesIn(await response.clone().text()));
  const named = [...htmlFiles, ...(Array.isArray(files) ? files : [])];
  const urls = [...namedFiles(named)];
  let next = 0;
  let incomplete = false;
  // A first visit can load over a hundred chunks. Limit the number in
  // flight, while letting the rest proceed past one slow response.
  const saveFiles = async () => {
    while (next < urls.length) {
      const file = urls[next++];
      try {
        await handleStatic(event, new Request(file), true);
      } catch {
        // The open tab may name obsolete files from an earlier build.
        // Only a script or style referenced by this HTML blocks the save.
        if (htmlFiles.has(file) && /\.(?:m?js|css)$/i.test(new URL(file).pathname)) {
          incomplete = true;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, saveFiles));
  if (incomplete) throw new Error("Missing offline script or stylesheet");
}

/** The key of the copy savedCopy gives for this page, if there is one. */
async function savedKey(request) {
  const { key, ignoreSearch } = pageKey(request);
  const cache = await caches.open(PAGE_CACHE);
  return (await cache.keys(key, { ignoreSearch }))[0] || (await cache.keys(request))[0];
}

/** Whether this time, by this device's clock, is less than REFETCH_MS ago. */
function recent(time) {
  const now = Date.now();
  return time <= now && now - time < REFETCH_MS;
}

/**
 * Which page a request is for: a comic's key, or elsewhere its address
 * without the query or fragment. A page whose answer couldn't be saved is
 * remembered under it, and a page's saves are stored one at a time by it.
 */
function pageOf(request) {
  const { key, ignoreSearch } = pageKey(request);
  if (!ignoreSearch) return key;
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  return url.href;
}

/**
 * The site's static files a page's HTML refers to: its scripts, styles and
 * preloaded fonts, by address. A route group's parentheses are part of one.
 */
function filesIn(html) {
  const paths = html.match(/\/_next\/static\/[^"'\s<>\\]+/g) || [];
  return paths.map((path) => new URL(path.replace(/&amp;/g, "&"), self.location.origin).href);
}

/** The site's own static files in a list of addresses. */
function namedFiles(files) {
  const found = new Set();
  for (const file of Array.isArray(files) ? files : []) {
    if (found.size >= MAX_NAMED_FILES) break;
    try {
      const url = new URL(file);
      if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
        found.add(url.href);
      }
    } catch {
      // Not an address.
    }
  }
  return found;
}

async function handleStatic(event, request = event.request, savingPage = false) {
  const week = Math.floor(Date.now() / WEEK_MS);
  await startWeek(event, week);
  let cache = null;
  let earlier = null;
  try {
    cache = await caches.open(staticCacheFor(week));
    const cached = await cache.match(request);
    if (cached && !isHTML(cached)) return cached;
    earlier = await caches.match(request);
  } catch {
    // A cache that can't be read leaves the file to the network.
  }
  if (earlier && !isHTML(earlier)) {
    // Still in use, so this week keeps it too.
    if (savingPage) await cache.put(request, earlier);
    else {
      const copy = earlier.clone();
      inBackground(event, () => cache.put(request, copy));
    }
    return earlier;
  }
  const response = await fetch(request);
  if (cache && cacheable(response) && !isHTML(response)) {
    if (savingPage) await cache.put(request, response);
    else {
      const copy = response.clone();
      inBackground(event, () => cache.put(request, copy));
    }
  } else if (savingPage) {
    throw new Error("Offline asset was not cacheable");
  }
  return response;
}

/** One of SITE_FILES from the server, its copy saved beside. */
async function fetchSiteFile(event, request) {
  const response = await fetch(request);
  if (cacheable(response) && !isHTML(response)) {
    const copy = response.clone();
    inBackground(event, async () => (await caches.open(SITE_CACHE)).put(request, copy));
  }
  return response;
}

/** One of SITE_FILES for a page: from the server, or else the copy saved last. */
async function handleSiteFile(event) {
  try {
    return await fetchSiteFile(event, event.request);
  } catch (error) {
    const saved = await caches
      .open(SITE_CACHE)
      .then((cache) => cache.match(event.request))
      .catch(() => undefined);
    if (saved && !isHTML(saved)) return saved;
    throw error;
  }
}

/**
 * Keeps a share for the board, then opens the board on it with a GET, so a
 * reload doesn't post it again. The one before it goes: a share is taken
 * once or not at all.
 */
async function handleShare(request) {
  const to = new URL("/canvas?shared=1", self.location.origin).href;
  try {
    const form = await request.formData();
    await caches.delete(SHARED_CACHE);
    const cache = await caches.open(SHARED_CACHE);
    const files = form
      .getAll("photos")
      .filter((f) => typeof f !== "string" && f.size > 0)
      .slice(0, SHARED_MAX_FILES);
    for (let i = 0; i < files.length; i++) {
      await cache.put(
        `/canvas-shared/${i}`,
        new Response(files[i], {
          headers: {
            "Content-Type": files[i].type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(files[i].name || `photo-${i + 1}`),
          },
        })
      );
    }
    const said = (name) => {
      const value = form.get(name);
      return typeof value === "string" ? value : "";
    };
    await cache.put(
      "/canvas-shared/words",
      new Response(JSON.stringify({ title: said("title"), text: said("text"), url: said("url") }), {
        headers: { "Content-Type": "application/json" },
      })
    );
  } catch {
    // Nothing kept: the board says the share didn't arrive.
  }
  return Response.redirect(to, 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === "/canvas" && url.searchParams.has("shared")) {
    event.respondWith(handleShare(request));
    return;
  }
  if (request.method !== "GET") return;
  if (NEVER_CACHE.test(url.pathname)) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStatic(event));
    return;
  }
  if (SITE_FILES.includes(url.pathname)) {
    event.respondWith(handleSiteFile(event));
    return;
  }
  // Full page loads only. App Router client navigations fetch RSC payloads
  // (not "navigate" requests) and fall back to a full load when offline;
  // the app names those pages in a message ("Pages this worker never saw").
  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(event));
  }
});
