/**
 * What the comics and the book draw round the comic's own pictures: every length,
 * count and place in a drawing is the one the words beside it say, and none of it
 * is read out twice.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import BookPage from "@/app/(tools)/book/page";
import { ComicCard } from "@/app/(tools)/comics/components/comic-card";
import { favouritePlace } from "@/app/(tools)/comics/components/comics-gallery";
import { LoveButton } from "@/app/(tools)/comics/components/love-button";
import { PanelOverlay } from "@/app/(tools)/comics/components/panel-overlay";
import { ReaderProgress } from "@/app/(tools)/comics/components/reader-progress";
import { SeenAtWork } from "@/app/(tools)/comics/components/seen-at-work";
import { SUNDAYS, Sundays } from "@/app/(tools)/comics/components/sundays";
import { EXERCISE_PARTS, WeeklyExercise } from "@/app/(tools)/comics/components/weekly-exercise";
import { FlashcardDeck } from "@/app/(tools)/comics/flashcards/flashcard-deck";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";
import { printTheme } from "@/lib/comics/print-themes";
import { READING_KEY } from "@/lib/comics/reading";
import type { Panel, StorySummary, StudyCard } from "@/lib/comics/types";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const all = (selector: string, from: ParentNode = document) =>
  Array.from(from.querySelectorAll<HTMLElement>(selector));
const one = (selector: string, from: ParentNode = document) => {
  const found = all(selector, from);
  expect(found, selector).toHaveLength(1);
  return found[0];
};
const hidden = (el: Element) => el.closest('[aria-hidden="true"]') !== null;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the quarter of an hour", () => {
  it("is ruled to scale: three minutes, seven and five", () => {
    render(<WeeklyExercise ep={60} title="The Unread Handover" themes={[]} logLink={null} />);
    const ruler = one("[data-exercise-ruler]");
    expect(hidden(ruler)).toBe(true);
    const widths = all(".meter-fill", ruler).map((part) => parseFloat(part.style.width));
    expect(widths).toHaveLength(3);
    [3, 7, 5].forEach((minutes, i) => expect(widths[i]).toBeCloseTo((minutes / 15) * 100, 6));
    // A tick a minute, and one to end on.
    expect(all("path", ruler)).toHaveLength(16);
  });

  it("gives each step the minutes the ruler gives it", () => {
    render(<WeeklyExercise ep={60} title="The Unread Handover" themes={[]} logLink={null} />);
    expect(all("dt").map((dt) => dt.textContent)).toEqual(
      EXERCISE_PARTS.map((part) => `${part.minutes} min`)
    );
  });
});

describe("a reader's figures", () => {
  it.each([
    [0, 0],
    [1, 1],
    [5, 5],
    [SUNDAYS, SUNDAYS],
    [57, SUNDAYS],
  ])("%i weeks in a row paint %i Sundays", (weeks, painted) => {
    render(<Sundays weeks={weeks} />);
    expect(one("[data-sundays]").dataset.sundays).toBe(String(painted));
    expect(all("path.ink-fill-accent")).toHaveLength(painted);
  });

  it("draw a head for everyone met and an outline for everyone still to meet", () => {
    localStorage.setItem(
      READING_KEY,
      JSON.stringify({ read: { 29: "2026-11-09T09:00:00.000Z" }, sent: {}, asked: {} })
    );
    const cast = ["Amr", "Dinosaur", "HiPPO", "Retrospective Turtle"];
    const stories = [{ ep: 29, castNames: ["HiPPO", "Amr"], title: "A Different Kind of Help" }];
    render(<ReaderProgress cast={cast} stories={stories} />);
    fireEvent.click(screen.getByText("Cast you've met"));
    const heads = one("[data-tally]");
    expect(heads.dataset.tally).toBe("2/4");
    expect(hidden(heads)).toBe(true);
  });
});

describe("Seen this at work?", () => {
  const answered = async (body: object) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body)))
    );
    render(<SeenAtWork ep={60} />);
    expect(all("[data-tally]")).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    });
    return one("[data-tally]").dataset.tally;
  };

  it.each([
    [0, 0],
    [3, 1],
    [44, 4],
    [68, 7],
    [98, 9],
    [100, 10],
  ])("%i%% of readers fill %i heads in ten", async (share, heads) => {
    expect(await answered({ counts: [share, 100 - share], shares: [share, 100 - share] })).toBe(
      `${heads}/10`
    );
    expect(screen.getByRole("status")).toHaveTextContent(`${share}% of readers`);
  });

  it("fills none before there is a share to show", async () => {
    expect(await answered({ counts: [3, 1], shares: null })).toBe("0/10");
    expect(screen.getByRole("status")).toHaveTextContent("(4 so far)");
  });
});

describe("Love this", () => {
  it("opens as an outline and is full once given, high contrast included", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ loves: 25, readers: 4 })))
    );
    render(<LoveButton ep={60} initialLoves={24} />);
    const button = screen.getByRole("button", { name: "Love this" });
    expect(all(".ink-fill", button)).toHaveLength(0);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(one(".ink-fill", button)).toHaveClass("ink-fill-danger");
    // The kit takes paint out of high contrast; the heart asks for its own back.
    expect(one("svg", button)).toHaveClass("[.hc_&_.ink-fill]:inline");
  });
});

describe("a story's card", () => {
  const story = (more: Partial<StorySummary> = {}): StorySummary => ({
    ep: 60,
    title: "The Unread Handover",
    lesson: "Hand work over in words the next person can act on.",
    castNames: [],
    themes: [],
    sourceId: null,
    cover: null,
    releaseAt: "2026-12-06T07:00:00.000Z",
    updatedAt: "2026-12-06T07:00:00.000Z",
    ...more,
  });

  it("has a blank panel only where it has no picture", () => {
    const { rerender } = render(<ComicCard story={story()} />);
    expect(hidden(one("[data-blank-panel] svg"))).toBe(true);
    rerender(
      <ComicCard story={story({ cover: { pathSmall: "a.webp", width: 768, height: 403 } })} />
    );
    expect(all("[data-blank-panel]")).toHaveLength(0);
    expect(all("img")).toHaveLength(1);
  });

  it("wears a medal only for a place among the first three", () => {
    const { rerender } = render(<ComicCard story={story()} place={2} />);
    expect(one("[data-medal]").dataset.medal).toBe("2");
    rerender(<ComicCard story={story()} />);
    expect(all("[data-medal]")).toHaveLength(0);
  });

  it("shares a place between stories loved alike", () => {
    const loves = [{ loves: 24 }, { loves: 12 }, { loves: 12 }, { loves: 9 }];
    expect(loves.map((s) => favouritePlace(s.loves, loves))).toEqual([1, 2, 2, undefined]);
    const tied = Array.from({ length: 4 }, () => ({ loves: 3 }));
    expect(tied.map((s) => favouritePlace(s.loves, tied))).toEqual([1, 1, 1, 1]);
  });
});

describe("the flashcards", () => {
  const CARDS: StudyCard[] = [1, 2, 60].map((ep) => ({
    ep,
    title: `Story ${ep}`,
    lesson: "One thing at a time.",
    question: "What can wait?",
  }));
  const under = () => all("[data-card-under]").length;

  it("lie on as many sheets as there are cards to come, two at the most", () => {
    render(<FlashcardDeck cards={CARDS} />);
    expect(under()).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(under()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(under()).toBe(0);
  });

  it("show the habit's printed colour once turned, and only then", () => {
    render(<FlashcardDeck cards={CARDS} themes={{ 1: "Focus" }} />);
    expect(all("[data-turned-band]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Show the lesson" }));
    const bands = all("[data-turned-band]");
    expect(bands).toHaveLength(2);
    const swatch = document.createElement("i");
    swatch.style.background = printTheme("Focus").colour;
    for (const band of bands) {
      expect(hidden(band)).toBe(true);
      expect(band.style.background).toBe(swatch.style.background);
    }
  });
});

describe("an opened panel", () => {
  const panels = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      pathFull: `${i}.webp`,
      pathSmall: `${i}-s.webp`,
      width: 1200,
      height: 1200,
      alt: `Panel ${i + 1}`,
      dialogue: [],
      signs: [],
    })) as unknown as Panel[];
  const open = (count: number, index: number) =>
    render(
      <PanelOverlay
        panels={panels(count)}
        index={index}
        title="Everything Is Priority One"
        onClose={() => {}}
        onMove={() => {}}
      />
    );

  it("shows where it is on its page", () => {
    open(4, 2);
    const map = one("[data-page-map]");
    expect(map.dataset.pageMap).toBe("3/4");
    expect(map).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Panel 3 of 4")).toBeInTheDocument();
  });

  it("gives an odd panel out the same half of the row it has on the page", () => {
    open(5, 0);
    const paper = all("path.ink-paint", one("[data-page-map]"));
    expect(paper).toHaveLength(5);
    const spans = paper.map((box) => {
      const at = (box.getAttribute("d")!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      const across = at.filter((_, i) => i % 2 === 0);
      return [Math.min(...across), Math.max(...across)];
    });
    expect(spans[4][0]).toBeCloseTo(spans[0][0], 0);
    expect(spans[4][1]).toBeLessThan(spans[1][0] + 2);
  });

  it.each([1, 9])("draws no page for %i panels", (count) => {
    open(count, 0);
    expect(all("[data-page-map]")).toHaveLength(0);
  });
});

describe("the book's page", () => {
  it("marks each of its 26 stories with its own habit", () => {
    render(<BookPage />);
    for (const { ep, theme } of BOOK_EPISODES) {
      const mark = one("[data-habit]", document.getElementById(`story-${ep}`)!);
      expect(mark.dataset.habit, `story ${ep}`).toBe(theme);
      expect(hidden(mark)).toBe(true);
    }
    expect(all("[data-habit]")).toHaveLength(26);
  });

  it("sets the cover as a book without another picture or word", () => {
    render(<BookPage />);
    const cover = screen.getByRole("img", { name: /^The front cover/ });
    for (const beside of Array.from(cover.parentElement!.children)) {
      if (beside !== cover) expect(beside).toHaveAttribute("aria-hidden", "true");
    }
    const scene = one("[data-standup-scene]");
    expect(hidden(scene)).toBe(true);
    expect(within(scene).queryByRole("img")).toBeNull();
  });
});
