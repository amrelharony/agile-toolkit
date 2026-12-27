// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateRetroPrompts } from "@/lib/ai-prompts/retro";

/**
 * The Retrospective Board's prompts read the board as it is drawn: a card
 * grouped under another is listed below it with its own votes, never left out.
 */

type Card = Parameters<typeof generateRetroPrompts>[0]["cards"][number];

const card = (id: string, text: string, votes: number, over: Partial<Card> = {}): Card => ({
  id,
  columnKey: "stop",
  text,
  votes,
  groupedWith: null,
  isActionItem: false,
  assignee: "",
  ...over,
});

const prompts = (cards: Card[]) =>
  generateRetroPrompts({
    formatName: "Start, Stop, Continue",
    columns: [
      { key: "start", label: "Start" },
      { key: "stop", label: "Stop" },
    ],
    cards,
  });

describe("generateRetroPrompts", () => {
  it("lists grouped cards under their parent, with their votes, in all three prompts", () => {
    const all = prompts([
      card("a", "Deploys are slow", 1),
      card("b", "Nobody can test on staging", 6, { groupedWith: "a" }),
      card("c", "Staging is down every Monday", 2, { groupedWith: "a" }),
      card("d", "Coffee is cold", 2),
    ]);
    expect(all).toHaveLength(3);
    for (const { prompt } of all) {
      // Most-voted first, a card counted with its group, as the columns read.
      expect(prompt).toContain(
        [
          "### Stop",
          "- [9 votes with its group] Deploys are slow",
          "  - [6 votes] Nobody can test on staging",
          "  - [2 votes] Staging is down every Monday",
          "- [2 votes] Coffee is cold",
        ].join("\n")
      );
    }
    expect(all[0].prompt).toContain(
      "There are 2 cards (2 more grouped under them) with 11 total votes."
    );
  });

  it("counts plainly when nothing is grouped", () => {
    expect(prompts([card("a", "Deploys are slow", 1)])[0].prompt).toContain(
      "There are 1 cards with 1 total votes."
    );
  });

  it("caps the cards under one card, and says so", () => {
    const [{ prompt }] = prompts([
      card("a", "Deploys are slow", 1),
      ...Array.from({ length: 17 }, (_, i) =>
        card(`g${i}`, `Grouped ${i}.`, 17 - i, { groupedWith: "a" })
      ),
    ]);
    expect(prompt).toContain("  - [3 votes] Grouped 14.");
    expect(prompt).not.toContain("Grouped 15.");
    expect(prompt).toContain("  ... and more cards under it");
  });

  it("keeps a grouped card whose parent has no text", () => {
    const [{ prompt }] = prompts([
      card("a", "  ", 0),
      card("b", "Nobody can test on staging", 6, { groupedWith: "a" }),
    ]);
    expect(prompt).toContain("### Stop\n- [6 votes] Nobody can test on staging");
    expect(prompt).toContain("There are 1 cards with 6 total votes.");
  });
});
