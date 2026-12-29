/**
 * The hats of Six Hats as pictures: a round's picture is the hat of that round, its
 * tick stands for "done", and a column's slips are the thoughts under that hat.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RoundsCard } from "@/app/(tools)/six-hats/rounds-card";
import { ThoughtColumns } from "@/app/(tools)/six-hats/thought-columns";
import { ThoughtForm } from "@/app/(tools)/six-hats/thought-form";
import { HAT_IDS } from "@/app/(tools)/six-hats/hats";
import type { SixHatsSession, SixHatsThought } from "@/lib/stores/workspace-types";

const ORDER: SixHatsSession["order"] = ["blue", "white", "green", "yellow", "black", "red", "blue"];
const session = (over: Partial<SixHatsSession> = {}): SixHatsSession => ({
  id: "s1",
  topic: "Weekly releases?",
  order: ORDER,
  roundMinutes: 5,
  startedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

const hatOf = (el: Element) =>
  Array.from(el.querySelectorAll("[data-ink$='-hat']"), (x) => x.getAttribute("data-ink"));

function rounds(s: SixHatsSession) {
  const none = vi.fn();
  render(
    <TooltipProvider>
      <RoundsCard
        session={s}
        onStart={none}
        onNext={none}
        onBack={none}
        onTime={none}
        onReplaceDock={none}
        onReopen={none}
        onToSummary={none}
      />
    </TooltipProvider>
  );
  return within(screen.getByRole("list", { name: "Rounds" })).getAllByRole("listitem");
}
const ticked = (items: HTMLElement[]) =>
  items.map((li) => li.querySelector("[data-chosen]") !== null);

describe("the rounds' trail", () => {
  it("draws each round's own hat, in the session's order", () => {
    const items = rounds(session());
    expect(items.map(hatOf)).toEqual(ORDER.map((h) => [`${h}-hat`]));
    expect(ticked(items)).toEqual(ORDER.map(() => false));
  });

  it("ticks the rounds before the one being worn, and only those", () => {
    const items = rounds(session({ currentRound: 2 }));
    expect(ticked(items)).toEqual([true, true, false, false, false, false, false]);
    expect(items[2]).toHaveAttribute("aria-current", "step");
  });

  it("ticks every round of a closed session", () => {
    const items = rounds(session({ closedAt: "2026-12-01T10:00:00.000Z" }));
    expect(ticked(items)).toEqual(ORDER.map(() => true));
  });
});

it("brings the hat being worn to the middle of a trail longer than the card", () => {
  // SlideX owns the scroll port, the list inside it owns the semantic order.
  const rect = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "LI") {
        const left = Array.from(this.parentElement!.children).indexOf(this) * 80;
        return { left, right: left + 80, width: 80 } as DOMRect;
      }
      return { left: 0, right: 240, width: 240 } as DOMRect;
    });
  try {
    const [, , , , black] = rounds(session({ currentRound: 4 }));
    const trail = black.closest(".overflow-x-auto") as HTMLElement;
    expect(black).toHaveAttribute("aria-current", "step");
    expect(trail.scrollLeft).toBe(4 * 80 - (240 - 80) / 2);
  } finally {
    rect.mockRestore();
  }
});

describe("the hats as columns and as a choice", () => {
  it("hangs every thought as one slip under its own hat", () => {
    const thoughts: SixHatsThought[] = [
      {
        id: "1",
        hat: "black",
        text: "Half a day of testing",
        loggedAt: "2026-12-01T09:01:00.000Z",
      },
      { id: "2", hat: "black", text: "Thin monitoring", loggedAt: "2026-12-01T09:02:00.000Z" },
      { id: "3", hat: "red", text: "Nervous", loggedAt: "2026-12-01T09:03:00.000Z" },
    ];
    const none = vi.fn();
    render(
      <TooltipProvider>
        <ThoughtColumns
          order={null}
          thoughts={thoughts}
          onEdit={none}
          onMove={none}
          onRemove={none}
        />
      </TooltipProvider>
    );
    const black = screen.getByRole("region", { name: "Black hat" });
    expect(hatOf(black)).toEqual(["black-hat"]);
    expect(black.querySelectorAll("li.ink-note")).toHaveLength(2);
    const red = screen.getByRole("region", { name: "Red hat" });
    expect(hatOf(red)).toEqual(["red-hat"]);
    expect(red.querySelectorAll("li.ink-note")).toHaveLength(1);
  });

  it("turns a slip to plain paper while it is edited, and only that one", () => {
    const none = vi.fn();
    const at = "2026-12-01T09:01:00.000Z";
    render(
      <TooltipProvider>
        <ThoughtColumns
          order={null}
          thoughts={[
            { id: "1", hat: "green", text: "Release on Tuesdays", loggedAt: at },
            { id: "2", hat: "green", text: "Release at noon", loggedAt: at },
          ]}
          onEdit={none}
          onMove={none}
          onRemove={none}
        />
      </TooltipProvider>
    );
    const slips = () =>
      Array.from(
        screen.getByRole("region", { name: "Green hat" }).querySelectorAll("li.ink-note"),
        (li) => li.classList.contains("[--note:var(--card)]")
      );
    expect(slips()).toEqual([false, false]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Edit/ })[0]);
    expect(slips()).toEqual([true, false]);
  });

  it("shows six different hats to choose from, none ticked outside a round", () => {
    render(<ThoughtForm currentHat={undefined} onAdd={vi.fn()} />);
    const options = screen.getAllByRole("radio");
    expect(options.map(hatOf)).toEqual(HAT_IDS.map((h) => [`${h}-hat`]));
    expect(ticked(options)).toEqual(HAT_IDS.map(() => false));
  });

  it("ticks the hat that is worn", () => {
    render(<ThoughtForm currentHat="green" onAdd={vi.fn()} />);
    const options = screen.getAllByRole("radio");
    expect(ticked(options)).toEqual(HAT_IDS.map((h) => h === "green"));
  });
});
