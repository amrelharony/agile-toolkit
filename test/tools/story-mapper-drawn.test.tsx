import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { STORY_MAP_ID, type StoryMap, type StoryMapCard } from "@/lib/stores/workspace-types";

/** The drawn map: a sign and a stretch of road per step, a line and a flag per release. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: vi.fn() }) }));

import { CARD_COLORS, cardColor } from "@/app/(tools)/story-mapper/card-colors";
import { SHEET, paperFit } from "@/app/(tools)/story-mapper/map-art";
import { StoryMapperClient } from "@/app/(tools)/story-mapper/story-mapper-client";

const card = (id: string, estimate?: string, color = "#00f0ff"): StoryMapCard => ({
  id,
  title: `Card ${id}`,
  description: "",
  color,
  ...(estimate ? { estimate } : {}),
});
const show = (map: Omit<StoryMap, "id">) => {
  useWorkspaceStore.setState({ storyMaps: [{ id: STORY_MAP_ID, ...map }], stories: [] });
  return render(<StoryMapperClient />);
};
const STEPS = [
  { id: "a", name: "Find" },
  { id: "b", name: "Buy" },
];

beforeEach(() => localStorage.clear());

describe("the road and the releases", () => {
  it("runs one road from the walker under every sign, and ends it at the last", () => {
    const { container } = show({
      steps: STEPS,
      slices: [{ id: "s1", name: "First", cards: { a: [card("1")], b: [] } }],
    });
    const road = Array.from(container.querySelectorAll("[data-road]"), (e) =>
      e.getAttribute("data-road")
    );
    expect(road).toEqual(["start", "", "end"]);
    // The signs' numbers are drawn: a step is still called by its name alone.
    const header = container.querySelector<HTMLElement>('[data-step-header="b"]')!;
    expect(within(header).getAllByRole("button")[0]).toHaveAccessibleName("Buy");
    expect(within(header).getByText("2").closest("[aria-hidden]")).not.toBeNull();
  });

  it("draws a line under each slice, and keeps its number in words", () => {
    const { container } = show({
      steps: STEPS,
      slices: [
        { id: "s1", name: "First", cards: { a: [card("1")], b: [] } },
        { id: "s2", name: "Second", cards: { a: [], b: [] } },
      ],
    });
    for (const [id, words] of [
      ["s1", "Slice 1"],
      ["s2", "Slice 2"],
    ]) {
      const label = container.querySelector<HTMLElement>(`[data-slice-header="${id}"]`)!;
      expect(label).toHaveTextContent(words);
      // One across the row, one over the column that sticks.
      expect(label.parentElement!.querySelectorAll("[data-release-line]")).toHaveLength(2);
    }
  });
});

describe("the map on paper", () => {
  const onScreen = (steps: number) => Math.max(160, Math.min(260, Math.floor(960 / steps)));

  it("fits every step on the sheet, however many there are", () => {
    for (let n = 1; n <= 30; n++) {
      const { column, zoom } = paperFit(n, onScreen(n));
      // The slice column, the padding, the columns and the room between them.
      const wide = 172 + 24 + n * column + (n - 1) * 12;
      expect(wide * zoom, `${n} steps`).toBeLessThanOrEqual(SHEET);
      expect(column, `${n} steps`).toBeGreaterThanOrEqual(120);
      expect(zoom, `${n} steps`).toBeGreaterThan(0);
    }
  });

  it("leaves a map that fits as it is, and makes the columns narrower before the words smaller", () => {
    expect(paperFit(3, 260)).toEqual({ column: 260, zoom: 1 });
    expect(paperFit(0, 260)).toEqual({ column: 260, zoom: 1 });
    expect(paperFit(6, 160)).toEqual({ column: 124, zoom: 1 });
    expect(paperFit(8, 160).column).toBe(120);
    expect(paperFit(8, 160).zoom).toBeLessThan(1);
  });

  it("gives the board both numbers", () => {
    const { container } = show({
      steps: STEPS,
      slices: [{ id: "s1", name: "First", cards: { a: [card("1")], b: [] } }],
    });
    const board = container.querySelector<HTMLElement>('[style*="--paper-column"]')!;
    expect(board.style.getPropertyValue("--paper-column")).toBe("260px");
    expect(board.style.getPropertyValue("--paper-zoom")).toBe("1");
  });
});

describe("the cards of a slice", () => {
  const tallyOf = (cards: StoryMapCard[]) =>
    show({ steps: STEPS, slices: [{ id: "s1", name: "First", cards: { a: cards, b: [] } }] })
      .container.querySelector('[data-slice-header="s1"] [data-tally]')
      ?.getAttribute("data-tally");

  it("paints as many as are sized, a custom estimate not among them", () => {
    expect(tallyOf([card("1", "3"), card("2", "XL"), card("3"), card("4", "0")])).toBe("2/4");
  });

  it("has none for an empty slice, and a tube for more than can be counted", () => {
    expect(tallyOf([])).toBeUndefined();
    const { container } = show({
      steps: STEPS,
      slices: [
        {
          id: "s1",
          name: "First",
          cards: { a: Array.from({ length: 20 }, (_, i) => card(`${i}`, i < 5 ? "1" : "")), b: [] },
        },
      ],
    });
    const label = container.querySelector<HTMLElement>('[data-slice-header="s1"]')!;
    expect(label.querySelector("[data-tally]")).toBeNull();
    expect(label.querySelector<HTMLElement>(".meter-fill")).toHaveStyle({ width: "25%" });
  });

  it("says a card's points as before, ringed or too long for the ring", () => {
    show({
      steps: STEPS,
      slices: [
        {
          id: "s1",
          name: "First",
          cards: { a: ["1", "13", "0.5", "0.125"].map((e, i) => card(`${i}`, e)), b: [] },
        },
      ],
    });
    const said = screen.getAllByTitle("Estimate in story points");
    ["1 pt", "13 pts", "0.5 pts", "0.125 pts"].forEach((words, i) =>
      expect(said[i]).toHaveTextContent(`Estimate: ${words}`)
    );
  });
});

describe("a card's colour", () => {
  it("has a shape of its own, so it isn't told by colour alone", () => {
    const shapes = [...CARD_COLORS.map((c) => c.shape), cardColor("#123456").shape];
    expect(new Set(shapes).size).toBe(6);
    const { container } = show({
      steps: STEPS,
      slices: [
        {
          id: "s1",
          name: "First",
          cards: { a: CARD_COLORS.map((c, i) => card(`${i}`, undefined, c.value)), b: [] },
        },
      ],
    });
    const drawn = Array.from(container.querySelectorAll("[data-card-shape]"), (e) =>
      e.getAttribute("data-card-shape")
    );
    expect(drawn).toEqual(CARD_COLORS.map((c) => c.shape));
  });

  it("is ticked in the editor once chosen", () => {
    const { container } = show({
      steps: STEPS,
      slices: [{ id: "s1", name: "First", cards: { a: [card("1")], b: [] } }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit Card 1" }));
    fireEvent.click(screen.getByRole("radio", { name: "Pink" }));
    const ticks = container.querySelectorAll("[data-chosen]");
    expect(ticks).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "Pink" })).toContainElement(
      ticks[0] as unknown as HTMLElement
    );
  });
});
