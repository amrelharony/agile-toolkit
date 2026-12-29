import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OPPORTUNITY_TREE_ID } from "@/lib/opportunity-tree/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Interview, InterviewQuote } from "@/lib/stores/workspace-types";
import { QuoteMarks, RaisedBy, SpeakerBadge } from "@/app/(tools)/user-interviews/marks";
import { QuoteCard } from "@/app/(tools)/user-interviews/quote-card";
import { TaggedQuotes, ThemePanel } from "@/app/(tools)/user-interviews/themes";

/** What the interview log draws beside its words: people, quotes, who said them. */

describe("whose quote it is", () => {
  const badge = (name?: string) => render(<SpeakerBadge name={name} />).container.textContent;

  it("has a participant's whole number while the names are hidden, and initials otherwise", () => {
    expect(badge("Participant 3")).toBe("3");
    expect(badge("Participant 12")).toBe("12");
    expect(badge("Dana Lee, buyer")).toBe("DL");
    expect(badge("  ")).toBe("?");
    expect(badge()).toBe("?");
  });

  it("takes the name the quotes are shown under, never the one that is hidden", () => {
    const real: Interview = {
      id: "i",
      participant: "Dana Lee",
      date: "2026-12-20",
      quotes: [{ id: "q", text: "Too slow.", tags: ["speed"] }],
    };
    render(
      <TaggedQuotes
        tag="speed"
        interviews={[real]}
        shownAs={(i) => ({ ...i, participant: "Participant 7" })}
        onOpen={vi.fn()}
        onClear={vi.fn()}
      />
    );
    const said = screen.getByRole("listitem");
    expect(within(said).getByText("7")).toBeInTheDocument();
    expect(said.textContent).not.toMatch(/DL|Dana/);
    // The day on the leaf is the day in the words beside it.
    expect(said.querySelector("[data-leaf]")).toHaveTextContent("20");
  });
});

describe("a theme counted by people", () => {
  const drawn = (count: number, people: number) =>
    render(<RaisedBy count={count} people={people} />).container;

  it("inks a head for each who raised it, up to twelve people, then fills a meter", () => {
    expect(drawn(0, 3).querySelector("[data-tally]")).toHaveAttribute("data-tally", "0/3");
    expect(drawn(2, 3).querySelector("[data-tally]")).toHaveAttribute("data-tally", "2/3");
    expect(drawn(12, 12).querySelector("[data-tally]")).toHaveAttribute("data-tally", "12/12");
    const many = drawn(13, 52);
    expect(many.querySelector("[data-tally]")).toBeNull();
    expect(many.querySelector<HTMLElement>(".meter-fill")?.style.width).toBe("25%");
  });

  it("stays the toggle it was, its name read whole", () => {
    const onToggle = vi.fn();
    render(
      <ThemePanel
        themes={[{ tag: "speed", participants: 2, quotes: 5 }]}
        people={3}
        active="speed"
        onToggle={onToggle}
      />
    );
    const row = screen.getByRole("button", { name: "speed · 2 of 3 people (5 quotes)" });
    expect(row).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(row);
    expect(onToggle).toHaveBeenCalledWith("speed");
  });
});

describe("an interview's quotes at a glance", () => {
  const marks = (count: number) => {
    const { container } = render(<QuoteMarks count={count} />);
    return container.querySelectorAll("svg").length;
  };
  it("has a balloon a quote up to eight, then dots", () => {
    expect([0, 1, 8].map(marks)).toEqual([0, 1, 8]);
    expect(marks(50)).toBe(9);
  });
});

describe("a quote that became an opportunity", () => {
  const card = (q: InterviewQuote) =>
    render(
      <TooltipProvider>
        <ul>
          <QuoteCard
            quote={q}
            interviewId="i"
            interviews={[{ id: "i", participant: "Dana Lee", date: "2026-12-20", quotes: [q] }]}
            index={1}
            nodes={[]}
            example={false}
            onSave={vi.fn()}
            onRemove={vi.fn()}
            onSend={vi.fn()}
          />
        </ul>
      </TooltipProvider>
    ).container;

  it("is stamped while its opportunity is there, and only then", () => {
    const sent: InterviewQuote = {
      id: "q",
      text: "Too slow.",
      tags: [],
      sentTo: [{ route: "opportunity", targetId: "n1", at: "2026-12-21T09:00:00.000Z" }],
    };
    useWorkspaceStore.setState({
      opportunityTrees: [
        {
          id: OPPORTUNITY_TREE_ID,
          nodes: [{ id: "n1", kind: "opportunity", text: "It is slow", parentId: null }],
        },
      ],
    });
    const stamp = card(sent).querySelector(".ink-stamp");
    expect(stamp).toHaveTextContent("On the tree");
    // The link beside it says so already.
    expect(stamp).toHaveAttribute("aria-hidden", "true");
    useWorkspaceStore.setState({ opportunityTrees: [] });
    expect(card(sent).querySelector(".ink-stamp")).toBeNull();
  });
});
