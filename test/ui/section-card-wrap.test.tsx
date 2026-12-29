import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";

/**
 * A SectionCard title keeps its own width and the actions wrap below it on a
 * narrow card: it used to shrink to "Te…" beside two buttons on a phone
 * (Capacity Planner's "Team Members"). jsdom has no layout, so these pin the
 * classes that do it.
 */

const renderCard = () =>
  render(
    <SectionCard
      title="Team Members"
      icon={Users}
      actions={
        <>
          <button type="button">AI Prompts</button>
          <button type="button">Export</button>
        </>
      }
    >
      <p>Body</p>
    </SectionCard>
  );

describe("SectionCard title beside actions", () => {
  it("sizes the title to its text, so the actions wrap instead of the title truncating", () => {
    renderCard();
    const title = screen.getByRole("heading", { name: "Team Members" });
    // flex: 1 1 auto. A 0 basis (flex-1) never let the row wrap.
    expect(title).toHaveClass("flex-auto", "min-w-0");
    expect(title).not.toHaveClass("flex-1");
    expect(title.parentElement).toHaveClass("flex", "flex-wrap");
  });

  it("keeps the actions cluster within the card once it wraps", () => {
    renderCard();
    const cluster = screen.getByRole("button", { name: "Export" }).parentElement!;
    expect(cluster).toHaveClass("max-w-full", "flex-wrap", "shrink-0");
    expect(cluster.previousElementSibling).toBe(
      screen.getByRole("heading", { name: "Team Members" })
    );
  });

  it("gives a title longer than the whole card a second line, not an ellipsis", () => {
    renderCard();
    const words = screen.getByText("Team Members");
    expect(words).toHaveClass("min-w-0", "line-clamp-2", "break-words");
    expect(words).not.toHaveClass("truncate");
  });

  it("shows a title whole when the tool wraps it in an element of its own", () => {
    render(
      <SectionCard title={<span className="block">Everything a careful team agreed</span>}>
        <p>Body</p>
      </SectionCard>
    );
    const words = screen.getByText("Everything a careful team agreed").parentElement!;
    expect(words).toHaveClass("min-w-0", "break-words");
    expect(words).not.toHaveClass("line-clamp-2");
  });

  it("keeps a long title beside its icon, and what follows it under the title's words", () => {
    render(
      <SectionCard title="Payments are slow for everyone" icon={Users} titleSuffix="Open">
        <p>Body</p>
      </SectionCard>
    );
    const heading = screen.getByRole("heading", { level: 2 });
    // The icon never wraps away from the title…
    expect(heading).toHaveClass("flex", "min-w-0");
    expect(heading).not.toHaveClass("flex-wrap");
    expect(heading.querySelector("svg")).toBeInTheDocument();
    // …and the suffix wraps inside the words' own column, not to the line's start.
    const words = screen.getByText("Payments are slow for everyone").parentElement!;
    expect(words).toHaveClass("flex", "flex-wrap", "min-w-0");
    expect(words).toHaveTextContent("Open");
    expect(words.querySelector("svg")).toBeNull();
  });
});
