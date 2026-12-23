/**
 * Early comics: the service-role reads that only VIP pages call, the page around
 * them, and the guarantee that nothing public can reach an unreleased story. The
 * store runs for real over a small fake of PostgREST.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToString } from "react-dom/server";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";

const KEY = "testkey12345";
const DAY = 86_400_000;
const NOW = Date.parse("2026-11-02T12:00:00.000Z");

const h = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  client: null as unknown,
  redirected: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/squads/server", () => ({ getSquadAdminClient: () => h.client }));
vi.mock("@/lib/vip/book-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/vip/book-access")>();
  const hashes = [createHash("sha256").update("testkey12345").digest("hex")];
  return {
    ...actual,
    isVipKey: (raw: string | null | undefined) => actual.isVipKey(raw, hashes),
  };
});
vi.mock("next/headers", () => ({
  cookies: () => ({
    get: (name: string) =>
      name === "agile-toolkit:vip" && h.cookie !== undefined
        ? { name, value: h.cookie }
        : undefined,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  redirect: (to: string) => {
    h.redirected = to;
    throw new Error("NEXT_REDIRECT");
  },
}));

import EarlyComicsPage, { metadata } from "@/app/(tools)/comics/early/page";
import robots from "@/app/robots";
import {
  EARLY_RELEASE_GRACE_SECONDS,
  getEarlyStory,
  listEarlyWeekly,
  listReleasedWeekly,
} from "@/lib/comics/store";

type Row = Record<string, unknown>;

const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();

const weekly = (collection: string) => collection === "weekly";

const row = (ep: number, collection: string, release_at: string | null): Row => ({
  ep,
  collection,
  // Edition n is episode 26 + n.
  source_id: weekly(collection) ? `AAW-${String(ep - 26).padStart(3, "0")}` : null,
  title: `Story ${ep}`,
  lesson: `Lesson ${ep}`,
  squad_question: `Question ${ep}`,
  try_action: weekly(collection) ? `Try ${ep}` : null,
  cast_names: ["Amr"],
  themes: ["T01"],
  panels: [
    {
      pathFull: `s/${ep}-1536.webp`,
      pathSmall: `s/${ep}-768.webp`,
      width: 1536,
      height: 1024,
      alt: `Panel of ${ep}`,
      dialogue: [],
      signs: [],
    },
  ],
  share_path: null,
  book_page: null,
  release_at,
  updated_at: iso(-30),
});

const ROWS = [
  row(1, "book", iso(-40)),
  row(2, "book", iso(3)), // A book episode scheduled ahead: not a weekly story.
  row(27, "weekly", iso(-7)), // Released.
  row(30, "weekly", iso(1)),
  row(31, "weekly", iso(8)),
  row(32, "weekly", iso(27.9)),
  row(33, "weekly", iso(28.5)), // Just past the window.
  row(34, "weekly", iso(90)), // Far ahead.
  row(35, "weekly", null), // A draft.
];

/** Just enough PostgREST: filters over rows, with SQL's rule that NULL matches nothing. */
function fakeClient(rows: Row[]) {
  return {
    from: () => {
      let result = [...rows];
      let select = "";
      let single = false;
      const compare = (column: string, test: (value: string) => boolean) => {
        result = result.filter((r) => r[column] !== null && test(String(r[column])));
        return builder;
      };
      const builder = {
        select(columns: string) {
          select = columns;
          return builder;
        },
        eq(column: string, value: unknown) {
          result = result.filter((r) => r[column] === value);
          return builder;
        },
        gt: (column: string, value: string) => compare(column, (v) => v > value),
        lte: (column: string, value: string) => compare(column, (v) => v <= value),
        order(column: string, opts: { ascending: boolean }) {
          if (column !== "release_at") return builder;
          const dir = opts.ascending ? 1 : -1;
          result = [...result].sort((a, b) => (String(a[column]) < String(b[column]) ? -dir : dir));
          return builder;
        },
        limit: () => builder,
        range: () => builder,
        abortSignal: () => builder,
        returns: () => builder,
        maybeSingle() {
          single = true;
          return builder;
        },
        then(resolve: (value: unknown) => void) {
          const shaped = result.map((r) =>
            select.includes("cover:panels->0")
              ? { ...r, panels: undefined, cover: (r.panels as unknown[])[0] }
              : r
          );
          resolve({ data: single ? (shaped[0] ?? null) : shaped, error: null });
        },
      };
      return builder;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.client = fakeClient(ROWS);
  h.cookie = KEY;
  h.redirected = null;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("listEarlyWeekly", () => {
  it("lists only weekly stories in the next 28 days, soonest first", async () => {
    expect((await listEarlyWeekly()).map((s) => s.ep)).toEqual([30, 31, 32]);
  });

  it("never lists a draft, a released story or one further ahead", async () => {
    const eps = (await listEarlyWeekly()).map((s) => s.ep);
    for (const ep of [35, 27, 33, 34, 2]) expect(eps).not.toContain(ep);
  });

  it("carries a card's worth of art, never the whole story", async () => {
    const [first] = await listEarlyWeekly();
    expect(first.cover?.pathSmall).toBe("s/30-768.webp");
    expect(first).not.toHaveProperty("panels");
  });

  it("shows a story's cover on its card when it has one, else its first panel", async () => {
    const coverPath = "0b9f6c1e-3a4d-4c2b-9e8f-1a2b3c4d5e6f.webp";
    h.client = fakeClient(ROWS.map((r) => (r.ep === 31 ? { ...r, cover_path: coverPath } : r)));
    const cards = await listEarlyWeekly();
    expect(cards.map((s) => [s.ep, s.sourceId, s.cover?.pathSmall])).toEqual([
      [30, "AAW-004", "s/30-768.webp"],
      [31, "AAW-005", coverPath],
      [32, "AAW-006", "s/32-768.webp"],
    ]);
    expect(cards[1].cover).toEqual({ pathSmall: coverPath, width: 768, height: 403 });
  });
});

describe("getEarlyStory", () => {
  it("finds a story in the window", async () => {
    const found = await getEarlyStory(31);
    expect(found.status).toBe("early");
    if (found.status === "early") expect(found.story.panels).toHaveLength(1);
  });

  it("brings the story's Try line and the id it was imported under", async () => {
    const found = await getEarlyStory(31);
    expect(found).toMatchObject({
      status: "early",
      story: { sourceId: "AAW-005", tryAction: "Try 31" },
    });
  });

  it("calls a released story released, without its content", async () => {
    expect(await getEarlyStory(27)).toEqual({ status: "released" });
    expect(await getEarlyStory(1)).toEqual({ status: "released" });
  });

  it.each([
    ["a draft", 35],
    ["a story past the window", 33],
    ["one far ahead", 34],
    ["a book episode scheduled ahead", 2],
    ["a number with no story", 99],
  ])("finds nothing for %s", async (_what, ep) => {
    expect(await getEarlyStory(ep)).toEqual({ status: "none" });
  });
});

describe("the moment a story comes out", () => {
  const GRACE_MS = EARLY_RELEASE_GRACE_SECONDS * 1000;
  const withRows = (...rows: Row[]) => {
    h.client = fakeClient([...ROWS, ...rows]);
  };
  const ago = (ms: number) => new Date(NOW - ms).toISOString();

  it("waits as long as the public pages can stay cached", () => {
    const src = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");
    for (const file of ["app/(tools)/comics/ep/[n]/page.tsx", "app/(tools)/comics/page.tsx"]) {
      expect(src(file), file).toContain(
        `export const revalidate = ${EARLY_RELEASE_GRACE_SECONDS};`
      );
    }
  });

  it("keeps the story here until the public page has had time to refresh", async () => {
    withRows(row(40, "weekly", ago(0)), row(41, "weekly", ago(GRACE_MS - 1000)));
    for (const ep of [40, 41]) {
      const found = await getEarlyStory(ep);
      expect(found.status, String(ep)).toBe("early");
    }
  });

  it("calls it released once that time is up", async () => {
    withRows(row(42, "weekly", ago(GRACE_MS)), row(43, "weekly", ago(GRACE_MS + 60_000)));
    expect(await getEarlyStory(42)).toEqual({ status: "released" });
    expect(await getEarlyStory(43)).toEqual({ status: "released" });
  });

  it("gives a book episode no such wait: its page has the book's words anyway", async () => {
    withRows(row(3, "book", ago(60_000)));
    expect(await getEarlyStory(3)).toEqual({ status: "released" });
  });

  it("keeps it on the list for the same time, and then not", async () => {
    withRows(row(44, "weekly", ago(GRACE_MS - 1000)), row(45, "weekly", ago(GRACE_MS)));
    expect((await listEarlyWeekly()).map((s) => s.ep)).toEqual([44, 30, 31, 32]);
  });

  it("reads it on the early page, with no redirect, then redirects", async () => {
    withRows(row(46, "weekly", ago(60_000)), row(47, "weekly", ago(GRACE_MS)));
    render((await EarlyComicsPage({ searchParams: { ep: "46" } })) as ReactElement);
    expect(h.redirected).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Story 46" })).toBeInTheDocument();
    await expect(EarlyComicsPage({ searchParams: { ep: "47" } })).rejects.toThrow("NEXT_REDIRECT");
    expect(h.redirected).toBe("/comics?ep=47");
  });

  it("never lets the public reads wait: they see it as soon as it's out", async () => {
    withRows(row(48, "weekly", ago(60_000)));
    expect((await listReleasedWeekly()).map((s) => s.ep)).toContain(48);
  });
});

describe("/comics/early", () => {
  const open = (ep?: string) =>
    EarlyComicsPage({ searchParams: ep === undefined ? {} : { ep } }) as Promise<ReactElement>;

  it("lists the next four weeks, linking to the early page", async () => {
    render(await open());
    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining(["/comics/early?ep=30", "/comics/early?ep=32"]));
    expect(screen.queryByText("Story 33")).toBeNull();
    expect(screen.queryByText("Story 35")).toBeNull();
    expect(screen.getByText("Story 30")).toBeInTheDocument();
    expect(screen.getByText("Out Tuesday 3 November")).toBeInTheDocument();
  });

  it("reads an early story with the normal reader", async () => {
    render(await open("31"));
    expect(screen.getByRole("heading", { level: 1, name: "Story 31" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Panel of 31" })).toBeInTheDocument();
    // The field note, with this week's Try line in the question's place.
    const note = within(screen.getByRole("region", { name: "Field note" }));
    expect(note.getByText("Lesson 31")).toBeInTheDocument();
    expect(note.getByRole("heading", { level: 3, name: "Try this week" })).toBeInTheDocument();
    expect(note.getByText("Try 31")).toBeInTheDocument();
    expect(screen.queryByText("Question 31")).toBeNull();
    expect(screen.queryByRole("heading", { name: /Try it this week/ })).toBeNull();
    expect(screen.getByText(/private property of this website/)).toBeInTheDocument();
    // In the public reader's column, with no share, heart or story buttons, and no read counted.
    const column = screen.getByRole("region", { name: "Comic panels" }).parentElement!;
    expect(column.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["mx-auto", "w-full", "max-w-[48rem]"])
    );
    expect(column.contains(screen.getByRole("region", { name: "Field note" }))).toBe(true);
    expect(screen.queryByRole("button", { name: "Share a link" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Love this" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Stories" })).toBeNull();
    expect(document.querySelector("[data-story-end]")).toBeNull();
  });

  it("keeps an older early story's question, as Ask your team", async () => {
    h.client = fakeClient([{ ...row(31, "weekly", iso(8)), try_action: null }]);
    render(await open("31"));
    const note = within(screen.getByRole("region", { name: "Field note" }));
    expect(note.getByRole("heading", { level: 3, name: "Ask your team:" })).toBeInTheDocument();
    expect(note.getByText("Question 31")).toBeInTheDocument();
    expect(note.queryByRole("heading", { name: "Try this week" })).toBeNull();
  });

  it("sends a released number to its public address", async () => {
    await expect(open("27")).rejects.toThrow("NEXT_REDIRECT");
    expect(h.redirected).toBe("/comics?ep=27");
  });

  it.each(["33", "34", "35", "99"])("shows nothing for ep %s", async (ep) => {
    const { container } = render(await open(ep));
    expect(container.innerHTML).not.toContain(`Story ${ep}`);
    expect(container.innerHTML).not.toContain(`s/${ep}-`);
    expect(screen.getByText("This comic isn't ready to read ahead")).toBeInTheDocument();
  });

  it("answers the same for a draft and for a story further ahead", async () => {
    // Compared as the server sends them, to the letter. In one test process the
    // browser render counts its generated ids on from page to page; the server
    // takes them from an element's place, so a difference here is a real one.
    const draft = renderToString(await open("35"));
    expect(draft).toContain("This comic isn&#x27;t ready to read ahead");
    expect(renderToString(await open("34"))).toBe(draft);
    expect(renderToString(await open("99"))).toBe(draft);
  });

  it("treats a junk number as the list", async () => {
    render(await open("not-a-number"));
    expect(screen.getByText("Story 30")).toBeInTheDocument();
  });

  it("gives a locked visitor no titles, art or counts", async () => {
    h.cookie = undefined;
    for (const ep of [undefined, "31", "27", "35"]) {
      const { container } = render(await open(ep));
      expect(container.innerHTML).not.toMatch(/Story \d|Lesson \d|s\/\d+-/);
      // Amr beside the lock message is the only picture: no comic art.
      const images = Array.from(container.querySelectorAll("img"));
      expect(images.filter((img) => !img.src.includes("/mascot/"))).toEqual([]);
      expect(screen.getByText("VIP access comes with the printed book")).toBeInTheDocument();
      cleanup();
    }
    expect(h.redirected).toBeNull();
  });

  describe("during a Supabase outage", () => {
    /** Every read answers with PostgREST's error, as it does while Supabase is down. */
    function failingClient() {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gt", "lte", "order", "limit", "abortSignal", "returns"]) {
        builder[m] = () => builder;
      }
      builder.maybeSingle = () => builder;
      builder.then = (resolve: (value: unknown) => void) =>
        resolve({ data: null, error: { message: "fetch failed" } });
      return { from: () => builder };
    }

    beforeEach(() => {
      h.client = failingClient();
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    // Read per request, the page has no cached copy: without this the reader
    // would get the error page.
    it.each([
      ["the list", undefined],
      ["a story", "31"],
      ["a released number", "27"],
    ])("says so on %s instead of failing", async (_what, ep) => {
      render(await open(ep));
      expect(screen.getByText("The early comics can't load just now")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "See all comics" })).toHaveAttribute(
        "href",
        "/comics"
      );
      expect(h.redirected).toBeNull();
    });

    it("still shows a locked visitor the lock, with no read", async () => {
      h.cookie = undefined;
      render(await open());
      expect(screen.getByText("VIP access comes with the printed book")).toBeInTheDocument();
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  it("is noindex and disallowed in robots.txt, for AI crawlers too", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    const { rules } = robots();
    for (const group of rules as { disallow: string[] }[]) {
      expect(group.disallow).toContain("/comics/early");
    }
  });
});

describe("the public side", () => {
  const src = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

  it("public reads don't see an unreleased story", async () => {
    const eps = (await listReleasedWeekly()).map((s) => s.ep);
    expect(eps).toEqual([27]);
  });

  it.each([
    "app/(tools)/comics/page.tsx",
    "app/(tools)/comics/sitemap.ts",
    "app/(tools)/comics/feed.xml/route.ts",
    "app/(tools)/comics/ep/[n]/page.tsx",
    "lib/comics/feed.ts",
  ])("%s never calls an early read", (file) => {
    expect(src(file)).not.toMatch(/listEarlyWeekly|getEarlyStory/);
  });

  it("the episode page carries the Read ahead link, for a book episode and a weekly story", () => {
    const page = src("app/(tools)/comics/ep/[n]/page.tsx");
    expect(page.match(/<ReadAheadLink \/>/g)).toHaveLength(2);
  });

  it("the Read ahead link goes to /comics/early with no prefetch", async () => {
    const { ReadAheadLink } = await import("@/app/(tools)/comics/components/read-ahead-link");
    render(<ReadAheadLink />);
    const link = screen.getByRole("link", { name: "Read ahead" });
    expect(link).toHaveAttribute("href", "/comics/early");
    expect(link).toHaveAttribute("rel", "nofollow");
  });
});

describe("the middleware", () => {
  async function run(url: string) {
    const { middleware } = await import("@/middleware");
    return middleware(new NextRequest(`https://agile.test${url}`));
  }

  it("rewrites /comics?ep=NN and leaves /comics/early?ep=NN alone", async () => {
    const story = await run("/comics?ep=30");
    expect(story.headers.get("x-middleware-rewrite")).toContain("/comics/ep/30");
    for (const url of ["/comics/early", "/comics/early?ep=30", "/comics/early?ep=30&b=1"]) {
      const res = await run(url);
      expect(res.headers.get("x-middleware-rewrite"), url).toBeNull();
      expect(res.headers.get("location"), url).toBeNull();
    }
  });

  it("doesn't send /comics/early anywhere as an internal page", async () => {
    const { comicInternalRedirect, comicRewritePath } = await import("@/lib/comics/entry");
    expect(comicInternalRedirect("/comics/early")).toBeNull();
    expect(comicRewritePath(new URLSearchParams("ep=30"))).toBe("/comics/ep/30");
  });
});
