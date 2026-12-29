/** What the Refinement Checklist draws from the backlog: the cards by readiness, the ticks and the teams' map. */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DrawnCheckbox } from "@/app/(tools)/refinement/drawn-checkbox";
import { CARDS_MAX, ReadinessCards, byReadiness } from "@/app/(tools)/refinement/readiness-cards";
import { refinementSession } from "@/app/(tools)/refinement/session";
import { PointsBadge } from "@/app/(tools)/refinement/session-panel";
import { ROWS_MAX, TeamMap, sharedStories } from "@/app/(tools)/refinement/team-map";
import { multiTeamSummary } from "@/lib/refinement/multi-team";
import type { MultiTeamPick, MultiTeamRefinement, Story } from "@/lib/stores/workspace-types";

const criteria = [
  { id: "a", label: "Sized" },
  { id: "b", label: "Written" },
];
const updatedAt = "2026-12-01T10:00:00.000Z";
const story = (id: string, extra: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  status: "backlog",
  priorityScore: 1,
  points: 3,
  ...extra,
});
const checked = (ids: string[], ready = false) => ({
  readiness: { checked: ids, ready, updatedAt },
});

describe("the backlog as cards", () => {
  const cards = (stories: Story[]) => {
    const { container } = render(
      <ReadinessCards session={refinementSession(stories)} criteria={criteria} />
    );
    return container;
  };

  it("draws nothing for an empty backlog", () => {
    expect(cards([]).innerHTML).toBe("");
  });

  it("draws one card a story, sorted by how far each is from ready", () => {
    const box = cards([
      story("1"),
      story("2", checked(["a"])),
      story("3", checked(["a", "b"], true)),
      story("4", { ...checked(["a", "b"]), points: undefined }),
      story("5", checked([])),
    ]);
    const drawn = Array.from(box.querySelectorAll("[data-story-card]"));
    expect(drawn.map((c) => c.getAttribute("data-story-card"))).toEqual([
      "ready",
      "needs-points",
      "partial",
      "not-ready",
      "unchecked",
    ]);
    // The one with no points asks for them; only the ready one is ticked.
    expect(drawn.map((c) => c.textContent)).toEqual(["3", "?", "3", "3", "3"]);
    expect(box.querySelectorAll("[data-chosen]")).toHaveLength(1);
    expect(box.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("lays more than twenty in a meter whose parts are their shares", () => {
    const many = Array.from({ length: CARDS_MAX + 5 }, (_, i) =>
      story(String(i), i < 5 ? checked(["a", "b"], true) : i < 15 ? checked(["a"]) : {})
    );
    const box = cards(many);
    expect(box.querySelector("[data-story-card]")).toBeNull();
    const widths = Array.from(box.querySelectorAll<HTMLElement>(".meter-fill")).map(
      (f) => f.style.width
    );
    expect(widths).toEqual(["20%", "40%", "40%"]);
    expect(box.textContent).toBe("5 Ready10 Partial10 Not checked");
  });

  it("counts every story once", () => {
    const session = refinementSession([story("1"), story("2", checked(["a", "b"], true))]);
    const total = byReadiness(session, criteria).reduce((n, g) => n + g.stories.length, 0);
    expect(total).toBe(session.total);
  });
});

describe("a story's points", () => {
  it("read as before, with the number on its card", () => {
    const { container, rerender } = render(<PointsBadge story={story("1", { points: 1 })} />);
    expect(container).toHaveTextContent(/^1 pt$/);
    rerender(<PointsBadge story={story("1", { points: 13 })} />);
    expect(container).toHaveTextContent(/^13 pts$/);
    rerender(<PointsBadge story={story("1", { points: undefined })} />);
    expect(container.querySelector("[aria-hidden]")).toHaveTextContent("?");
    expect(screen.getByText("Unsized")).toBeInTheDocument();
  });
});

describe("the drawn checkbox", () => {
  it("is still a checkbox, and shows its tick", () => {
    const change = vi.fn();
    const { container, rerender } = render(
      <DrawnCheckbox aria-label="Sized" checked={false} onChange={change} />
    );
    const tick = () => container.querySelector("[data-tick]")?.getAttribute("data-tick");
    const box = screen.getByRole("checkbox", { name: "Sized" });
    expect(tick()).toBe("open");
    fireEvent.click(box);
    expect(change).toHaveBeenCalledTimes(1);
    rerender(<DrawnCheckbox aria-label="Sized" checked onChange={change} />);
    expect(tick()).toBe("done");
    expect(box).toBeChecked();
  });
});

describe("the teams' map", () => {
  const teams = ["Cards", "Payments", "App"];
  const show = (stories: Story[], picks: MultiTeamPick[]) => {
    const session = { teams, picks } as unknown as MultiTeamRefinement;
    const summary = multiTeamSummary(session, stories);
    const titleOf = (id: string) => stories.find((s) => s.id === id)?.title;
    const { container } = render(<TeamMap session={session} summary={summary} titleOf={titleOf} />);
    return { container, shared: sharedStories(session, summary.multiTeam, titleOf) };
  };

  it("isn't drawn before any story has a team", () => {
    expect(show([story("1")], []).container.innerHTML).toBe("");
  });

  it("puts a story in its team's lane and a knot on every other team it needs", () => {
    const { container, shared } = show(
      [story("1"), story("2")],
      [
        { storyId: "1", team: "Payments", also: ["App", "Cards"] },
        { storyId: "2", team: "Cards" },
      ]
    );
    expect(shared).toEqual([{ id: "1", title: "Story 1", home: 1, needs: [0, 2] }]);
    const knots = Array.from(container.querySelectorAll<SVGElement>("[data-needs]"));
    expect(knots.map((k) => Math.round(parseFloat(k.style.left)))).toEqual([17, 83]);
    expect(screen.getByText("Story 1").parentElement).toHaveStyle({ gridColumn: "2" });
  });

  it("stops at six rows and says how many are left, with those no team took", () => {
    const n = ROWS_MAX + 2;
    const stories = Array.from({ length: n + 1 }, (_, i) => story(String(i)));
    const { container, shared } = show(
      stories,
      stories.map((s, i) => ({
        storyId: s.id,
        ...(i < n ? { team: "Cards", also: ["App"] } : { also: ["Payments", "App"] }),
      }))
    );
    expect(shared).toHaveLength(n);
    expect(container.querySelectorAll("[data-needs]")).toHaveLength(ROWS_MAX);
    expect(container).toHaveTextContent("and 3 more below");
  });
});
