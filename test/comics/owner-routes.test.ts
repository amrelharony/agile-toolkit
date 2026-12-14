// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MAX_QUEUE_STORIES, MAX_SCHEDULE_ITEMS } from "@/lib/comics/queue";
import {
  MAX_FULL_STORY_SPAN,
  type OwnerStory,
  type OwnerStorySummary,
  type StoredPanel,
} from "@/lib/comics/story-input";

const ART = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}.webp`;

/** A hand-rolled Supabase double: enough query chain for these routes, nothing more. */
const h = vi.hoisted(() => ({
  auth: null as Response | null,
  adminCalls: 0,
  rows: [] as Record<string, unknown>[],
  writes: [] as { table: string; op: string; value?: unknown; ep?: unknown }[],
  rpc: vi.fn(async () => ({ error: null as { message: string } | null })),
  signed: vi.fn(async (path: string) => ({
    data: { path, token: "tok" },
    error: null as { message: string } | null,
  })),
  revalidated: [] as string[],
  bucket: [] as Record<string, unknown>[],
  removed: [] as string[][],
  entryRows: [] as Record<string, unknown>[],
  visitRows: [] as Record<string, unknown>[],
  since: [] as { table: string; column: string; value: unknown }[],
  missing: new Set<string>(),
  existsThrows: false,
  existsCalls: [] as string[],
  /** Each read of comic_stories' rows (not one by number), with its filters. */
  storyReads: [] as { eps?: unknown[]; min?: number; max?: number }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => h.revalidated.push(path),
}));
vi.mock("@/lib/auth/require-user", () => ({
  requireAuthorizedUser: async () => {
    if (h.auth) throw h.auth;
    return { user: { id: "owner" }, supabase: {} };
  },
}));

function storyQuery(table: string) {
  const state: {
    ep?: unknown;
    op: string;
    value?: unknown;
    eps?: unknown[];
    min?: number;
    max?: number;
    range?: [number, number];
  } = { op: "select" };
  /** The filters and the page cut, as PostgREST would apply them. */
  const filtered = (rows: Record<string, unknown>[]) => {
    const kept = rows.filter(
      (r) =>
        (state.eps === undefined || state.eps.includes(r.ep)) &&
        (state.min === undefined || Number(r.ep) >= state.min) &&
        (state.max === undefined || Number(r.ep) <= state.max)
    );
    return state.range ? kept.slice(state.range[0], state.range[1] + 1) : kept;
  };
  const result = () => {
    if (state.op === "update" || state.op === "delete" || state.op === "insert") {
      h.writes.push({ table, op: state.op, value: state.value, ep: state.ep });
    }
    if (state.op === "update" && state.ep !== undefined) {
      const row = h.rows.find((r) => r.ep === state.ep);
      if (!row) return { data: null, error: null };
      Object.assign(row, state.value);
      return { data: row, error: null };
    }
    if (state.op === "insert") {
      const row = {
        source_id: null,
        title: "",
        lesson: "",
        squad_question: "",
        cast_names: [],
        themes: [],
        panels: [],
        share_path: null,
        book_page: null,
        release_at: null,
        updated_at: "2026-11-02T00:00:00.000Z",
        ...(state.value as object),
      };
      h.rows.push(row);
      return { data: row, error: null };
    }
    if (state.ep !== undefined) {
      return { data: h.rows.find((r) => r.ep === state.ep) ?? null, error: null };
    }
    if (table === "comic_entry_counts") return { data: filtered(h.entryRows), error: null };
    if (table === "comic_visit_counts") return { data: filtered(h.visitRows), error: null };
    h.storyReads.push({ eps: state.eps, min: state.min, max: state.max });
    return { data: filtered(h.rows), error: null };
  };
  const chain: Record<string, unknown> = {
    select: () => chain,
    insert: (value: unknown) => {
      state.op = "insert";
      state.value = value;
      return chain;
    },
    update: (value: unknown) => {
      state.op = "update";
      state.value = value;
      return chain;
    },
    delete: () => {
      state.op = "delete";
      return chain;
    },
    eq: (column: string, value: unknown) => {
      if (column === "ep") state.ep = value;
      return chain;
    },
    in: (column: string, values: unknown[]) => {
      if (column === "ep") state.eps = values;
      return chain;
    },
    is: () => chain,
    not: () => chain,
    gte: (column: string, value: unknown) => {
      if (column === "ep") state.min = Number(value);
      else h.since.push({ table, column, value });
      return chain;
    },
    lte: (column: string, value: unknown) => {
      if (column === "ep") state.max = Number(value);
      return chain;
    },
    order: () => chain,
    limit: () => chain,
    range: (from: number, to: number) => {
      state.range = [from, to];
      return chain;
    },
    returns: () => chain,
    single: async () => result(),
    maybeSingle: async () => result(),
    then: (resolve: (v: unknown) => unknown) => resolve(result()),
  };
  return chain;
}

vi.mock("@/lib/squads/server", () => ({
  getSquadAdminClient: () => {
    h.adminCalls += 1;
    return {
      from: storyQuery,
      rpc: h.rpc,
      storage: {
        from: () => ({
          createSignedUploadUrl: h.signed,
          list: async () => ({ data: h.bucket, error: null }),
          exists: async (path: string) => {
            h.existsCalls.push(path);
            if (h.existsThrows) throw new Error("storage is down");
            return { data: !h.missing.has(path), error: null };
          },
          remove: async (paths: string[]) => {
            h.removed.push(paths);
            return { error: null };
          },
        }),
      },
    };
  },
}));

import * as uploadUrl from "@/app/api/comics/upload-url/route";
import * as stories from "@/app/api/comics/stories/route";
import * as story from "@/app/api/comics/stories/[ep]/route";
import * as release from "@/app/api/comics/stories/[ep]/release/route";
import * as reorder from "@/app/api/comics/queue/reorder/route";
import * as schedule from "@/app/api/comics/queue/schedule/route";
import * as unused from "@/app/api/comics/unused-art/route";
import * as entries from "@/app/api/comics/entries/route";
import * as licence from "@/app/api/comics/licence-requests/route";
import * as licenceOne from "@/app/api/comics/licence-requests/[id]/route";
import * as notes from "@/app/api/comics/guestbook-notes/route";
import * as noteOne from "@/app/api/comics/guestbook-notes/[id]/route";
import * as extras from "@/app/api/comics/stories/[ep]/extras/route";
import * as insights from "@/app/api/comics/insights/route";
import * as shortlist from "@/app/api/comics/stories/[ep]/shortlist/route";

const HOST = "agile.test";
const UUID = "11111111-1111-4111-8111-111111111111";

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`https://${HOST}${path}`, {
    method,
    headers: { host: HOST, ...(method === "GET" ? {} : { origin: `https://${HOST}` }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

type Handler = (req: NextRequest, ctx: never) => Promise<Response>;
const call = (handler: unknown, request: NextRequest, params: object = {}) =>
  (handler as Handler)(request, { params } as never);

const panel = (over: Partial<StoredPanel> = {}): StoredPanel => ({
  pathFull: ART(1),
  pathSmall: ART(2),
  width: 1536,
  height: 1024,
  alt: "Two colleagues at a printer.",
  dialogue: [],
  signs: [],
  needsReview: false,
  creditCorner: "bottom-right",
  ...over,
});

function row(ep: number, over: Record<string, unknown> = {}) {
  return {
    ep,
    collection: ep <= 26 ? "book" : "weekly",
    source_id: null,
    title: `Story ${ep}`,
    lesson: "",
    squad_question: "",
    cast_names: [],
    themes: [],
    panels: [panel()],
    share_path: ART(3),
    book_page: null,
    release_at: null,
    first_released_at: null,
    updated_at: "2026-11-01T00:00:00.000Z",
    ...over,
  };
}

const PAST = "2026-01-01T07:00:00.000Z";
const FUTURE = "2099-01-05T07:00:00.000Z";

beforeEach(() => {
  h.auth = null;
  h.adminCalls = 0;
  h.rows = [];
  h.writes = [];
  h.revalidated = [];
  h.bucket = [];
  h.removed = [];
  h.entryRows = [];
  h.visitRows = [];
  h.since = [];
  h.missing = new Set();
  h.existsThrows = false;
  h.existsCalls = [];
  h.storyReads = [];
  h.rpc.mockClear();
  h.rpc.mockResolvedValue({ error: null });
  h.signed.mockClear();
});

/** Every owner route and method. A new one must be added here. */
const ROUTES: [string, unknown, string, object?][] = [
  ["POST /upload-url", uploadUrl.POST, "POST"],
  ["GET /stories", stories.GET, "GET"],
  ["POST /stories", stories.POST, "POST"],
  ["GET /stories/27", story.GET, "GET", { ep: "27" }],
  ["PATCH /stories/27", story.PATCH, "PATCH", { ep: "27" }],
  ["DELETE /stories/27", story.DELETE, "DELETE", { ep: "27" }],
  ["PUT /stories/27/release", release.PUT, "PUT", { ep: "27" }],
  ["POST /queue/reorder", reorder.POST, "POST"],
  ["POST /queue/schedule", schedule.POST, "POST"],
  ["GET /unused-art", unused.GET, "GET"],
  ["POST /unused-art", unused.POST, "POST"],
  ["GET /entries", entries.GET, "GET"],
  ["GET /licence-requests", licence.GET, "GET"],
  ["PATCH /licence-requests/id", licenceOne.PATCH, "PATCH", { id: UUID }],
  ["DELETE /licence-requests/id", licenceOne.DELETE, "DELETE", { id: UUID }],
  ["GET /guestbook-notes", notes.GET, "GET"],
  ["PATCH /guestbook-notes/id", noteOne.PATCH, "PATCH", { id: UUID }],
  ["DELETE /guestbook-notes/id", noteOne.DELETE, "DELETE", { id: UUID }],
  ["GET /stories/27/extras", extras.GET, "GET", { ep: "27" }],
  ["PUT /stories/27/extras", extras.PUT, "PUT", { ep: "27" }],
  ["GET /insights", insights.GET, "GET"],
  ["PUT /stories/27/shortlist", shortlist.PUT, "PUT", { ep: "27" }],
];

/**
 * The public forms, the middleware's exact-match bypasses (isBypassPath). Each
 * checks its own Origin and limits; nothing else under api/comics may skip the
 * owner check.
 */
const PUBLIC = [
  "GET /taps",
  "POST /guestbook",
  "POST /hit",
  "POST /licence",
  "POST /stats",
  "POST /taps",
];

const METHOD = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS";

/**
 * Every HTTP method a route file under api/comics exports, as "PATCH /stories/[ep]",
 * split by whether ownerRoute wraps it. A re-export counts as not wrapped.
 */
function routesOnDisk(): { owner: string[]; other: string[] } {
  const root = path.resolve(__dirname, "../../src/app/api/comics");
  const owner: string[] = [];
  const other: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/^route\.[jt]sx?$/.test(entry.name)) {
        const source = readFileSync(full, "utf8");
        const route = path.relative(root, dir).split(path.sep).join("/");
        const declared = new RegExp(
          `^export\\s+(?:const|async\\s+function|function)\\s+(${METHOD})\\b(.*)$`,
          "gm"
        );
        for (const [, method, rest] of Array.from(source.matchAll(declared))) {
          (/^\s*(?::[^=]*)?=\s*ownerRoute\b/.test(rest) ? owner : other).push(
            `${method} /${route}`
          );
        }
        const reexported = new RegExp(`^export\\s*\\{[^}]*\\b(${METHOD})\\b`, "gm");
        for (const [, method] of Array.from(source.matchAll(reexported))) {
          other.push(`${method} /${route}`);
        }
      }
    }
  };
  walk(root);
  return { owner: owner.sort(), other: other.sort() };
}

describe("every owner route", () => {
  it("is in the list above, so none skips the checks below", () => {
    const listed = ROUTES.map(([name]) =>
      name.replace(/\/27(?=\/|$)/, "/[ep]").replace(/\/id$/, "/[id]")
    ).sort();
    expect(listed).toEqual(routesOnDisk().owner);
  });

  it("is everything but the public forms: a new route goes through ownerRoute or is listed", () => {
    expect(routesOnDisk().other).toEqual(PUBLIC);
  });

  it.each(ROUTES)("%s answers 401 to someone signed out", async (_n, handler, method, params) => {
    h.auth = Response.json({ error: "unauthenticated" }, { status: 401 });
    const res = await call(
      handler,
      req(method, "/api/comics/x", method === "GET" ? undefined : {}),
      params
    );
    expect(res.status).toBe(401);
    expect(h.adminCalls).toBe(0);
  });

  it.each(ROUTES)("%s answers 403 to anyone else", async (_n, handler, method, params) => {
    h.auth = Response.json({ error: "not_authorized" }, { status: 403 });
    const res = await call(
      handler,
      req(method, "/api/comics/x", method === "GET" ? undefined : {}),
      params
    );
    expect(res.status).toBe(403);
    expect(h.adminCalls).toBe(0);
  });

  it.each(ROUTES.filter(([, , method]) => method !== "GET"))(
    "%s refuses a write from another site",
    async (_n, handler, method, params) => {
      const res = await call(
        handler,
        req(method, "/api/comics/x", {}, { origin: "https://evil.example" }),
        params
      );
      expect(res.status).toBe(403);
      expect(h.adminCalls).toBe(0);
    }
  );
});

describe("POST /api/comics/upload-url", () => {
  it.each([
    ["image/webp", /\.webp$/],
    ["image/jpeg", /\.jpg$/],
  ])("signs an unguessable path for %s", async (contentType, extension) => {
    const res = await call(uploadUrl.POST, req("POST", "/", { contentType }));
    expect(res.status).toBe(200);
    const { path, token } = await res.json();
    expect(path).toMatch(/^[0-9a-f-]{36}\./);
    expect(path).toMatch(extension);
    expect(token).toBe("tok");
  });

  it.each(["image/png", "image/svg+xml", "text/html", "constructor", 7, undefined])(
    "refuses %s",
    async (contentType) => {
      const res = await call(uploadUrl.POST, req("POST", "/", { contentType }));
      expect(res.status).toBe(400);
      expect(h.signed).not.toHaveBeenCalled();
    }
  );
});

describe("reading stories", () => {
  const get = (query = "") => call(stories.GET, req("GET", `/api/comics/stories${query}`));

  it("lists every story as a summary: counts instead of panels", async () => {
    h.rows = [
      row(27, {
        source_id: "AAW-N001",
        themes: ["T01"],
        panels: [panel({ needsReview: true }), panel({ alt: "", pathFull: "", pathSmall: "" })],
      }),
      row(28, { share_path: null, panels: [] }),
    ];
    const res = await get();
    expect(res.status).toBe(200);
    const { stories: list } = await res.json();
    expect(list).toEqual([
      {
        ep: 27,
        sourceId: "AAW-N001",
        collection: "weekly",
        title: "Story 27",
        releaseAt: null,
        firstReleasedAt: null,
        updatedAt: "2026-11-01T00:00:00.000Z",
        panelCount: 2,
        artComplete: false,
        hasShare: true,
        // Panel 2 has no art and no description.
        problemCount: 2,
        unreviewedCount: 1,
        cover: ART(2),
        themes: ["T01"],
      },
      expect.objectContaining({
        ep: 28,
        panelCount: 0,
        artComplete: false,
        hasShare: false,
        problemCount: 1,
        unreviewedCount: 0,
        cover: null,
      }),
    ]);
    expect(JSON.stringify(list)).not.toContain("Two colleagues at a printer.");
  });

  it("reads a range of stories whole with ?full=1", async () => {
    h.rows = [row(27), row(28), row(29), row(30)];
    const res = await get("?full=1&from=28&to=29");
    expect(res.status).toBe(200);
    const { stories: list } = (await res.json()) as { stories: OwnerStory[] };
    expect(list.map((s) => s.ep)).toEqual([28, 29]);
    expect(list[0].panels[0].alt).toBe("Two colleagues at a printer.");
    expect(h.storyReads).toEqual([{ eps: undefined, min: 28, max: 29 }]);
  });

  it("takes a range of exactly the widest span, and one number alone", async () => {
    h.rows = [row(27)];
    expect((await get(`?full=1&from=27&to=${27 + MAX_FULL_STORY_SPAN - 1}`)).status).toBe(200);
    expect((await get("?full=1&from=27&to=27")).status).toBe(200);
  });

  it.each([
    ["no range", "?full=1"],
    ["no end", "?full=1&from=27"],
    ["backwards", "?full=1&from=30&to=27"],
    ["too wide", `?full=1&from=27&to=${27 + MAX_FULL_STORY_SPAN}`],
    ["not a number", "?full=1&from=a&to=30"],
    ["a fraction", "?full=1&from=27.5&to=30"],
    ["negative", "?full=1&from=-1&to=30"],
    ["zero", "?full=1&from=0&to=30"],
    ["past the last number", "?full=1&from=99999&to=100000"],
    ["a repeated end", "?full=1&from=27&to=28&to=29"],
  ])("refuses a range with %s", async (_label, query) => {
    h.rows = [row(27)];
    const res = await get(query);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_range");
    expect(h.storyReads).toEqual([]);
  });

  it("opens one story whole by its number", async () => {
    h.rows = [row(27), row(28, { title: "The one" })];
    const res = await call(story.GET, req("GET", "/api/comics/stories/28"), { ep: "28" });
    expect(res.status).toBe(200);
    const { story: one } = (await res.json()) as { story: OwnerStory };
    expect(one).toMatchObject({ ep: 28, title: "The one", sharePath: ART(3) });
    expect(one.panels).toHaveLength(1);
  });

  it("answers 404 for a number with no story, and 400 for one that isn't a number", async () => {
    h.rows = [row(27)];
    const missing = await call(story.GET, req("GET", "/"), { ep: "31" });
    expect(missing.status).toBe(404);
    const junk = await call(story.GET, req("GET", "/"), { ep: "27abc" });
    expect(junk.status).toBe(400);
    expect((await junk.json()).error).toBe("invalid_ep");
  });
});

describe("creating a story", () => {
  it("takes the next weekly number and is always a draft", async () => {
    h.rows = [row(27), row(40)];
    const res = await call(
      stories.POST,
      req("POST", "/", { title: "New", releaseAt: FUTURE, release_at: FUTURE })
    );
    expect(res.status).toBe(201);
    const { story: created } = (await res.json()) as { story: OwnerStory };
    expect(created.ep).toBe(41);
    expect(created.collection).toBe("weekly");
    expect(created.releaseAt).toBeNull();
    // No page shows a draft, so nothing needs refreshing: an import makes 1,600.
    expect(h.revalidated).toEqual([]);
  });

  it("refuses a field over its limit", async () => {
    const res = await call(stories.POST, req("POST", "/", { title: "x".repeat(121) }));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("title");
    expect(h.writes).toEqual([]);
  });

  it("takes a field note of up to 800 characters, and no more", async () => {
    const long = await call(stories.POST, req("POST", "/", { lesson: "x".repeat(801) }));
    expect(long.status).toBe(400);
    expect((await long.json()).field).toBe("lesson");
    const res = await call(stories.POST, req("POST", "/", { lesson: "x".repeat(800) }));
    expect(res.status).toBe(201);
  });

  it("saves an edition's Try this week line and its cover with the story", async () => {
    const res = await call(
      stories.POST,
      req("POST", "/", {
        ep: 1002,
        sourceId: "AAW-976",
        title: "Total Transparency",
        tryAction: "  Audit one logging pipeline.\u0000 ",
        coverPath: ART(5),
        sharePath: ART(4),
        panels: [panel()],
      })
    );
    expect(res.status).toBe(201);
    const { story: created } = (await res.json()) as { story: OwnerStory };
    expect(created).toMatchObject({
      ep: 1002,
      tryAction: "Audit one logging pipeline.",
      coverPath: ART(5),
      sharePath: ART(4),
    });
    expect(h.rows[0]).toMatchObject({
      try_action: "Audit one logging pipeline.",
      cover_path: ART(5),
    });
    // The cover is art like any other: it has to be in storage.
    expect(h.existsCalls).toContain(ART(5));
  });

  it("takes a Try this week line of up to 400 characters, and an empty one as none", async () => {
    const at = await call(stories.POST, req("POST", "/", { tryAction: "x".repeat(400) }));
    expect(at.status).toBe(201);
    const blank = await call(stories.POST, req("POST", "/", { tryAction: "   " }));
    expect(((await blank.json()) as { story: OwnerStory }).story.tryAction).toBeNull();
    expect(h.rows.at(-1)!.try_action).toBeNull();
  });

  it.each([
    ["a Try line over 400 characters", { tryAction: "x".repeat(401) }, "tryAction"],
    ["a Try line that isn't text", { tryAction: 7 }, "tryAction"],
    ["a cover no upload URL could have handed out", { coverPath: "../cover.webp" }, "coverPath"],
    ["a cover that isn't a path", { coverPath: true }, "coverPath"],
  ])("refuses %s", async (_label, body, field) => {
    const res = await call(stories.POST, req("POST", "/", { title: "T", ...body }));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe(field);
    expect(h.writes).toEqual([]);
  });

  it("refuses a cover that isn't in storage", async () => {
    h.missing = new Set([ART(5)]);
    const res = await call(stories.POST, req("POST", "/", { title: "T", coverPath: ART(5) }));
    expect(res.status).toBe(409);
    expect((await res.json()).paths).toEqual([ART(5)]);
    expect(h.writes).toEqual([]);
  });

  it("refuses a path no upload URL could have handed out", async () => {
    const res = await call(
      stories.POST,
      req("POST", "/", {
        panels: [panel({ pathFull: "../../secret.webp" })],
      })
    );
    expect(res.status).toBe(400);
  });

  it("refuses art that isn't in storage", async () => {
    h.missing = new Set([ART(1)]);
    const res = await call(stories.POST, req("POST", "/", { title: "T", panels: [panel()] }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("art_missing");
    expect(body.paths).toEqual([ART(1)]);
    expect(h.writes).toEqual([]);
  });

  it("checks nothing when there's no art yet", async () => {
    await call(stories.POST, req("POST", "/", { title: "T" }));
    expect(h.existsCalls).toEqual([]);
  });
});

describe("publishing", () => {
  it("is refused while a panel has no description", async () => {
    h.rows = [row(27, { panels: [panel(), panel({ alt: "  " })] })];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("incomplete_story");
    expect(body.problems).toEqual(["Panel 2 has no description."]);
    expect(h.writes).toEqual([]);
  });

  it("is refused while a panel has no art", async () => {
    h.rows = [row(27, { panels: [panel({ pathFull: "", pathSmall: "" })] })];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(res.status).toBe(409);
    expect((await res.json()).problems).toEqual(["Panel 1 has no art."]);
  });

  it("schedules a complete story and refreshes its concrete paths", async () => {
    h.rows = [row(27)];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(res.status).toBe(200);
    expect(h.rows[0].release_at).toBe(FUTURE);
    expect(h.revalidated).toEqual(
      expect.arrayContaining([
        "/comics",
        "/comics/ep/27",
        "/comics/feed.xml",
        "/comics/sitemap.xml",
      ])
    );
  });

  it("refreshes the story's own page and the list", async () => {
    h.rows = [row(27)];
    await call(release.PUT, req("PUT", "/", { releaseAt: PAST }), { ep: "27" });
    expect(h.revalidated).toEqual(expect.arrayContaining(["/comics", "/comics/ep/27"]));
    expect(h.revalidated.some((p: string) => p.includes("/poster/"))).toBe(false);
  });

  it("unpublishes without checking anything, keeping the number", async () => {
    h.rows = [row(27, { release_at: PAST, panels: [] })];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: null }), { ep: "27" });
    expect(res.status).toBe(200);
    expect(h.rows[0].release_at).toBeNull();
  });

  it("stops for panels still marked for review, unless told to go ahead", async () => {
    h.rows = [row(27, { panels: [panel({ needsReview: true }), panel()] })];
    const refused = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(refused.status).toBe(409);
    const body = await refused.json();
    expect(body.error).toBe("needs_review");
    expect(body.panels).toBe(1);
    expect(h.writes).toEqual([]);

    // Only a real yes counts.
    const truthy = await call(
      release.PUT,
      req("PUT", "/", { releaseAt: FUTURE, allowUnreviewed: "true" }),
      { ep: "27" }
    );
    expect(truthy.status).toBe(409);

    const allowed = await call(
      release.PUT,
      req("PUT", "/", { releaseAt: FUTURE, allowUnreviewed: true }),
      { ep: "27" }
    );
    expect(allowed.status).toBe(200);
    expect(h.rows[0].release_at).toBe(FUTURE);
  });

  it("unpublishes a story with unreviewed panels without asking", async () => {
    h.rows = [row(27, { release_at: PAST, panels: [panel({ needsReview: true })] })];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: null }), { ep: "27" });
    expect(res.status).toBe(200);
  });

  it("is refused when a picture has gone from storage", async () => {
    h.rows = [row(27)];
    h.missing = new Set([ART(3)]);
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("art_missing");
    expect(body.paths).toEqual([ART(3)]);
    expect(h.writes).toEqual([]);
  });

  it("answers 503 rather than publish when storage can't be asked", async () => {
    h.rows = [row(27)];
    h.existsThrows = true;
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: FUTURE }), { ep: "27" });
    expect(res.status).toBe(503);
    expect(h.writes).toEqual([]);
  });

  it("refuses a date it can't read", async () => {
    h.rows = [row(27)];
    const res = await call(release.PUT, req("PUT", "/", { releaseAt: "soon" }), { ep: "27" });
    expect(res.status).toBe(400);
  });
});

describe("editing", () => {
  it("won't let a live story lose a description", async () => {
    h.rows = [row(27, { release_at: PAST })];
    const res = await call(story.PATCH, req("PATCH", "/", { panels: [panel({ alt: "" })] }), {
      ep: "27",
    });
    expect(res.status).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("lists replaced art and deletes nothing", async () => {
    h.rows = [row(27)];
    const res = await call(
      story.PATCH,
      req("PATCH", "/", { panels: [panel({ pathFull: ART(8), pathSmall: ART(9) })] }),
      { ep: "27" }
    );
    expect(res.status).toBe(200);
    expect((await res.json()).replacedPaths).toEqual([ART(1), ART(2)]);
    expect(h.removed).toEqual([]);
  });

  it("refuses new art whose files have gone, as a draft held for days can have", async () => {
    h.rows = [row(27)];
    h.missing = new Set([ART(8)]);
    const res = await call(
      story.PATCH,
      req("PATCH", "/", { panels: [panel({ pathFull: ART(8), pathSmall: ART(9) })] }),
      { ep: "27" }
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("art_missing");
    expect(body.paths).toEqual([ART(8)]);
    expect(h.writes).toEqual([]);
  });

  it("checks only the art an edit brings in", async () => {
    h.rows = [row(27)];
    await call(story.PATCH, req("PATCH", "/", { title: "New title", panels: [panel()] }), {
      ep: "27",
    });
    expect(h.existsCalls).toEqual([]);
    await call(
      story.PATCH,
      req("PATCH", "/", { panels: [panel({ pathFull: ART(8) })], sharePath: ART(7) }),
      { ep: "27" }
    );
    expect(h.existsCalls.sort()).toEqual([ART(7), ART(8)].sort());
  });

  it("can't change a story's source id or a weekly story's book page", async () => {
    h.rows = [row(27, { source_id: "AAW-N001" })];
    await call(story.PATCH, req("PATCH", "/", { sourceId: "other", bookPage: 9 }), { ep: "27" });
    expect(h.rows[0].source_id).toBe("AAW-N001");
    expect(h.rows[0].book_page).toBeNull();
  });

  it("saves a composed share image and its cover, checking only those", async () => {
    h.rows = [row(27)];
    const res = await call(
      story.PATCH,
      req("PATCH", "/", { sharePath: ART(7), coverPath: ART(8) }),
      { ep: "27" }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { story: OwnerStory; replacedPaths: string[] };
    expect(body.story).toMatchObject({ sharePath: ART(7), coverPath: ART(8) });
    expect(body.replacedPaths).toEqual([ART(3)]);
    expect(h.existsCalls.sort()).toEqual([ART(7), ART(8)].sort());
    expect(h.rows[0]).toMatchObject({ share_path: ART(7), cover_path: ART(8) });
  });

  it("refuses a cover whose file has gone", async () => {
    h.rows = [row(27)];
    h.missing = new Set([ART(8)]);
    const res = await call(story.PATCH, req("PATCH", "/", { coverPath: ART(8) }), { ep: "27" });
    expect(res.status).toBe(409);
    expect((await res.json()).paths).toEqual([ART(8)]);
    expect(h.writes).toEqual([]);
  });

  it("edits, clears and checks the Try this week line", async () => {
    h.rows = [row(27, { try_action: "Old line.", cover_path: ART(5) })];
    const edited = await call(story.PATCH, req("PATCH", "/", { tryAction: "New line." }), {
      ep: "27",
    });
    expect(((await edited.json()) as { story: OwnerStory }).story).toMatchObject({
      tryAction: "New line.",
      coverPath: ART(5),
    });
    await call(story.PATCH, req("PATCH", "/", { tryAction: null }), { ep: "27" });
    expect(h.rows[0].try_action).toBeNull();
    const long = await call(story.PATCH, req("PATCH", "/", { tryAction: "x".repeat(401) }), {
      ep: "27",
    });
    expect(long.status).toBe(400);
    expect((await long.json()).field).toBe("tryAction");
  });

  it("leaves the line and the cover alone when an edit doesn't name them", async () => {
    h.rows = [row(27, { try_action: "Keep me.", cover_path: ART(5) })];
    await call(story.PATCH, req("PATCH", "/", { title: "New" }), { ep: "27" });
    expect(h.rows[0]).toMatchObject({ try_action: "Keep me.", cover_path: ART(5) });
    const update = h.writes.find((w) => w.op === "update")!.value as Record<string, unknown>;
    expect(update).not.toHaveProperty("try_action");
    expect(update).not.toHaveProperty("cover_path");
  });

  it("lists a replaced cover for clean-up, and a narrow panel's one file once", async () => {
    h.rows = [
      row(27, { cover_path: ART(5), panels: [panel({ pathFull: ART(1), pathSmall: ART(1) })] }),
    ];
    const res = await call(
      story.PATCH,
      req("PATCH", "/", {
        coverPath: ART(6),
        panels: [panel({ pathFull: ART(8), pathSmall: ART(8) })],
      }),
      { ep: "27" }
    );
    expect((await res.json()).replacedPaths).toEqual([ART(1), ART(5)]);
  });
});

describe("refreshing pages after an edit", () => {
  const edit = (ep: number) =>
    call(story.PATCH, req("PATCH", "/", { title: "New" }), { ep: String(ep) });

  it("refreshes nothing for a draft that stays a draft, as an import's saves are", async () => {
    h.rows = [row(27), row(28, { first_released_at: PAST })];
    await edit(27);
    // Once out, now unpublished: still no page shows it.
    await edit(28);
    expect(h.revalidated).toEqual([]);
  });

  it.each([
    ["scheduled, which VIP readers can open early", FUTURE],
    ["released", PAST],
  ])("refreshes a story that's %s", async (_label, releaseAt) => {
    h.rows = [row(27, { release_at: releaseAt })];
    await edit(27);
    expect(h.revalidated).toEqual(expect.arrayContaining(["/comics", "/comics/ep/27"]));
  });
});

describe("deleting", () => {
  it("removes a draft", async () => {
    h.rows = [row(27)];
    const res = await call(story.DELETE, req("DELETE", "/"), { ep: "27" });
    expect(res.status).toBe(200);
    expect(h.writes.map((w) => w.op)).toEqual(["delete"]);
  });

  it.each([PAST, FUTURE])("refuses a story with a date (%s)", async (releaseAt) => {
    h.rows = [row(27, { release_at: releaseAt })];
    const res = await call(story.DELETE, req("DELETE", "/"), { ep: "27" });
    expect(res.status).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("refuses a story that has been out, even unpublished", async () => {
    h.rows = [row(27, { first_released_at: PAST })];
    const res = await call(story.DELETE, req("DELETE", "/"), { ep: "27" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("was_released");
    expect(h.writes).toEqual([]);
  });
});

describe("reordering the queue", () => {
  it("swaps unreleased weekly stories in one transaction", async () => {
    h.rows = [row(30), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledWith("comic_reorder_queue", {
      p_slots: [30, 31],
      p_stories: [31, 30],
    });
    expect(h.revalidated).toEqual(expect.arrayContaining(["/comics/ep/30", "/comics/ep/31"]));
  });

  it("checks only the pair it swaps, and answers with the list's summaries", async () => {
    h.rows = [row(29), row(30), row(31), row(32)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(200);
    // The pair to check, then the whole list for the answer.
    expect(h.storyReads[0]).toEqual({ eps: [31, 30], min: undefined, max: undefined });
    const { stories: list } = (await res.json()) as { stories: OwnerStorySummary[] };
    expect(list.map((s) => s.ep)).toEqual([29, 30, 31, 32]);
    expect(list[0]).toMatchObject({ problemCount: 0, unreviewedCount: 0, panelCount: 1 });
    expect(list[0]).not.toHaveProperty("panels");
  });

  it("never asks the database about a number past the table's range", async () => {
    h.rows = [row(30), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 3_000_000_000] }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "not_in_queue", ep: 3_000_000_000 });
    expect(h.storyReads[0]).toEqual({ eps: [31], min: undefined, max: undefined });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("reads nothing for an order that isn't a list of numbers", async () => {
    h.rows = [row(30), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [30, "31"] }));
    expect(res.status).toBe(400);
    expect(h.storyReads).toEqual([]);
  });

  it("can't touch a released story", async () => {
    h.rows = [row(30, { release_at: PAST }), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("not_in_queue");
    expect(body.ep).toBe(30);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([null, FUTURE])("can't touch a story that has been out (date now %s)", async (date) => {
    h.rows = [row(30, { release_at: date, first_released_at: PAST }), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("not_in_queue");
    expect(body.ep).toBe(30);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("can't put an unreviewed draft into a dated slot", async () => {
    h.rows = [row(30, { release_at: FUTURE }), row(31, { panels: [panel({ needsReview: true })] })];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("needs_review");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("can't touch a book episode", async () => {
    h.rows = [row(12), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 12] }));
    expect(res.status).toBe(409);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("can't put an unfinished story into a dated slot", async () => {
    h.rows = [row(30, { release_at: FUTURE }), row(31, { panels: [panel({ alt: "" })] })];
    const res = await call(reorder.POST, req("POST", "/", { order: [31, 30] }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("incomplete_story");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([[[30]], [[30, 30]], ["30,31"], [[30, 31.5]]])("refuses order %j", async (order) => {
    h.rows = [row(30), row(31)];
    const res = await call(reorder.POST, req("POST", "/", { order }));
    expect(res.status).toBe(400);
  });

  it("still takes a whole queue in one call", async () => {
    const queue = Array.from({ length: 326 }, (_, i) => 31 + i);
    h.rows = queue.map((ep) => row(ep));
    const order = [...queue].reverse();
    const res = await call(reorder.POST, req("POST", "/", { order }));
    expect(res.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledWith("comic_reorder_queue", { p_slots: queue, p_stories: order });
  });

  it("refuses more numbers than one reorder may name", async () => {
    const order = Array.from({ length: MAX_QUEUE_STORIES + 1 }, (_, i) => 27 + i);
    h.rows = order.map((ep) => row(ep));
    const res = await call(reorder.POST, req("POST", "/", { order }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_order");
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("POST /api/comics/queue/schedule", () => {
  it("writes the previewed dates", async () => {
    h.rows = [row(27), row(28)];
    const res = await call(
      schedule.POST,
      req("POST", "/", {
        items: [
          { ep: 27, releaseAt: FUTURE },
          { ep: 28, releaseAt: FUTURE },
        ],
      })
    );
    expect(res.status).toBe(200);
    expect(h.rows.map((r) => r.release_at)).toEqual([FUTURE, FUTURE]);
  });

  it("checks only the stories it dates, and answers with the list's summaries", async () => {
    h.rows = [row(27), row(28), row(29)];
    const res = await call(
      schedule.POST,
      req("POST", "/", { items: [{ ep: 28, releaseAt: FUTURE }] })
    );
    expect(res.status).toBe(200);
    expect(h.storyReads[0]).toEqual({ eps: [28], min: undefined, max: undefined });
    const { stories: list } = (await res.json()) as { stories: OwnerStorySummary[] };
    expect(list.map((s) => [s.ep, s.releaseAt])).toEqual([
      [27, null],
      [28, FUTURE],
      [29, null],
    ]);
    expect(list[1]).not.toHaveProperty("panels");
  });

  it("writes nothing if any story isn't ready", async () => {
    h.rows = [row(27), row(28, { panels: [panel({ alt: "" })] })];
    const res = await call(
      schedule.POST,
      req("POST", "/", {
        items: [
          { ep: 27, releaseAt: FUTURE },
          { ep: 28, releaseAt: FUTURE },
        ],
      })
    );
    expect(res.status).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("writes nothing while a story has unreviewed panels, unless told to go ahead", async () => {
    h.rows = [row(27), row(28, { panels: [panel({ needsReview: true })] })];
    const items = [
      { ep: 27, releaseAt: FUTURE },
      { ep: 28, releaseAt: FUTURE },
    ];
    const refused = await call(schedule.POST, req("POST", "/", { items }));
    expect(refused.status).toBe(409);
    const body = await refused.json();
    expect(body.error).toBe("needs_review");
    expect(body.ep).toBe(28);
    expect(h.writes).toEqual([]);

    const allowed = await call(schedule.POST, req("POST", "/", { items, allowUnreviewed: true }));
    expect(allowed.status).toBe(200);
    expect(h.rows.map((r) => r.release_at)).toEqual([FUTURE, FUTURE]);
  });

  it("moves a story already dated with unreviewed panels without asking again", async () => {
    h.rows = [row(28, { release_at: FUTURE, panels: [panel({ needsReview: true })] })];
    const later = new Date(Date.parse(FUTURE) + 7 * 86_400_000).toISOString();
    const res = await call(
      schedule.POST,
      req("POST", "/", { items: [{ ep: 28, releaseAt: later }] })
    );
    expect(res.status).toBe(200);
    expect(h.rows[0].release_at).toBe(later);
  });

  it("won't redate a story that has been out and was unpublished", async () => {
    h.rows = [row(27, { first_released_at: PAST })];
    const res = await call(
      schedule.POST,
      req("POST", "/", { items: [{ ep: 27, releaseAt: FUTURE }] })
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("not_in_queue");
    expect(h.writes).toEqual([]);
  });

  it("takes a date that's already in as saved, even once the story is out", async () => {
    // A save whose answer was lost wrote 27 (now out) after the portal read the list.
    h.rows = [row(27, { release_at: PAST }), row(28)];
    const res = await call(
      schedule.POST,
      req("POST", "/", {
        items: [
          { ep: 27, releaseAt: PAST },
          { ep: 28, releaseAt: FUTURE },
        ],
      })
    );
    expect(res.status).toBe(200);
    expect(h.rows.map((r) => r.release_at)).toEqual([PAST, FUTURE]);
    expect(h.writes).toHaveLength(1);
  });

  it("still refuses a story that's out on another date", async () => {
    h.rows = [row(27, { release_at: PAST }), row(28)];
    const other = new Date(Date.parse(PAST) - 86_400_000).toISOString();
    const res = await call(
      schedule.POST,
      req("POST", "/", {
        items: [
          { ep: 27, releaseAt: other },
          { ep: 28, releaseAt: FUTURE },
        ],
      })
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "not_in_queue", ep: 27 });
    expect(h.writes).toEqual([]);
  });

  it("won't redate a released story", async () => {
    h.rows = [row(27, { release_at: PAST })];
    const res = await call(
      schedule.POST,
      req("POST", "/", { items: [{ ep: 27, releaseAt: FUTURE }] })
    );
    expect(res.status).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("dates a whole chunk in one call", async () => {
    const eps = Array.from({ length: MAX_SCHEDULE_ITEMS }, (_, i) => 31 + i);
    h.rows = eps.map((ep) => row(ep));
    const items = eps.map((ep) => ({ ep, releaseAt: FUTURE }));
    const res = await call(schedule.POST, req("POST", "/", { items }));
    expect(res.status).toBe(200);
    expect(h.rows.every((r) => r.release_at === FUTURE)).toBe(true);
    expect(h.writes).toHaveLength(MAX_SCHEDULE_ITEMS);
  });

  it("refuses more items than one chunk", async () => {
    const eps = Array.from({ length: MAX_SCHEDULE_ITEMS + 1 }, (_, i) => 27 + i);
    h.rows = eps.map((ep) => row(ep));
    const items = eps.map((ep) => ({ ep, releaseAt: FUTURE }));
    const res = await call(schedule.POST, req("POST", "/", { items }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_items");
    expect(h.writes).toEqual([]);
  });
});

describe("unused art", () => {
  const OLD = "2026-01-01T00:00:00.000Z";

  it("lists only old files no story uses, and removes nothing by itself", async () => {
    h.rows = [row(27)];
    h.bucket = [
      { name: ART(1), created_at: OLD },
      { name: ART(7), created_at: OLD, metadata: { size: 100 } },
      { name: ART(8), created_at: new Date().toISOString() },
      { name: ".emptyFolderPlaceholder", created_at: OLD },
    ];
    const res = await call(unused.GET, req("GET", "/"));
    const { files } = await res.json();
    expect(files).toEqual([{ path: ART(7), size: 100, createdAt: OLD }]);
    expect(h.removed).toEqual([]);
  });

  it("deletes what was asked for, except a file a story uses by now", async () => {
    h.rows = [row(27)];
    h.bucket = [
      { name: ART(1), created_at: OLD },
      { name: ART(7), created_at: OLD },
    ];
    const res = await call(unused.POST, req("POST", "/", { paths: [ART(1), ART(7)] }));
    expect((await res.json()).removed).toBe(1);
    expect(h.removed).toEqual([[ART(7)]]);
  });

  it("never lists or deletes a story's cover", async () => {
    h.rows = [row(27, { cover_path: ART(5) })];
    h.bucket = [
      { name: ART(5), created_at: OLD },
      { name: ART(7), created_at: OLD },
    ];
    const listed = await call(unused.GET, req("GET", "/"));
    expect((await listed.json()).files.map((f: { path: string }) => f.path)).toEqual([ART(7)]);
    const res = await call(unused.POST, req("POST", "/", { paths: [ART(5), ART(7)] }));
    expect((await res.json()).removed).toBe(1);
    expect(h.removed).toEqual([[ART(7)]]);
  });

  it("won't delete a file too young to be listed, however it's asked", async () => {
    h.bucket = [
      { name: ART(7), created_at: new Date().toISOString() },
      { name: ART(8), created_at: OLD },
    ];
    const res = await call(unused.POST, req("POST", "/", { paths: [ART(7), ART(8)] }));
    expect((await res.json()).removed).toBe(1);
    expect(h.removed).toEqual([[ART(8)]]);
  });

  it("refuses a path outside the art names", async () => {
    const res = await call(unused.POST, req("POST", "/", { paths: ["../other-bucket/file.png"] }));
    expect(res.status).toBe(400);
    expect(h.removed).toEqual([]);
  });
});

describe("GET /api/comics/entries", () => {
  it("answers each month's visits by printed piece and episode, with VIP activations", async () => {
    h.visitRows = [
      { month: "2026-11-01", path: "/comics", src: "poster", ep: 12, count: 4 },
      { month: "2026-11-01", path: "/comics", src: "kudos", ep: 12, count: "2" },
      { month: "2026-11-01", path: "/kudos", src: "sign", ep: 0, count: 5 },
      { month: "2026-10-01", path: "/comics", src: "none", ep: 0, count: 7 },
    ];
    h.entryRows = [
      { day: "2026-11-03", entry: "vip", ep: 0, building: 0, count: 1 },
      // Counted by day before the monthly counts began.
      { day: "2026-11-02", entry: "poster", ep: 12, building: 3, count: 2 },
      { day: "2026-11-02", entry: "direct", ep: 0, building: 0, count: 3 },
    ];
    const res = await call(entries.GET, req("GET", "/api/comics/entries"));
    const { months, summary } = await res.json();
    expect(months).toBe(12);
    expect(summary.map((m: { month: string }) => m.month)).toEqual(["2026-11-01", "2026-10-01"]);
    expect(summary[0]).toMatchObject({
      total: 17,
      vip: 1,
      bySource: { poster: 6, kudos: 2, sign: 5, none: 3 },
      byEpisode: [{ ep: 12, poster: 6, kudos: 2 }],
    });
    expect(summary[1]).toMatchObject({ total: 7, vip: 0, byEpisode: [] });
  });

  it("reads both tables from the first day of the earliest month asked for", async () => {
    await call(entries.GET, req("GET", "/api/comics/entries?months=3"));
    expect(h.since.map((s) => [s.table, s.column])).toEqual([
      ["comic_visit_counts", "month"],
      ["comic_entry_counts", "day"],
    ]);
    const [visits, vip] = h.since.map((s) => s.value);
    expect(visits).toMatch(/^\d{4}-\d{2}-01$/);
    expect(vip).toBe(visits);
  });

  it("starts the window on the first of the month, months - 1 back, in UTC", async () => {
    // 2027-01-31 23:30 in UTC+2 is still January in UTC.
    const FIXED = Date.parse("2027-01-31T21:30:00.000Z");
    const RealDate = Date;
    vi.stubGlobal(
      "Date",
      class extends RealDate {
        constructor(...args: ConstructorParameters<typeof Date>) {
          super(...((args.length ? args : [FIXED]) as [number]));
        }
        static now() {
          return FIXED;
        }
      }
    );
    try {
      await call(entries.GET, req("GET", "/api/comics/entries?months=3"));
      await call(entries.GET, req("GET", "/api/comics/entries?months=14"));
    } finally {
      vi.unstubAllGlobals();
    }
    expect(h.since.map((s) => s.value)).toEqual([
      "2026-11-01",
      "2026-11-01",
      "2025-12-01",
      "2025-12-01",
    ]);
  });

  it.each(["0", "61", "2.5", "a year"])("asks for a year when months is %s", async (months) => {
    const res = await call(entries.GET, req("GET", `/api/comics/entries?months=${months}`));
    expect((await res.json()).months).toBe(12);
  });
});

describe("licence requests", () => {
  it("refuses an id that isn't a uuid", async () => {
    const res = await call(licenceOne.DELETE, req("DELETE", "/"), { id: "1 or 1=1" });
    expect(res.status).toBe(400);
    expect(h.writes).toEqual([]);
  });

  it("wants a real yes or no for handled", async () => {
    const res = await call(licenceOne.PATCH, req("PATCH", "/", { handled: "yes" }), { id: UUID });
    expect(res.status).toBe(400);
  });
});
