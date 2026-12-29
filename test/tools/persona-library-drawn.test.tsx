import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PersonaCard } from "@/app/(tools)/persona-library/persona-card";
import {
  EVIDENCE_ART,
  LIST_ART,
  TIER_ART,
  portraitOf,
} from "@/lib/ink/drawings/options/persona-library";
import { PERSONA_LISTS } from "@/lib/personas/model";
import { PERSONA_EVIDENCE, PERSONA_TIERS, type Persona } from "@/lib/stores/workspace-types";

/**
 * What the Persona Library draws: a faceless portrait that a persona keeps, its tier as a
 * ribbon, its evidence as sheets, its interviews as heads, and its quote in a balloon
 * under the picture. The words of the card stay as they were.
 */

afterEach(cleanup);

const card = (over: Partial<Persona> = {}, basedOn = 0) => {
  const persona: Persona = {
    id: "persona_a",
    name: "Maya",
    role: "Parent",
    tier: "primary",
    evidence: "some",
    goals: ["Eat by six"],
    pains: [],
    behaviours: [],
    tags: [],
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
    ...over,
  };
  const { container } = render(
    <TooltipProvider>
      <PersonaCard
        persona={persona}
        usedOn={[]}
        basedOn={basedOn}
        highlighted={false}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </TooltipProvider>
  );
  return container;
};
const tallies = (root: Element) =>
  Array.from(root.querySelectorAll("[data-tally]"), (el) => el.getAttribute("data-tally"));

describe("the portrait", () => {
  it("stays the same for a persona, and is hidden from readers", () => {
    expect(portraitOf(1234, "wood")).toBe(portraitOf(1234, "wood"));
    const portrait = card().querySelector("[data-portrait]");
    expect(portrait).toHaveAttribute("aria-hidden", "true");
    expect(portrait).toHaveTextContent(/^M$/);
  });

  it("paints hair and clothes in one paint, so it says nothing about anybody", () => {
    for (let seed = 0; seed < 40; seed++) {
      const fills = new Set(portraitOf(seed, "plum").strokes.map((s) => s.fill ?? "none"));
      expect(Array.from(fills).sort()).toEqual(["none", "paper", "plum"]);
    }
  });
});

describe("the card", () => {
  it("shows the evidence as sheets of two beside its word", () => {
    expect(tallies(card({ evidence: "assumed" }))).toEqual(["0/2"]);
    cleanup();
    expect(tallies(card({ evidence: "some" }))).toEqual(["1/2"]);
    cleanup();
    expect(tallies(card({ evidence: "researched" }))).toEqual(["2/2"]);
    expect(screen.getByText("Researched")).toBeInTheDocument();
  });

  it("draws a head for each interview, and dots where there are more than fit", () => {
    const few = card({}, 3);
    expect(
      within(few).getByText("Based on 3 interviews").querySelector("[data-tally]")
    ).toBeTruthy();
    expect(few.querySelector("[data-more]")).toBeNull();
    cleanup();
    expect(card({}, 30).querySelector("[data-more]")).toBeTruthy();
  });

  it("keeps the quote after the lists for a reader, and shows it under the picture", () => {
    const root = card({ quote: "Toast again." });
    const quote = root.querySelector("blockquote");
    expect(quote).toHaveTextContent("“Toast again.”");
    const goal = screen.getByText("Eat by six");
    expect(goal.compareDocumentPosition(quote!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(quote!.closest(".ink-balloon")).toHaveClass("order-1");
  });
});

it("has a picture for every tier, evidence level and list", () => {
  for (const t of PERSONA_TIERS) expect(TIER_ART[t], t).toBeTruthy();
  for (const e of PERSONA_EVIDENCE) expect(EVIDENCE_ART[e], e).toBeTruthy();
  for (const l of PERSONA_LISTS) expect(LIST_ART[l], l).toBeTruthy();
});
