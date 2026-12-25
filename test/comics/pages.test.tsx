import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { StoryExtras } from "@/lib/comics/extras";
import type { Story, StorySummary } from "@/lib/comics/types";

const h = vi.hoisted(() => ({
  story: null as Story | null,
  summaries: [] as StorySummary[],
  released: [] as number[],
  listThrows: false,
  weeklyLimits: [] as (number | undefined)[],
  push: vi.fn(),
  prefetch: vi.fn(),
  extras: { tryTool: null } as StoryExtras,
  extrasCalls: [] as number[],
  totals: { views: 0, visitors: 0, readers: 0, loves: 0, shares: 0, retros: 0, tools: 0 },
  totalsMap: new Map<number, { loves: number }>(),
  owner: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comics/store", () => ({
  getReleasedStory: async () => h.story,
  getStoryExtras: async (ep: number) => {
    h.extrasCalls.push(ep);
    return h.extras;
  },
  getStoryTotals: async () => h.totals,
  listStoryTotals: async () => h.totalsMap,
  listReleasedWeekly: async (limit?: number) => {
    h.weeklyLimits.push(limit);
    if (h.listThrows) throw new Error("down");
    return limit ? h.summaries.slice(0, limit) : h.summaries;
  },
  listReleasedEps: async () => {
    if (h.listThrows) throw new Error("down");
    return h.released;
  },
}));
// No AuthProvider here, so everyone is a visitor unless a test says otherwise.
vi.mock("@/lib/auth/use-is-owner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/use-is-owner")>()),
  useIsOwner: () => h.owner,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, prefetch: h.prefetch }),
  // Outside the app router there are no search params; the visit recorder reads the address.
  useSearchParams: () => null,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import ComicsPage, { metadata as galleryMetadata } from "@/app/(tools)/comics/page";
import * as storyPage from "@/app/(tools)/comics/ep/[n]/page";
import ComicStoryPage, {
  generateMetadata as storyMetadata,
  generateStaticParams as storyParams,
} from "@/app/(tools)/comics/ep/[n]/page";
import ComicLicensePage, { metadata as licenseMetadata } from "@/app/(tools)/comics/license/page";
import { BOOK_SHARE_URL } from "@/lib/book/art";
import { bookDescriptionFor } from "@/lib/comics/book-descriptions";
import { BOOK_DIALOGUE } from "@/lib/comics/book-dialogue";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";
import { COVER_HEIGHT, COVER_WIDTH } from "@/lib/comics/images";
import { INTRO_ATTR, INTRO_RUN_ATTR } from "@/lib/comics/intro";
import { THEME_LABELS } from "@/lib/comics/themes";
import { POSTER_ART } from "@/lib/comics/poster-panels.generated";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { READ_DWELL_MS } from "@/app/(tools)/comics/components/story-actions";
import { useVDnaStore } from "@/lib/stores/vdna-store";

const STORAGE = "https://ref.supabase.co/storage/v1/object/public/comic-panels/";

const STORY: Story = {
  ep: 30,
  collection: "weekly",
  title: "The Unread Handover",
  lesson: "Write it down before you leave.",
  squadQuestion: "What would we lose if you left today?",
  castNames: ["Amr", "Dina"],
  themes: ["T08"],
  panels: [
    {
      pathFull: "stories/30/one-1536.webp",
      pathSmall: "stories/30/one-768.webp",
      width: 1536,
      height: 1024,
      alt: "Dina holds a thick folder at her desk.",
      dialogue: [{ speaker: "Dina", line: "Where did the notes go?" }],
      signs: ["Handover"],
    },
    {
      pathFull: "stories/30/two-1536.webp",
      pathSmall: "stories/30/two-768.webp",
      width: 1536,
      height: 1024,
      alt: "Amr shrugs by the printer.",
      dialogue: [{ speaker: "Amr", line: "I thought you had them." }],
      signs: [],
    },
  ],
  sharePath: "stories/30/share.jpg",
  bookPage: null,
  sourceId: null,
  tryAction: null,
  releaseAt: "2026-10-26T07:00:00.000Z",
  updatedAt: "2026-10-26T07:00:00.000Z",
};

/** A weekly edition's panel: one file at its own size, so the overlay shows the page's file. */
const editionPanel = (n: number, width: number, height: number) => ({
  pathFull: `stories/31/p${n}.webp`,
  pathSmall: `stories/31/p${n}.webp`,
  width,
  height,
  alt: `Edition panel ${n}.`,
  dialogue: [{ speaker: "Dina", line: `Line ${n}.` }],
  signs: [],
});

/** A 4-panel weekly edition, drawn as a 2 x 2 of near-square panels. */
const EDITION: Story = {
  ...STORY,
  ep: 31,
  title: "Who Owns the Handover?",
  sourceId: "AAW-004",
  tryAction: "Name one owner for each handover.",
  panels: [
    editionPanel(1, 622, 624),
    editionPanel(2, 618, 624),
    editionPanel(3, 622, 621),
    editionPanel(4, 618, 621),
  ],
};

const summary = (ep: number, title: string, extra: Partial<StorySummary> = {}): StorySummary => ({
  ep,
  title,
  lesson: `Lesson of ${title}`,
  castNames: ["Amr"],
  themes: ["T01"],
  sourceId: null,
  cover: { pathSmall: `stories/${ep}/one-768.webp`, width: 1536, height: 1024 },
  releaseAt: "2026-10-26T07:00:00.000Z",
  updatedAt: "2026-10-26T07:00:00.000Z",
  ...extra,
});

const params = (n: string | number) => ({ params: { n: String(n) } });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  h.story = null;
  h.summaries = [];
  h.released = [];
  h.listThrows = false;
  h.weeklyLimits = [];
  h.push.mockClear();
  h.prefetch.mockClear();
  h.extras = { tryTool: null };
  h.extrasCalls = [];
  h.totals = { views: 0, visitors: 0, readers: 0, loves: 0, shares: 0, retros: 0, tools: 0 };
  h.totalsMap = new Map();
  h.owner = false;
  localStorage.clear();
  window.history.replaceState(null, "", "/comics");
  vi.stubGlobal("sendBeacon", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  document.querySelectorAll("[inert]").forEach((el) => el.removeAttribute("inert"));
  // A test that plays an intro must not leave the arrows taken for the rest.
  document.documentElement.removeAttribute(INTRO_ATTR);
  document.documentElement.removeAttribute(INTRO_RUN_ATTR);
});

/** Any image but Amr beside an empty state's balloon. */
const comicArt = () => document.querySelector('img:not([alt="Amr, waiting"])');

/**
 * The browser's idle callback, held until `run()`; and every IntersectionObserver
 * with what it watches, so `seen(el)` brings that element into view.
 */
function stubIdleAndView() {
  const idle: (() => void)[] = [];
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => idle.push(cb));
  vi.stubGlobal("cancelIdleCallback", () => {});
  const watchers: { el: Element | null; cb: IntersectionObserverCallback }[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly watcher: { el: Element | null; cb: IntersectionObserverCallback };
      constructor(cb: IntersectionObserverCallback) {
        this.watcher = { el: null, cb };
        watchers.push(this.watcher);
      }
      observe(el: Element) {
        this.watcher.el = el;
      }
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
  );
  return {
    pending: () => idle.length,
    run: () => act(() => idle.splice(0).forEach((cb) => cb())),
    seen: (el: Element) =>
      act(() => {
        for (const w of watchers.filter((w) => w.el === el)) {
          w.cb([{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry], {
            disconnect() {},
          } as never);
        }
      }),
  };
}

describe("a book episode", () => {
  beforeEach(() => {
    h.summaries = [
      summary(40, "Newest"),
      summary(39, "Older"),
      summary(38, "Oldest"),
      summary(37, "Too old"),
    ];
  });

  it("shows what its poster and kudos card print, and where to read it", async () => {
    render(await ComicStoryPage(params(12)));
    expect(screen.getByRole("heading", { level: 1, name: "But You Were Closed!" })).toBeTruthy();
    expect(screen.getByText("Real needs")).toBeTruthy();
    expect(
      screen.getByText("Before speaking for everyone, check whose voices you have not heard.")
    ).toBeTruthy();
    expect(screen.getByText("Ask your team:")).toBeTruthy();
    expect(
      screen.getByText("Who is missing from our feedback, and how will we reach them?")
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Read the full story: book page 73" })).toBeTruthy();
    expect(
      screen.getByText("Borrow Agile at Work by Amr Elharony from your Scrum Master.")
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /Thank someone for this habit/ })).toHaveAttribute(
      "href",
      "/kudos?ep=12&src=comics"
    );
    // The poster's four panels, never a promise that the comic is coming.
    expect(
      screen.getAllByRole("button", { name: /^Open panel \d of 4 full screen$/ })
    ).toHaveLength(4);
    expect(screen.queryByText("The comic will appear here soon")).toBeNull();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    // The scan that brought someone here is counted, and the page says so.
    expect(screen.getByText(/one anonymous count when you arrive/)).toBeTruthy();
  });

  it("shows the poster's panels, described, with the words they carry", async () => {
    render(await ComicStoryPage(params(12)));
    const panels = within(screen.getByRole("region", { name: "Comic panels" }));
    const pictures = panels.getAllByRole("img");
    expect(pictures.map((img) => img.getAttribute("src"))).toEqual(
      POSTER_ART[12].panels.map((files) => `${STORAGE}${files.small}`)
    );
    expect(pictures.map((img) => img.getAttribute("alt"))).toEqual(
      [1, 2, 3, 4].map((n) => bookDescriptionFor(12, n))
    );
    expect(pictures.every((img) => img.getAttribute("alt"))).toBe(true);
    // The speech is in the art, so the transcript carries it for a screen reader.
    const [first] = BOOK_DIALOGUE[12].panels[0].dialogue;
    expect(panels.getByText(first.line)).toBeTruthy();
    // No srcset: every page loads the 768 px file.
    expect(pictures[0].getAttribute("srcset")).toBeNull();
    expect(pictures[0].getAttribute("loading")).toBe("eager");
    expect(pictures[1].getAttribute("loading")).toBe("lazy");
    // The poster's square panels keep the plain grid, never a weekly strip's frame or cap.
    const region = screen.getByRole("region", { name: "Comic panels" });
    expect(region.className).toBe("space-y-3");
    expect(region.hasAttribute("style")).toBe(false);
    expect(region.querySelector("ol")!.className).toBe("grid list-none gap-3 sm:grid-cols-2");
  });

  it("opens a panel full screen at its larger size", async () => {
    render(await ComicStoryPage(params(12)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 2 of 4 full screen" }));
    const dialog = screen.getByRole("dialog", { name: /panel 2 of 4/ });
    const img = within(dialog).getByRole("img");
    expect(img.getAttribute("src")).toBe(`${STORAGE}${POSTER_ART[12].panels[1].full}`);
    // A square poster panel still fills an upright phone and pans: it's a 1536 px file.
    expect(img.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        "max-sm:portrait:h-full",
        "max-sm:portrait:max-w-none",
        "max-sm:portrait:shrink-0",
      ])
    );
  });

  it("gives the poster intro the same four panels", async () => {
    render(await ComicStoryPage(params(12)));
    const overlay = document.querySelector('[data-intro-overlay="poster"]');
    const windows = Array.from(overlay?.querySelectorAll("img") ?? []);
    expect(windows.map((img) => img.getAttribute("src"))).toEqual(
      POSTER_ART[12].panels.map((files) => `${STORAGE}${files.small}`)
    );
  });

  it("shows the words alone where there's no Supabase address to load the art from", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    render(await ComicStoryPage(params(12)));
    expect(screen.getByRole("heading", { level: 1, name: "But You Were Closed!" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Comic panels" })).toBeNull();
    expect(screen.getByText("Ask your team:")).toBeTruthy();
    const meta = await storyMetadata(params(12));
    expect(meta.openGraph?.images).toEqual([`https://agile.amrelharony.com${BOOK_SHARE_URL}`]);
  });

  it("renders all 26 from the campaign's data file", async () => {
    // The headings are found by tag, not by role: a page-wide getByRole works
    // out the role of every element on a full page, which 26 pages over made
    // this test take seconds on a loaded runner. The page's own test above
    // keeps the role queries.
    for (const episode of BOOK_EPISODES) {
      const { unmount } = render(await ComicStoryPage(params(episode.ep)));
      expect(screen.getByText(episode.title, { selector: "h1" })).toBeTruthy();
      expect(screen.getByText(episode.lesson)).toBeTruthy();
      expect(screen.getByText("Back to Volume 1 contents")).toHaveAttribute(
        "href",
        `/book#story-${episode.ep}`
      );
      expect(screen.getByText(episode.question)).toBeTruthy();
      expect(
        screen.getByText(`Read the full story: book page ${episode.bookPage}`, { selector: "h2" })
      ).toBeTruthy();
      expect(screen.getByText(episode.theme)).toBeTruthy();
      unmount();
    }
  });

  it("ignores any row the store has for it: the print is the source", async () => {
    h.story = { ...STORY, ep: 12, collection: "book", title: "An edited title", bookPage: 73 };
    render(await ComicStoryPage(params(12)));
    expect(screen.getByRole("heading", { level: 1, name: "But You Were Closed!" })).toBeTruthy();
    expect(screen.queryByText("An edited title")).toBeNull();
    // The poster's panels, never the row's.
    const sources = within(screen.getByRole("region", { name: "Comic panels" }))
      .getAllByRole("img")
      .map((img) => img.getAttribute("src"));
    expect(sources).toEqual(POSTER_ART[12].panels.map((files) => `${STORAGE}${files.small}`));
    expect(h.extrasCalls).toEqual([]);
  });

  it("carries the poster intro, which a poster's or kudos card's scan plays, and its replay", async () => {
    render(await ComicStoryPage(params(12)));
    const overlay = document.querySelector('[data-intro-overlay="poster"]');
    expect(overlay?.textContent).toContain("But You Were Closed!");
    expect(screen.getByRole("button", { name: "Replay intro" })).toBeTruthy();
  });

  it("then the latest weekly comics", async () => {
    render(await ComicStoryPage(params(12)));
    expect(screen.getByRole("heading", { name: "The latest comics" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Newest/ }).getAttribute("href")).toBe("/comics?ep=40");
    expect(screen.queryByText("Too old")).toBeNull();
  });

  it("steps through the book's own numbers", async () => {
    render(await ComicStoryPage(params(12)));
    expect(screen.getByRole("link", { name: "Previous story" }).getAttribute("href")).toBe(
      "/comics?ep=11"
    );
    expect(screen.getByRole("link", { name: "Next story" }).getAttribute("href")).toBe(
      "/comics?ep=13"
    );
  });

  it("turns the page with the arrow keys, the poster intro waiting unseen in the page", async () => {
    render(await ComicStoryPage(params(12)));
    // Always in a poster's page, shown only while it plays: it isn't an open dialog.
    expect(document.querySelector('[role="dialog"][data-intro-overlay="poster"]')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(h.push).toHaveBeenCalledWith("/comics?ep=13");
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(h.push).toHaveBeenCalledWith("/comics?ep=11");
  });

  it("leaves the arrow keys to the intro while it plays", async () => {
    render(await ComicStoryPage(params(12)));
    document.documentElement.setAttribute(INTRO_ATTR, "poster");
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(h.push).not.toHaveBeenCalled();
  });

  it("still leaves the arrow keys to a panel open full screen", async () => {
    render(await ComicStoryPage(params(12)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 4 full screen" }));
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(h.push).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("loads the episodes either side once the page is idle", async () => {
    const browser = stubIdleAndView();
    render(await ComicStoryPage(params(12)));
    expect(h.prefetch).not.toHaveBeenCalled();
    browser.run();
    expect(h.prefetch.mock.calls).toEqual([
      ["/comics?ep=11", { kind: "auto" }],
      ["/comics?ep=13", { kind: "auto" }],
    ]);
  });

  it("puts Share a link beside the story buttons, outside them", async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
    render(await ComicStoryPage(params(12)));
    const nav = screen.getByRole("navigation", { name: "Stories" });
    const button = screen.getByRole("button", { name: "Share a link" });
    expect(nav.contains(button)).toBe(false);
    expect(button.parentElement).toBe(nav.parentElement);
    expect(nav.nextElementSibling).toBe(button);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(share).toHaveBeenCalledWith({
      title: "But You Were Closed!",
      url: `${window.location.origin}/comics?ep=12`,
    });
  });

  it("stays out of search, points at the public address and previews as its poster", async () => {
    const meta = await storyMetadata(params(12));
    expect(meta.title).toBe("But You Were Closed! — Agile at Work");
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe("/comics?ep=12");
    expect(meta.other).toEqual({ robots: "noai, noimageai" });
    expect(meta.openGraph?.images).toEqual([`${STORAGE}${POSTER_ART[12].share}`]);
    expect(meta.twitter).toMatchObject({ images: [`${STORAGE}${POSTER_ART[12].share}`] });
  });
});

describe("the plain address", () => {
  it("lists the book's 26 episodes, colour-coded, and says the weekly stories are coming", async () => {
    render(await ComicsPage());
    expect(screen.getByRole("heading", { level: 1, name: "Agile at Work" })).toBeTruthy();
    expect(screen.getByText("A new story comes out every Sunday, starting soon.")).toBeTruthy();
    const index = screen.getByRole("region", { name: "The 26 episodes in the book" });
    const links = within(index)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href")?.startsWith("/comics?ep="));
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      BOOK_EPISODES.map((e) => `/comics?ep=${e.ep}`)
    );
    expect(links[6]).toHaveTextContent("Episode 7: Nobody Owns It");
    expect(links[6]).toHaveTextContent("Ownership");
    for (const habit of ["Focus", "Ownership", "Real needs", "Trust"]) {
      expect(within(index).getAllByText(habit).length).toBeGreaterThan(0);
    }
  });

  it("shows each book episode with its poster's first panel, loaded as it nears the screen", async () => {
    render(await ComicsPage());
    const index = screen.getByRole("region", { name: "The 26 episodes in the book" });
    const links = within(index)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href")?.startsWith("/comics?ep="));
    const covers = links.map((a) => a.querySelector("img"));
    expect(covers.map((img) => img?.getAttribute("src"))).toEqual(
      BOOK_EPISODES.map((e) => `${STORAGE}${POSTER_ART[e.ep].panels[0].small}`)
    );
    // The title names the link, so the picture says nothing of its own.
    expect(covers.every((img) => img?.getAttribute("alt") === "")).toBe(true);
    expect(covers.every((img) => img?.getAttribute("loading") === "lazy")).toBe(true);
  });

  it("adds each book picture only once its card nears the screen, holding its space until then", async () => {
    const observers: { margin?: string; seen: (el: Element) => void; observed: Set<Element> }[] =
      [];
    class NearObserver {
      readonly observed = new Set<Element>();
      constructor(
        readonly callback: IntersectionObserverCallback,
        readonly options: IntersectionObserverInit = {}
      ) {
        observers.push({
          margin: options.rootMargin,
          observed: this.observed,
          seen: (el) =>
            callback(
              [
                {
                  target: el,
                  isIntersecting: true,
                  intersectionRatio: 0,
                } as unknown as IntersectionObserverEntry,
              ],
              this as never
            ),
        });
      }
      observe(el: Element) {
        this.observed.add(el);
      }
      unobserve(el: Element) {
        this.observed.delete(el);
      }
      disconnect() {
        this.observed.clear();
      }
      takeRecords() {
        return [];
      }
    }
    vi.stubGlobal("IntersectionObserver", NearObserver);
    try {
      render(await ComicsPage());
      const index = screen.getByRole("region", { name: "The 26 episodes in the book" });
      // Nothing downloads with the page, and each card already has the picture's square.
      expect(within(index).queryAllByRole("presentation")).toEqual([]);
      const first = within(index).getByRole("link", { name: /^Episode 1:/ });
      const slot = first.firstElementChild as HTMLElement;
      expect(slot.style.aspectRatio).toBe("1536 / 1536");
      const near = observers.find((o) => o.margin === "300px 0px");
      expect(near?.observed.size).toBe(26);
      act(() => near!.seen(slot));
      const pictures = within(index).getAllByRole("presentation");
      expect(pictures).toHaveLength(1);
      expect(pictures[0].getAttribute("src")).toBe(`${STORAGE}${POSTER_ART[1].panels[0].small}`);
      expect(near?.observed.size).toBe(25);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lists the book's episodes as words alone where the art can't load", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    render(await ComicsPage());
    const index = screen.getByRole("region", { name: "The 26 episodes in the book" });
    expect(within(index).queryAllByRole("img")).toEqual([]);
    expect(within(index).getAllByRole("link", { name: /^Episode \d+:/ })).toHaveLength(26);
  });

  it("offers the open kudos cards' scanners a way to thank someone", async () => {
    render(await ComicsPage());
    expect(screen.getByRole("link", { name: /Thank someone/ })).toHaveAttribute(
      "href",
      "/kudos?src=comics"
    );
  });
});

describe("a number that isn't released", () => {
  it("says coming soon and carries no content", async () => {
    h.story = null;
    render(await ComicStoryPage(params(31)));
    expect(screen.getByText("This comic is coming soon")).toBeTruthy();
    expect(comicArt()).toBeNull();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(screen.queryByText("The lesson")).toBeNull();
    expect(screen.queryByText("Ask your team:")).toBeNull();
  });

  it("names no address for a number that isn't one, never the internal page", async () => {
    const meta = await storyMetadata(params("abc"));
    expect(meta.alternates).toEqual({ canonical: null });
    expect(meta.openGraph).not.toHaveProperty("url");
  });

  it("gives search engines and link previews nothing either", async () => {
    const meta = await storyMetadata(params(31));
    expect(meta.title).toBe("Coming soon — Agile at Work");
    expect(meta.robots).toEqual({ index: false, follow: true });
    // The book's share image, which says nothing about next Sunday's story.
    expect(meta.openGraph?.images).toEqual([`https://agile.amrelharony.com${BOOK_SHARE_URL}`]);
    expect(meta.alternates?.canonical).toBeUndefined();
  });
});

describe("the story reader", () => {
  beforeEach(() => {
    h.story = STORY;
    h.released = [27, 30, 33];
  });

  it("loads the 768 file at its real size, with no srcset", async () => {
    render(await ComicStoryPage(params(30)));
    const img = screen.getByAltText("Dina holds a thick folder at her desk.");
    expect(img.getAttribute("src")).toBe(
      "https://ref.supabase.co/storage/v1/object/public/comic-panels/stories/30/one-768.webp"
    );
    expect(img.getAttribute("width")).toBe("1536");
    expect(img.getAttribute("height")).toBe("1024");
    expect(img.hasAttribute("srcset")).toBe(false);
  });

  it("loads every strip panel with the page, the first at high priority", async () => {
    render(await ComicStoryPage(params(30)));
    const first = screen.getByAltText("Dina holds a thick folder at her desk.");
    expect(first.getAttribute("loading")).toBe("eager");
    expect(first.getAttribute("fetchpriority")).toBe("high");
    const second = screen.getByAltText("Amr shrugs by the printer.");
    expect(second.getAttribute("loading")).toBe("eager");
    expect(second.hasAttribute("fetchpriority")).toBe(false);
  });

  it("keeps dialogue and descriptions in the page with the transcript closed", async () => {
    render(await ComicStoryPage(params(30)));
    const line = screen.getByText("Where did the notes go?");
    expect(line.closest("figcaption")?.className).toBe("sr-only");
    expect(screen.getByText("Dina:")).toBeTruthy();
    expect(screen.getByText("Handover")).toBeTruthy();
    expect(screen.getByText("Amr shrugs by the printer.").closest("figcaption")?.className).toBe(
      "sr-only"
    );
  });

  it("the transcript button under the art shows the words in one block screen readers skip", async () => {
    render(await ComicStoryPage(params(30)));
    const region = screen.getByRole("region", { name: "Comic panels" });
    const toggle = within(region).getByRole("button", { name: "Transcript" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // Under the art, not above it.
    const list = region.querySelector("ol")!;
    expect(list.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector("[data-transcript]")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    // The captions already read the words out, so the block isn't read again.
    expect(toggle.hasAttribute("aria-controls")).toBe(false);
    const block = document.querySelector<HTMLElement>('[data-transcript][aria-hidden="true"]')!;
    expect(block).toBeTruthy();
    expect(toggle.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(block).getByText("Panel 1")).toBeTruthy();
    expect(within(block).getByText("Where did the notes go?")).toBeTruthy();
    expect(within(block).getByText("Amr shrugs by the printer.")).toBeTruthy();
    expect(block.querySelector("a, button, input, [tabindex]")).toBeNull();
    // Each caption stays as it was, for screen readers.
    const captions = Array.from(region.querySelectorAll("figcaption"));
    expect(captions).toHaveLength(2);
    expect(captions.every((caption) => caption.className === "sr-only")).toBe(true);
    expect(within(captions[0]).getByText("Where did the notes go?")).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-transcript]")).toBeNull();
    expect(screen.getByText("Where did the notes go?").closest("figcaption")?.className).toBe(
      "sr-only"
    );
  });

  it("offers no download", async () => {
    render(await ComicStoryPage(params(30)));
    expect(screen.queryByRole("link", { name: /download/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("opens the 1536 file full screen, moves with the arrows and closes on Escape", async () => {
    render(await ComicStoryPage(params(30)));
    expect(document.body.innerHTML).not.toContain("one-1536");

    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.parentElement).toBe(document.body);
    expect(within(dialog).getByRole("img").getAttribute("src")).toContain("one-1536.webp");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(screen.getByRole("dialog")).getByRole("img").getAttribute("src")).toContain(
      "two-1536.webp"
    );
    // Arrows belong to the overlay while it's open, not to the story nav.
    expect(h.push).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("keeps focus on the overlay's buttons at the ends of the panel list", async () => {
    render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    // The trap moves focus in on the next frame; let it, so it can't mask a drop later.
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    const dialog = screen.getByRole("dialog");
    const src = () => within(dialog).getByRole("img").getAttribute("src");
    const previous = within(dialog).getByRole("button", { name: "Previous panel" });
    const next = within(dialog).getByRole("button", { name: "Next panel" });

    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(previous.hasAttribute("disabled")).toBe(false);
    fireEvent.click(previous);
    expect(src()).toContain("one-1536.webp");

    next.focus();
    fireEvent.click(next);
    expect(src()).toContain("two-1536.webp");
    // A native disabled here is what drops focus out of the dialog.
    expect(next.hasAttribute("disabled")).toBe(false);
    expect(next.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(next);

    fireEvent.click(next);
    expect(src()).toContain("two-1536.webp");
    expect(previous.getAttribute("aria-disabled")).toBe("false");
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("makes the page behind inert while the overlay is open", async () => {
    const { container } = render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    expect(container.closest("[inert]") ?? container.hasAttribute("inert")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.hasAttribute("inert")).toBe(false);
  });

  it("zooms with the browser's own pinch", async () => {
    render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    const scroller = within(screen.getByRole("dialog")).getByRole("img").parentElement!;
    expect(scroller.style.touchAction).toBe("pan-x pan-y pinch-zoom");
  });

  it("fills the height on an upright phone, panning from the panel's left edge", async () => {
    render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    const img = within(screen.getByRole("dialog")).getByRole("img");
    const classes = img.className.split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "m-auto",
        "max-sm:portrait:h-full",
        "max-sm:portrait:max-w-none",
        "max-sm:portrait:shrink-0",
      ])
    );
    // Elsewhere it still fits the screen, as before.
    expect(classes).toEqual(expect.arrayContaining(["max-h-full", "max-w-full", "object-contain"]));
    // Centring the row would cut a wider panel's left edge off; m-auto doesn't.
    expect(img.parentElement!.className).not.toMatch(/justify-center|items-center/);
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("swipes between panels, but not while the page is pinch-zoomed", async () => {
    render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    const dialog = screen.getByRole("dialog");
    const src = () => within(dialog).getByRole("img").getAttribute("src");
    const scroller = within(dialog).getByRole("img").parentElement!;
    const swipe = (dx: number) => {
      fireEvent.touchStart(scroller, { touches: [{ clientX: 300, clientY: 300 }] });
      fireEvent.touchEnd(scroller, {
        touches: [],
        changedTouches: [{ clientX: 300 + dx, clientY: 300 }],
      });
    };

    swipe(-20);
    expect(src()).toContain("one-1536.webp");
    swipe(-120);
    expect(src()).toContain("two-1536.webp");
    swipe(-120);
    expect(src()).toContain("two-1536.webp");

    vi.stubGlobal("visualViewport", { scale: 2.5 });
    swipe(120);
    expect(src()).toContain("two-1536.webp");
    vi.stubGlobal("visualViewport", { scale: 1 });
    swipe(120);
    expect(src()).toContain("one-1536.webp");
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("pans a wide panel to its edge before a swipe moves on, and starts the next at its beginning", async () => {
    render(await ComicStoryPage(params(30)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 2 full screen" }));
    const dialog = screen.getByRole("dialog");
    const src = () => within(dialog).getByRole("img").getAttribute("src");
    const scroller = within(dialog).getByRole("img").parentElement!;
    // A height-filled panel on an upright phone: 900 px wide in a 360 px screen.
    Object.defineProperty(scroller, "scrollWidth", { configurable: true, value: 900 });
    Object.defineProperty(scroller, "clientWidth", { configurable: true, value: 360 });
    Object.defineProperty(scroller, "scrollLeft", { configurable: true, writable: true, value: 0 });
    const swipeLeft = () => {
      fireEvent.touchStart(scroller, { touches: [{ clientX: 300, clientY: 300 }] });
      fireEvent.touchEnd(scroller, {
        touches: [],
        changedTouches: [{ clientX: 100, clientY: 300 }],
      });
    };

    swipeLeft();
    expect(src()).toContain("one-1536.webp");
    scroller.scrollLeft = 540;
    swipeLeft();
    expect(src()).toContain("two-1536.webp");
    expect(scroller.scrollLeft).toBe(0);
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("moves between released stories, by link and by arrow key", async () => {
    render(await ComicStoryPage(params(30)));
    expect(screen.getByRole("link", { name: "Previous story" }).getAttribute("href")).toBe(
      "/comics?ep=27"
    );
    expect(screen.getByRole("link", { name: "Next story" }).getAttribute("href")).toBe(
      "/comics?ep=33"
    );
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(h.push).toHaveBeenCalledWith("/comics?ep=33");
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(h.push).toHaveBeenCalledWith("/comics?ep=27");
  });

  it("says Previous and Next, and names them whole for a screen reader", async () => {
    render(await ComicStoryPage(params(30)));
    for (const [name, shown] of [
      ["Previous story", "Previous"],
      ["Next story", "Next"],
    ]) {
      const link = screen.getByRole("link", { name });
      const hidden = link.querySelector(".sr-only")!;
      expect(hidden.textContent).toBe("story");
      expect(link.textContent?.replace(hidden.textContent, "").trim()).toBe(shown);
    }
  });

  it("loads the stories either side once the page is idle, and again as the buttons come into view", async () => {
    const browser = stubIdleAndView();
    render(await ComicStoryPage(params(30)));
    const nav = screen.getByRole("navigation", { name: "Stories" });
    // Not before the page settles, even with the buttons in view.
    browser.seen(nav);
    expect(h.prefetch).not.toHaveBeenCalled();
    expect(browser.pending()).toBe(1);
    browser.run();
    const once = [
      ["/comics?ep=27", { kind: "auto" }],
      ["/comics?ep=33", { kind: "auto" }],
    ];
    expect(h.prefetch.mock.calls).toEqual(once);
    // A copy Next has since dropped comes back when the reader reaches the buttons.
    browser.seen(nav);
    expect(h.prefetch.mock.calls).toEqual([...once, ...once]);
  });

  it("loads nothing ahead with Data Saver on", async () => {
    const browser = stubIdleAndView();
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), { connection: { saveData: true } })
    );
    render(await ComicStoryPage(params(30)));
    expect(browser.pending()).toBe(0);
    browser.seen(screen.getByRole("navigation", { name: "Stories" }));
    expect(h.prefetch).not.toHaveBeenCalled();
  });

  it("loads only the side there is", async () => {
    const browser = stubIdleAndView();
    h.released = [30, 33];
    render(await ComicStoryPage(params(30)));
    browser.run();
    expect(h.prefetch.mock.calls).toEqual([["/comics?ep=33", { kind: "auto" }]]);
  });

  it("leaves arrow keys alone while someone types", async () => {
    render(
      <>
        <input aria-label="typing" />
        {await ComicStoryPage(params(30))}
      </>
    );
    fireEvent.keyDown(screen.getByLabelText("typing"), { key: "ArrowRight" });
    expect(h.push).not.toHaveBeenCalled();
  });

  it("shares a link with the share sheet where there is one", async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
    render(await ComicStoryPage(params(30)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share a link" }));
    });
    expect(share).toHaveBeenCalledWith({
      title: STORY.title,
      url: `${window.location.origin}/comics?ep=30`,
    });
  });

  it("shows the lesson, the question and the rights notice", async () => {
    render(await ComicStoryPage(params(30)));
    // A story from before the Try line keeps its question, in the field note.
    const note = within(screen.getByRole("region", { name: "Field note" }));
    expect(note.getByText(STORY.lesson)).toBeTruthy();
    expect(note.getByRole("heading", { level: 3, name: "Ask your team:" })).toBeTruthy();
    expect(note.getByText(STORY.squadQuestion)).toBeTruthy();
    expect(note.queryByRole("heading", { name: "Try this week" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "The lesson" })).toBeNull();
    expect(screen.queryByText(/Read the full story/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Thank someone for this habit/ })).toBeNull();
    expect(screen.getByText(/private property of this website/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Read the licence" }).getAttribute("href")).toBe(
      "/comics/license"
    );
    // A weekly story counts its reading too, and says so.
    expect(screen.getByText(/anonymous counts: that you arrived/)).toBeTruthy();
    expect(screen.queryByText(/one anonymous count when you arrive/)).toBeNull();
  });

  it("turns the weekly comic into a 3/7/5-minute discussion followed by an optional decision", async () => {
    render(await ComicStoryPage(params(30)));
    const exercise = within(screen.getByRole("region", { name: "15-minute team exercise" }));
    expect(exercise.getByRole("heading")).toHaveAttribute("id", "team-exercise");
    expect(exercise.getByText(STORY.title)).toBeTruthy();
    expect(exercise.getAllByRole("term").map((node) => node.textContent)).toEqual([
      "3 min",
      "7 min",
      "5 min",
    ]);
    expect(exercise.getByText(/new teammate/)).toBeTruthy();
    expect(exercise.getByText("New ADR")).toBeTruthy();
    expect(exercise.getByRole("link", { name: /comic licence/ })).toHaveAttribute(
      "href",
      "/comics/license"
    );
    expect(exercise.getByRole("link", { name: /Volume 2/ })).toHaveAttribute(
      "href",
      "https://amrelharony.com/books#team-exercise"
    );
    expect(exercise.getByRole("link", { name: /Decision Log/ })).toHaveAttribute(
      "href",
      "/decision-log?exercise=weekly&ep=30&theme=T08"
    );
    expect(exercise.queryByRole("button")).toBeNull();
  });

  it("matches each theme with a separate question and example and never repeats the Decision Log link", async () => {
    const questions = new Set();
    const examples = new Set();
    for (const code of Object.keys(THEME_LABELS)) {
      h.story = { ...STORY, themes: ["unknown", code] };
      const { container, unmount } = render(await ComicStoryPage(params(30)));
      const exercise = within(screen.getByRole("region", { name: "15-minute team exercise" }));
      questions.add(exercise.getAllByRole("definition")[1].textContent);
      examples.add(exercise.getByText("Example decision").nextElementSibling?.textContent);
      const links = container.querySelectorAll('a[href^="/decision-log"]');
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", `/decision-log?exercise=weekly&ep=30&theme=${code}`);
      unmount();
    }
    expect(questions.size).toBe(Object.keys(THEME_LABELS).length);
    expect(examples.size).toBe(questions.size);
  });

  it("keeps the weekly exercise off printed posters and unreleased stories", async () => {
    h.story = null;
    for (const ep of [12, 31]) {
      const { unmount } = render(await ComicStoryPage(params(ep)));
      expect(document.getElementById("team-exercise")).toBeNull();
      unmount();
    }
  });

  it("puts a heart with the readers' count under the panels", async () => {
    h.totals = { ...h.totals, loves: 24 };
    render(await ComicStoryPage(params(30)));
    const heart = screen.getByRole("button", { name: "Love this" });
    expect(heart.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("24 readers love this")).toBeTruthy();
  });

  it("reads top to bottom in one column: strip, note, heart and share, Seen, team, buttons, rights", async () => {
    render(await ComicStoryPage(params(30)));
    const order = [
      screen.getByRole("region", { name: "Comic panels" }),
      screen.getByRole("region", { name: "Field note" }),
      screen.getByRole("button", { name: "Love this" }),
      screen.getByRole("button", { name: "Share a link" }),
      screen.getByRole("region", { name: "Seen this at work?" }),
      screen.getByRole("region", { name: "Take it to your team" }),
      screen.getByRole("navigation", { name: "Stories" }),
      screen.getByText(/private property of this website/),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
        `${i - 1} before ${i}`
      ).toBeTruthy();
    }
    // The strip's width, centred, for the words as well as the art.
    const column = order[0].parentElement!;
    expect(column.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["mx-auto", "w-full", "max-w-[48rem]"])
    );
    for (const el of order) expect(column.contains(el)).toBe(true);
    // Share sits right after the heart, before the count line that changes after mount.
    expect(order[2].nextElementSibling).toBe(order[3]);
    expect(order[3].nextElementSibling?.textContent).toMatch(/love this/);
    // Seen this at work is a heading and a row of its own, not another card.
    expect(Array.from(order[4].children).map((el) => el.tagName)).toEqual(["H2", "DIV"]);
  });

  it("counts a read once the field note's end has been seen", async () => {
    render(await ComicStoryPage(params(30)));
    const note = screen.getByRole("region", { name: "Field note" });
    const end = document.querySelector("[data-story-end]");
    expect(end).toBeTruthy();
    // After the note's card, outside its spacing.
    expect(end!.parentElement).toBe(note);
    expect(note.lastElementChild).toBe(end);
  });

  it("pays a weekly edition's read under its own id, not its number", async () => {
    await useVDnaStore.persist.rehydrate();
    useVDnaStore.setState({ onceKeys: [] });
    h.story = EDITION;
    const browser = stubIdleAndView();
    render(await ComicStoryPage(params(31)));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      browser.seen(document.querySelector("[data-story-end]")!);
      act(() => vi.advanceTimersByTime(READ_DWELL_MS));
    } finally {
      vi.useRealTimers();
    }
    expect(useVDnaStore.getState().onceKeys).toContain("story:AAW-004");
    expect(useVDnaStore.getState().onceKeys).not.toContain("story:31");
  });

  it("still offers Share for a story whose art is missing, but no heart and no read", async () => {
    h.story = { ...STORY, panels: [] };
    render(await ComicStoryPage(params(30)));
    expect(screen.getByRole("button", { name: "Share a link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Love this" })).toBeNull();
    expect(document.querySelector("[data-story-end]")).toBeNull();
    expect(screen.getByRole("region", { name: "Field note" })).toBeTruthy();
  });

  it("names the licence and credit in structured data, using the small files", async () => {
    render(await ComicStoryPage(params(30)));
    const script = document.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(script!.innerHTML);
    expect(data["@type"]).toBe("ComicStory");
    expect(data["@id"]).toBe("https://agile.amrelharony.com/comics?ep=30#story");
    expect(data.isPartOf["@id"]).toBe("https://agile.amrelharony.com/comics#collection");
    expect(screen.getByRole("link", { name: "Agile at Work, Volume 1" })).toHaveAttribute(
      "href",
      "/book"
    );
    expect(data.author["@id"]).toBe("https://amrelharony.com/#person");
    expect(data.url).toBe("https://agile.amrelharony.com/comics?ep=30");
    expect(data.image).toHaveLength(2);
    expect(data.image[0]).toMatchObject({
      "@type": "ImageObject",
      license: "https://agile.amrelharony.com/comics/license",
      acquireLicensePage: "https://agile.amrelharony.com/comics/license",
      creditText: "Amr Elharony",
      copyrightNotice: "© Amr Elharony",
    });
    expect(script!.innerHTML).not.toContain("1536.webp");
  });

  it("keeps draft edit dates out of the public ComicStory metadata", async () => {
    const releaseAt = "2026-12-20T07:00:00+00:00";
    h.story = { ...STORY, releaseAt, updatedAt: "2026-11-10T20:02:19.512958+00:00" };
    render(await ComicStoryPage(params(30)));
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(script!.innerHTML)).toMatchObject({
      datePublished: releaseAt,
      dateModified: releaseAt,
    });
  });

  it("describes the story in structured data by its field note's first sentence", async () => {
    h.story = { ...EDITION, lesson: "Name one owner.  The rest of the note stays on the page." };
    render(await ComicStoryPage(params(31)));
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(script!.innerHTML).description).toBe("Name one owner.");
  });

  it("leaves the description out of structured data when there's no note", async () => {
    h.story = { ...STORY, lesson: "  " };
    render(await ComicStoryPage(params(30)));
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(script!.innerHTML)).not.toHaveProperty("description");
  });

  it("can't be broken out of by a title", async () => {
    h.story = { ...STORY, title: "</script><script>alert(1)</script>" };
    render(await ComicStoryPage(params(30)));
    expect(document.querySelector('script[type="application/ld+json"]')!.innerHTML).not.toContain(
      "</script>"
    );
  });

  it("is indexable at its public address, and only a weekly story is", async () => {
    const meta = await storyMetadata(params(30));
    expect(meta.robots).toBeUndefined();
    expect(meta.alternates?.canonical).toBe("/comics?ep=30");
    expect(meta.other).toEqual({ robots: "noai, noimageai" });
    expect(meta.openGraph?.images).toEqual([
      "https://ref.supabase.co/storage/v1/object/public/comic-panels/stories/30/share.jpg",
    ]);
  });

  it("is described by the field note's first sentence, in what a search result shows", async () => {
    h.story = { ...STORY, lesson: "Write it down before you leave. Then go." };
    expect((await storyMetadata(params(30))).description).toBe("Write it down before you leave.");

    // A long note: its first sentence alone runs past 160, so it's cut on a word.
    const first = `Write it down ${"before you leave ".repeat(14)}today.`;
    h.story = { ...STORY, lesson: `${first} ${"Then go. ".repeat(10)}`.slice(0, 300) };
    expect(h.story.lesson).toHaveLength(300);
    const meta = await storyMetadata(params(30));
    const description = String(meta.description);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toMatch(/…$/);
    expect(first.startsWith(description.slice(0, -1))).toBe(true);
    // The share card says the same.
    expect(meta.openGraph?.description).toBe(description);
    expect(meta.twitter?.description).toBe(description);
  });

  it("falls back to the episode and its author when there's no note", async () => {
    h.story = { ...STORY, lesson: "" };
    expect((await storyMetadata(params(30))).description).toBe("Episode 30, by Amr Elharony");
  });

  it("leaves a book episode's printed lesson as its description", async () => {
    expect((await storyMetadata(params(7))).description).toBe(BOOK_EPISODES[6].lesson);
  });
});

describe("a weekly story's strip, as drawn", () => {
  beforeEach(() => {
    h.story = EDITION;
    h.released = [30, 31, 33];
  });

  const region = () => screen.getByRole("region", { name: "Comic panels" });
  const classesOf = (el: Element) => el.className.split(/\s+/);

  it("frames four near-square panels as one 2 x 2, capped to fit a laptop's screen", async () => {
    render(await ComicStoryPage(params(31)));
    const list = region().querySelector("ol")!;
    // Row by row, so the panels read 1 2 / 3 4 as drawn.
    expect(classesOf(list)).toEqual(
      expect.arrayContaining(["panel", "grid", "gap-2", "bg-white", "p-2", "sm:grid-cols-2"])
    );
    // One frame round the lot, and none round each panel; nothing clips a focus ring.
    expect(classesOf(list)).not.toContain("overflow-hidden");
    const buttons = within(region()).getAllByRole("button", { name: /^Open panel \d of 4/ });
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(classesOf(button)).not.toContain("panel");
    // The cap is the strip's own shape, so the whole 2 x 2 fits under the header.
    expect(classesOf(region())).toEqual(
      expect.arrayContaining([
        "mx-auto",
        "max-w-[48rem]",
        "md-fine:max-w-[min(48rem,calc((100svh-var(--header-h,56px)-1.5rem)*var(--strip-ratio,1)))]",
      ])
    );
    expect(region().style.getPropertyValue("--strip-ratio")).toBe("0.996");
  });

  it("loads all four with the page, only the first at high priority, each at its real size", async () => {
    render(await ComicStoryPage(params(31)));
    const pictures = within(region()).getAllByRole("img");
    expect(pictures.map((img) => img.getAttribute("loading"))).toEqual([
      "eager",
      "eager",
      "eager",
      "eager",
    ]);
    expect(pictures.map((img) => img.getAttribute("fetchpriority"))).toEqual([
      "high",
      null,
      null,
      null,
    ]);
    expect(pictures.map((img) => [img.getAttribute("width"), img.getAttribute("height")])).toEqual(
      EDITION.panels.map((p) => [String(p.width), String(p.height)])
    );
    expect(pictures.every((img) => !img.hasAttribute("srcset") && !img.hasAttribute("sizes"))).toBe(
      true
    );
    expect(pictures.every((img) => img.className === "h-auto w-full")).toBe(true);
  });

  it("lays two panels out as a pair in the frame", async () => {
    h.story = { ...STORY, ep: 31 };
    render(await ComicStoryPage(params(31)));
    expect(classesOf(region().querySelector("ol")!)).toEqual(
      expect.arrayContaining(["panel", "bg-white", "sm:grid-cols-2"])
    );
    expect(region().style.getPropertyValue("--strip-ratio")).toBe("3.000");
  });

  it("shows one wide panel on its own, and its overlay still fills an upright phone", async () => {
    h.story = { ...EDITION, panels: [editionPanel(1, 1672, 941)] };
    render(await ComicStoryPage(params(31)));
    expect(region().querySelector("ol")!.className).toBe("grid list-none");
    expect(region().style.getPropertyValue("--strip-ratio")).toBe("1.777");
    const button = within(region()).getByRole("button", { name: "Open panel 1 of 1 full screen" });
    expect(classesOf(button)).toContain("panel");

    fireEvent.click(button);
    const img = within(screen.getByRole("dialog")).getByRole("img");
    expect(classesOf(img)).toEqual(
      expect.arrayContaining([
        "max-sm:portrait:h-full",
        "max-sm:portrait:max-w-none",
        "max-sm:portrait:shrink-0",
      ])
    );
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("keeps today's grid, uncapped, for an older story's four 3:2 panels", async () => {
    h.story = {
      ...STORY,
      ep: 31,
      panels: [1, 2, 3, 4].map((n) => ({
        ...STORY.panels[0],
        pathFull: `stories/31/${n}-1536.webp`,
        pathSmall: `stories/31/${n}-768.webp`,
        alt: `Old panel ${n}.`,
      })),
    };
    render(await ComicStoryPage(params(31)));
    expect(region().className).toBe("space-y-3");
    expect(region().hasAttribute("style")).toBe(false);
    expect(region().querySelector("ol")!.className).toBe("grid list-none gap-3 sm:grid-cols-2");
    const pictures = within(region()).getAllByRole("img");
    expect(pictures.map((img) => img.getAttribute("loading"))).toEqual([
      "eager",
      "lazy",
      "lazy",
      "lazy",
    ]);
  });

  it("fits a square panel to the screen full screen, from the file the page already has", async () => {
    render(await ComicStoryPage(params(31)));
    const inPage = screen.getByAltText("Edition panel 1.").getAttribute("src");
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 4 full screen" }));
    const img = within(screen.getByRole("dialog")).getByRole("img");
    expect(img.getAttribute("src")).toBe(inPage);
    const classes = classesOf(img);
    // No panning: filling the height would only blow a 620 px file up.
    for (const pan of [
      "max-sm:portrait:h-full",
      "max-sm:portrait:max-w-none",
      "max-sm:portrait:shrink-0",
    ]) {
      expect(classes).not.toContain(pan);
    }
    expect(classes).toEqual(
      expect.arrayContaining(["m-auto", "max-h-full", "max-w-full", "object-contain"])
    );
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("swipes straight on from a fitted panel", async () => {
    render(await ComicStoryPage(params(31)));
    fireEvent.click(screen.getByRole("button", { name: "Open panel 1 of 4 full screen" }));
    const dialog = screen.getByRole("dialog");
    const scroller = within(dialog).getByRole("img").parentElement!;
    // Fitted, so nothing to pan: both edges are open at once.
    Object.defineProperty(scroller, "scrollWidth", { configurable: true, value: 360 });
    Object.defineProperty(scroller, "clientWidth", { configurable: true, value: 360 });
    fireEvent.touchStart(scroller, { touches: [{ clientX: 300, clientY: 300 }] });
    fireEvent.touchEnd(scroller, { touches: [], changedTouches: [{ clientX: 100, clientY: 300 }] });
    expect(within(dialog).getByRole("img").getAttribute("alt")).toBe("Edition panel 2.");
    fireEvent.keyDown(document, { key: "Escape" });
  });
});

describe("a story's own tool", () => {
  beforeEach(() => {
    h.story = STORY;
    h.released = [30];
  });

  it("links the story's own tool over its theme's, and shows no quiz", async () => {
    h.extras = { tryTool: "retro-actions" };
    render(await ComicStoryPage(params(30)));
    expect(h.extrasCalls).toEqual([30]);
    expect(screen.queryByRole("heading", { name: "A quick quiz" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Check my answers" })).toBeNull();
    const team = screen.getByRole("region", { name: "Take it to your team" });
    expect(within(team).getByRole("link", { name: "Retro Actions" })).toHaveAttribute(
      "href",
      "/retro-actions"
    );
    // A story from before the Try line sends its question to the retro.
    expect(within(team).getByRole("button", { name: "Discuss in your retro" })).toBeTruthy();
  });

  it("reads no extras for a book episode that has no story yet", async () => {
    h.story = null;
    render(await ComicStoryPage(params(12)));
    expect(h.extrasCalls).toEqual([]);
  });
});

describe("Seen this at work and Try this week", () => {
  type Call = { url: string; init?: RequestInit };
  let calls: Call[];
  let reply: { counts: number[]; shares: number[] | null };

  beforeEach(() => {
    h.story = { ...STORY, tryAction: "Ask who else keeps notes only on paper." };
    h.released = [30];
    calls = [];
    reply = { counts: [1, 0, 0], shares: null };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (String(url).startsWith("/api/comics/taps")) return Response.json(reply);
        return new Response(null, { status: 204 });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const taps = (method: string) =>
    calls.filter(
      (c) => c.url.startsWith("/api/comics/taps") && (c.init?.method ?? "GET") === method
    );

  it("shows every panel, its description and its transcript from the first render: no guess", async () => {
    render(await ComicStoryPage(params(30)));
    for (const panel of STORY.panels) {
      expect(screen.getByAltText(panel.alt)).toBeTruthy();
      expect(screen.getByText(panel.alt).closest("figcaption")).toBeTruthy();
    }
    expect(screen.getByText("I thought you had them.").closest("figcaption")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Open panel \d of 2 full screen/ })).toHaveLength(
      2
    );
    expect(screen.queryByRole("img", { name: /hidden until you guess/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Just show me" })).toBeNull();
    expect(document.querySelector(".guess-cover")).toBeNull();
    expect(document.querySelector("noscript")).toBeNull();
    expect(calls.filter((c) => c.url.includes("kind=guess"))).toEqual([]);
  });

  it("asks once whether the reader has seen this at work, then says how many have", async () => {
    reply = { counts: [21, 4], shares: [84, 16] };
    render(await ComicStoryPage(params(30)));
    const seen = screen.getByRole("region", { name: "Seen this at work?" });
    await act(async () => {
      fireEvent.click(within(seen).getByRole("button", { name: "Yes, I've seen this" }));
    });
    expect(within(seen).queryByRole("button")).toBeNull();
    expect(within(seen).getByRole("status")).toHaveTextContent(
      "Thanks. 84% of readers have seen this at work."
    );
    expect(document.activeElement).toBe(within(seen).getByRole("status"));
    expect(JSON.parse(String(taps("POST")[0].init?.body))).toEqual({
      ep: 30,
      kind: "seen",
      choice: 0,
    });
  });

  it("puts Try this week in the field note, once, and the retro button under the team", async () => {
    render(await ComicStoryPage(params(30)));
    const note = within(screen.getByRole("region", { name: "Field note" }));
    expect(note.getByRole("heading", { level: 2, name: "Field note" })).toBeTruthy();
    expect(note.getByText(STORY.lesson)).toBeTruthy();
    expect(note.getByRole("heading", { level: 3, name: "Try this week" })).toBeTruthy();
    expect(note.getByText("Ask who else keeps notes only on paper.")).toBeTruthy();
    // The Try line takes the question's place.
    expect(note.queryByText("Ask your team:")).toBeNull();
    expect(screen.queryByText(STORY.squadQuestion)).toBeNull();
    expect(screen.getAllByText("Ask who else keeps notes only on paper.")).toHaveLength(1);
    const team = within(screen.getByRole("region", { name: "Take it to your team" }));
    expect(team.queryByRole("heading", { name: /Try it this week/ })).toBeNull();
    expect(team.getByRole("button", { name: "Discuss in your retro" })).toBeTruthy();
  });

  it("sends a story with neither a Try line nor a question no retro card", async () => {
    h.story = { ...STORY, tryAction: null, squadQuestion: "" };
    const { unmount } = render(await ComicStoryPage(params(30)));
    expect(screen.queryByRole("button", { name: "Discuss in your retro" })).toBeNull();
    // Never an empty heading in the note either.
    const note = within(screen.getByRole("region", { name: "Field note" }));
    expect(note.queryByText("Ask your team:")).toBeNull();
    expect(note.queryByRole("heading", { level: 3 })).toBeNull();
    // Its theme's tool is still there to take.
    expect(screen.getByRole("region", { name: "Take it to your team" })).toBeTruthy();
    unmount();

    // With no tool either, there's nothing to take.
    h.story = { ...STORY, tryAction: null, squadQuestion: "", themes: [] };
    render(await ComicStoryPage(params(30)));
    expect(screen.queryByRole("region", { name: "Take it to your team" })).toBeNull();
    expect(screen.getByText(/What would you have done differently/)).toBeTruthy();
  });

  describe("and Amr", () => {
    const queue = () => useMascotStore.getState().reactionQueue;
    beforeEach(() => useMascotStore.setState({ ready: true, reactionQueue: [] }));
    afterEach(() => useMascotStore.setState({ ready: false, reactionQueue: [] }));

    it("plays nothing for a Seen answer this browser didn't keep, and the love after still plays", async () => {
      // The browser can't keep the answer: nothing plays.
      const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });
      try {
        const { unmount } = render(await ComicStoryPage(params(30)));
        const seen = screen.getByRole("region", { name: "Seen this at work?" });
        await act(async () => {
          fireEvent.click(within(seen).getByRole("button", { name: "Yes, I've seen this" }));
        });
        expect(queue()).toEqual([]);
        unmount();
      } finally {
        setItem.mockRestore();
      }

      // Another tab answered after this page loaded: this answer isn't the first.
      render(await ComicStoryPage(params(30)));
      localStorage.setItem(
        "agile-toolkit:comics:reading",
        JSON.stringify({ read: {}, sent: {}, asked: {}, seen: { 30: 1 } })
      );
      const seen = screen.getByRole("region", { name: "Seen this at work?" });
      await act(async () => {
        fireEvent.click(within(seen).getByRole("button", { name: "Yes, I've seen this" }));
      });
      expect(queue()).toEqual([]);
      // Neither spent the visit's once: the love that follows plays it.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Love this" }));
      });
      expect(queue()).toEqual([`scene:${EVENT_SCENES.feedback}`]);
    });

    it("holds his feedback card at the slot for the visit's first Seen answer or love", async () => {
      const { unmount } = render(await ComicStoryPage(params(30)));
      const seen = screen.getByRole("region", { name: "Seen this at work?" });
      await act(async () => {
        fireEvent.click(within(seen).getByRole("button", { name: "Yes, I've seen this" }));
      });
      expect(queue()).toEqual([`scene:${EVENT_SCENES.feedback}`]);
      // The love that follows is the same visit's feedback: once between them.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Love this" }));
      });
      expect(queue()).toHaveLength(1);
      unmount();

      // The next visit: taking the love back plays nothing, giving it again does.
      useMascotStore.setState({ reactionQueue: [] });
      await act(async () => {
        render(await ComicStoryPage(params(30)));
      });
      const heart = screen.getByRole("button", { name: "Love this" });
      expect(heart.getAttribute("aria-pressed")).toBe("true");
      await act(async () => {
        fireEvent.click(heart);
      });
      expect(queue()).toEqual([]);
      await act(async () => {
        fireEvent.click(heart);
      });
      expect(queue()).toEqual([`scene:${EVENT_SCENES.feedback}`]);
    });
  });
});

describe("static generation", () => {
  it("prerenders every book episode, so an outage can't lose a printed link", async () => {
    h.summaries = [summary(28, "Newer"), summary(27, "Older")];
    const eps = (await storyParams()).map((p) => Number(p.n));
    expect(eps).toEqual([...BOOK_EPISODES.map((e) => e.ep), 28, 27]);
  });

  it("prerenders only the newest 52 weekly stories; the rest render when first asked for", async () => {
    // Newest first, as listReleasedWeekly answers: 1626 down to 27.
    h.summaries = Array.from({ length: 1600 }, (_, i) => summary(1626 - i, `Story ${1626 - i}`));
    const eps = (await storyParams()).map((p) => Number(p.n));
    expect(eps).toHaveLength(26 + 52);
    expect(eps.slice(26)).toEqual(Array.from({ length: 52 }, (_, i) => 1626 - i));
    expect(h.weeklyLimits).toEqual([52]);
    expect(storyPage.dynamicParams).not.toBe(false);
  });

  it("falls back to the book alone if the weekly list fails", async () => {
    h.listThrows = true;
    expect(await storyParams()).toHaveLength(26);
  });

  it("asks scrapers to leave the gallery and licence pages alone too", () => {
    expect(galleryMetadata.other).toEqual({ robots: "noai, noimageai" });
    expect(licenseMetadata.other).toEqual({ robots: "noai, noimageai" });
  });
});

describe("the gallery", () => {
  beforeEach(() => {
    // Radix Select leans on layout APIs jsdom doesn't have.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.scrollIntoView ??= () => {};
    h.summaries = [
      summary(30, "Newest story", { themes: ["T01"], castNames: ["Amr"] }),
      summary(29, "Handover story", { themes: ["T08"], castNames: ["Dina"] }),
      summary(28, "Forecast story", { themes: ["T03"], castNames: ["Amr", "Dina"] }),
    ];
  });

  it("credits Amr and links only released weekly stories at their public addresses", async () => {
    render(await ComicsPage());
    const script = document.querySelector('script[type="application/ld+json"]');
    const collection = JSON.parse(script!.textContent!);
    const url = "https://agile.amrelharony.com/comics";
    expect(collection).toMatchObject({
      "@type": "CollectionPage",
      "@id": `${url}#collection`,
      url,
      author: { "@id": "https://amrelharony.com/#person", name: "Amr Elharony" },
      isPartOf: { "@id": "https://agile.amrelharony.com/#website" },
    });
    expect(collection.hasPart).toEqual(
      h.summaries.map(({ ep, title }) => ({
        "@type": "ComicStory",
        "@id": `${url}?ep=${ep}#story`,
        name: title,
        url: `${url}?ep=${ep}`,
      }))
    );
  });

  it("leads with this week's story and lists the rest newest first", async () => {
    render(await ComicsPage());
    expect(screen.getByRole("heading", { level: 2, name: "Newest story" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Read this story/ }).getAttribute("href")).toBe(
      "/comics?ep=30"
    );
    expect(screen.getByRole("link", { name: /15-minute team exercise/ })).toHaveAttribute(
      "href",
      "/comics?ep=30#team-exercise"
    );
    const weekly = screen.getByRole("region", { name: "Weekly stories" });
    const cards = within(weekly)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(cards[0]).toContain("Handover story");
    expect(cards[1]).toContain("Forecast story");
    expect(cards).toHaveLength(2);
  });

  it("shows readers' favourites once a story has five loves", async () => {
    h.totalsMap = new Map([
      [29, { loves: 12 }],
      [28, { loves: 3 }],
    ]);
    render(await ComicsPage());
    const favourites = screen.getByRole("region", { name: "Readers' favourites" });
    const cards = within(favourites).getAllByRole("listitem");
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain("Handover story");
    expect(cards[0].textContent).toContain("Loved by 12 readers");
  });

  it("leaves favourites out until a story has enough loves", async () => {
    h.totalsMap = new Map([[29, { loves: 4 }]]);
    render(await ComicsPage());
    expect(screen.queryByRole("region", { name: "Readers' favourites" })).toBeNull();
  });

  it("opens on this week's cover at high priority and loads the other cards lazily, all small", async () => {
    h.totalsMap = new Map([[29, { loves: 12 }]]);
    render(await ComicsPage());
    // The book intro's cover is its own test's business (intro-book).
    const art = Array.from(document.querySelectorAll("img")).filter(
      (img) => !img.closest("[data-intro-overlay]")
    );
    const thisWeek = within(screen.getByRole("region", { name: "Newest story" })).getByRole(
      "presentation"
    );
    const bookIndex = screen.getByRole("region", { name: "The 26 episodes in the book" });
    const cards = art.filter((img) => img !== thisWeek && !bookIndex.contains(img));
    expect(thisWeek.getAttribute("loading")).toBe("eager");
    expect(thisWeek.getAttribute("fetchpriority")).toBe("high");
    expect(thisWeek.getAttribute("src")).toContain("-768.webp");
    // Readers' favourites and the weekly list.
    expect(cards.length).toBe(3);
    for (const img of cards) {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.hasAttribute("fetchpriority")).toBe(false);
      expect(img.getAttribute("src")).toContain("-768.webp");
    }
    // And the book's 26 posters, small and lazy too.
    const book = art.filter((img) => bookIndex.contains(img));
    expect(book.length).toBe(26);
    for (const img of book) {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.hasAttribute("fetchpriority")).toBe(false);
      expect(img.getAttribute("src")).toMatch(/\/posters\/ep-\d{2}\.p1\.[0-9a-f]{10}\.768\.webp$/);
    }
  });

  it("frames this week's story and every story card in the cover's shape, the book's posters in their own", async () => {
    h.totalsMap = new Map([[29, { loves: 12 }]]);
    render(await ComicsPage());
    const framed = (img: HTMLImageElement) =>
      img.className.split(/\s+/).includes("aspect-[1200/630]") &&
      img.className.split(/\s+/).includes("object-cover");
    const art = Array.from(document.querySelectorAll("img")).filter(
      (img) => !img.closest("[data-intro-overlay]")
    );
    const thisWeekRegion = screen.getByRole("region", { name: "Newest story" });
    const thisWeek = within(thisWeekRegion).getByRole("presentation") as HTMLImageElement;
    const bookIndex = screen.getByRole("region", { name: "The 26 episodes in the book" });
    expect(framed(thisWeek)).toBe(true);
    // Readers' favourites and the weekly list: this fixture's 3:2 first panels, cropped.
    const cards = art.filter((img) => img !== thisWeek && !bookIndex.contains(img));
    expect(cards.length).toBe(3);
    for (const img of cards) expect(framed(img)).toBe(true);
    const book = art.filter((img) => bookIndex.contains(img));
    expect(book.length).toBe(26);
    for (const img of book) expect(img.className).not.toMatch(/aspect-|object-cover/);
    // A 768 x 403 cover fills that frame, cropped by under a pixel.
    expect(Math.abs((COVER_HEIGHT * 1200) / 630 - COVER_WIDTH)).toBeLessThan(1);
    // And a long lesson stops at three lines, as on the cards.
    expect(
      within(thisWeekRegion).getByText("Lesson of Newest story").className.split(/\s+/)
    ).toContain("line-clamp-3");
  });

  it.each([
    ["Theme", "Capability, onboarding and knowledge resilience", ["Handover story"]],
    ["Character", "Dina", ["Handover story", "Forecast story"]],
  ])("filters by %s", async (label, option, expected) => {
    render(await ComicsPage());
    const trigger = screen.getByRole("combobox", { name: label });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("option", { name: option }));
    const weekly = screen.getByRole("region", { name: "Weekly stories" });
    const cards = within(weekly)
      .getAllByRole("listitem")
      .map((li) => li.querySelector("h3")?.textContent);
    expect(cards).toEqual(expected);
  });

  it("says when nothing matches and offers a way back", async () => {
    h.summaries = [
      summary(30, "One", { themes: ["T01"], castNames: ["Amr"] }),
      summary(29, "Two", { themes: ["T08"], castNames: ["Dina"] }),
    ];
    render(await ComicsPage());
    for (const [label, option] of [
      ["Theme", "Shared language and direct understanding"],
      ["Character", "Dina"],
    ]) {
      const trigger = screen.getByRole("combobox", { name: label });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
      fireEvent.click(await screen.findByRole("option", { name: option }));
    }
    expect(screen.getByText("No stories match these filters.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByText("No stories match these filters.")).toBeNull();
  });

  it("discloses the anonymous count", async () => {
    render(await ComicsPage());
    expect(screen.getByText(/one anonymous count when you arrive/)).toBeTruthy();
  });

  it("gives About the book a touch-sized target", async () => {
    render(await ComicsPage());
    const classes = screen.getByRole("link", { name: "About the book" }).className.split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining(["inline-flex", "items-center", "pointer-coarse:min-h-11"])
    );
  });

  it("shows visitors no portal link, in a row that already holds its space", async () => {
    render(await ComicsPage());
    expect(screen.queryByRole("link", { name: "Comics portal" })).toBeNull();
    const row = screen.getByRole("link", { name: /Read this story/ }).parentElement!;
    expect(row.className.split(/\s+/)).toContain("pointer-coarse:min-h-11");
  });

  it("puts the owner's portal link beside this week's story, touch-sized, moving nothing", async () => {
    h.owner = true;
    render(await ComicsPage());
    const portal = screen.getByRole("link", { name: "Comics portal" });
    expect(portal.getAttribute("href")).toBe("/settings/comics");
    expect(portal.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["inline-flex", "items-center", "pointer-coarse:min-h-11"])
    );
    // Not a line of its own above the story, which pushed the page down as it appeared.
    const read = screen.getByRole("link", { name: /Read this story/ });
    expect(portal.parentElement).toBe(read.parentElement);
    // Nor a second line where the row is narrow: the row never wraps, and the
    // link gives way, cut short, while the story's button keeps its size.
    expect(read.parentElement!.className.split(/\s+/)).toContain("flex-nowrap");
    expect(read.className.split(/\s+/)).toContain("shrink-0");
    expect(portal.className.split(/\s+/)).toContain("min-w-0");
    expect(within(portal).getByText("Comics portal").className.split(/\s+/)).toContain("truncate");
  });

  describe("with more stories than one page holds", () => {
    beforeEach(() => {
      // Episodes 56 down to 27; every one but the last four has Dina in it.
      h.summaries = Array.from({ length: 30 }, (_, i) =>
        summary(56 - i, `Story ${56 - i}`, { castNames: i < 26 ? ["Amr", "Dina"] : ["Amr"] })
      );
    });

    const cardTitles = () =>
      within(screen.getByRole("region", { name: "Weekly stories" }))
        .getAllByRole("listitem")
        .map((li) => li.querySelector("h3")?.textContent);

    it("lists 24 cards, then shows the rest and moves focus to the first new one", async () => {
      render(await ComicsPage());
      // The newest is on show above the list, so the list holds 29.
      expect(cardTitles()).toEqual(Array.from({ length: 24 }, (_, i) => `Story ${55 - i}`));
      const more = screen.getByRole("button", { name: "Show more stories" });
      expect(more).toHaveAccessibleDescription("5 more");
      const links = document.querySelectorAll("details a[href^='/comics?ep=']");
      expect(Array.from(links, (link) => link.getAttribute("href"))).toEqual(
        [31, 30, 29, 28, 27].map((ep) => "/comics?ep=" + ep)
      );

      fireEvent.click(more);
      const titles = cardTitles();
      expect(titles).toHaveLength(29);
      expect(titles[titles.length - 1]).toBe("Story 27");
      const weekly = screen.getByRole("region", { name: "Weekly stories" });
      const twentyFifth = within(weekly).getAllByRole("listitem")[24];
      expect(document.activeElement).toBe(within(twentyFifth).getByRole("link"));
      expect(twentyFifth.textContent).toContain("Story 31");
      // All on show: nothing more to offer.
      expect(screen.queryByRole("button", { name: "Show more stories" })).toBeNull();
    });

    it("starts the list again from the top when a filter changes", async () => {
      render(await ComicsPage());
      fireEvent.click(screen.getByRole("button", { name: "Show more stories" }));
      expect(cardTitles()).toHaveLength(29);

      const trigger = screen.getByRole("combobox", { name: "Character" });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
      fireEvent.click(await screen.findByRole("option", { name: "Dina" }));
      // 26 match, the newest among them; 24 on show.
      expect(cardTitles()).toEqual(Array.from({ length: 24 }, (_, i) => `Story ${56 - i}`));
      expect(screen.getByRole("button", { name: "Show more stories" })).toHaveAccessibleDescription(
        "2 more"
      );
      expect(screen.getByText("26 stories")).toBeTruthy();
    });
  });
});

describe("the licence page", () => {
  it("explains the difference in plain language", () => {
    render(<ComicLicensePage />);
    expect(screen.getByText("Individuals")).toBeTruthy();
    expect(screen.getByText(/share the link/)).toBeTruthy();
    expect(screen.getByText(/Intranets, training, slides, newsletters and printed/)).toBeTruthy();
    expect(screen.getByText(/no editing or cropping/)).toBeTruthy();
    expect(screen.getByText(/covers the comic only/)).toBeTruthy();
  });

  it("says under the form what is kept and for how long, and links the privacy page", () => {
    const { container } = render(<ComicLicensePage />);
    const note = container.querySelector<HTMLElement>("[data-privacy-note]")!;
    expect(note.textContent).toBe(
      "We keep what you send so Amr can reply, until you ask us to remove it. We don't keep your IP address. More in What leaves your browser."
    );
    expect(within(note).getByRole("link", { name: "What leaves your browser" })).toHaveAttribute(
      "href",
      "/privacy"
    );
    // Under the form, not inside it.
    const form = container.querySelector("form")!;
    expect(form.contains(note)).toBe(false);
    expect(form.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("validates inline before sending anything", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<ComicLicensePage />);
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Enter your work email.")).toBeTruthy();
    expect(screen.getByLabelText(/Work email/).getAttribute("aria-invalid")).toBe("true");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts the request with the honeypot empty, and clears on success", async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSpy);
    render(<ComicLicensePage />);
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/Your name/, "Sara");
    type(/Company/, "Acme");
    type(/Work email/, "sara@acme.example");
    type(/How would you like/, "Training slides");
    type(/Team size/, "40");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/comics/licence");
    expect(JSON.parse(init.body as string)).toMatchObject({
      name: "Sara",
      company: "Acme",
      email: "sara@acme.example",
      intendedUse: "Training slides",
      teamSize: "40",
      website: "",
    });
    expect(screen.getByRole("status").textContent).toContain("your request is in");
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).value).toBe("");
  });

  it("keeps what was typed if the send fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 503 }))
    );
    render(<ComicLicensePage />);
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/Your name/, "Sara");
    type(/Company/, "Acme");
    type(/Work email/, "sara@acme.example");
    type(/How would you like/, "Training slides");
    type(/Team size/, "40");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    });
    expect(screen.getByText(/couldn't take your request/)).toBeTruthy();
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).value).toBe("Sara");
  });

  it("offers another way through when the inbox is full", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "inbox_full" }, { status: 503 }))
    );
    render(<ComicLicensePage />);
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/Your name/, "Sara");
    type(/Company/, "Acme");
    type(/Work email/, "sara@acme.example");
    type(/How would you like/, "Training slides");
    type(/Team size/, "40");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("inbox is full");
    expect(screen.queryByText(/couldn't take your request/)).toBeNull();
    expect(screen.getByRole("link", { name: "amrelharony.com" }).getAttribute("href")).toBe(
      "https://amrelharony.com"
    );
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).value).toBe("Sara");
  });
});
