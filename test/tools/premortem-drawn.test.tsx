import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { ROW_DOTS, VoteDots } from "@/components/retro/vote-dots";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  VotePanel,
  WritePanel,
  type CauseActions,
} from "@/app/(tools)/premortem/components/phase-panels";
import { PhaseStepper } from "@/app/(tools)/premortem/components/phase-stepper";
import {
  Clipping,
  PILE_EDGES,
  PlaceOnGrid,
  SlipPaper,
  acrossOf,
  downOf,
  pileRoom,
} from "@/app/(tools)/premortem/components/premortem-art";
import type { Premortem, PremortemCause } from "@/app/(tools)/premortem/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** The premortem's drawings say how many, how far and which: exactly, at nothing and past the top too. */

beforeEach(() => useWorkspaceStore.setState({ teamMembers: [] }));
afterEach(cleanup);

const noop = vi.fn();
const ACTIONS: CauseActions = {
  edit: noop,
  remove: noop,
  merge: noop,
  split: noop,
  vote: noop,
  rate: noop,
  setPrevention: noop,
  setOwner: noop,
  links: () => ({ getLinks: () => undefined, setLinks: noop }),
  isSent: () => false,
};
const cause = (id: string, votes?: number): PremortemCause => ({ id, text: `Cause ${id}`, votes });
const premortem = (causes: PremortemCause[], over: Partial<Premortem> = {}): Premortem => ({
  id: "p1",
  title: "Launch",
  scenario: "It sank.",
  phase: "vote",
  causes,
  createdAt: "2026-12-01T00:00:00Z",
  ...over,
});
const show = (ui: React.ReactElement) =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
    </TooltipProvider>
  ).container;
const votePanel = (p: Premortem) =>
  show(
    <VotePanel
      premortem={p}
      actions={ACTIONS}
      onDots={noop}
      onClearVotes={noop}
      onRestoreVotes={noop}
    />
  );

describe("a cause's place among likelihood and impact", () => {
  it("lies in its own cell: impact across, likelihood up", () => {
    const step = acrossOf(2) - acrossOf(1);
    expect(acrossOf(5) - acrossOf(1)).toBe(4 * step);
    expect(downOf(1) - downOf(5)).toBe(4 * step);
    // An old rating between two steps lies between them; one off the scale stays on the grid.
    expect(acrossOf(3.5)).toBe((acrossOf(3) + acrossOf(4)) / 2);
    expect(downOf(9)).toBe(downOf(5));
    expect(acrossOf(0)).toBe(acrossOf(1));
  });

  it("is a dot once both are rated, a line while one is missing, and nothing without either", () => {
    const { container, rerender } = render(<PlaceOnGrid likelihood={4} impact={2} />);
    const dot = () => container.querySelector("circle.ink-fill-ink");
    const line = () => container.querySelector("[stroke-dasharray]");
    expect(dot()).toHaveAttribute("cx", String(acrossOf(2)));
    expect(dot()).toHaveAttribute("cy", String(downOf(4)));
    expect(line()).toBeNull();
    rerender(<PlaceOnGrid likelihood={4} />);
    expect(dot()).toBeNull();
    expect(line()?.getAttribute("d")).toContain(` ${downOf(4)}h`);
    rerender(<PlaceOnGrid impact={2} />);
    expect(line()?.getAttribute("d")).toMatch(new RegExp(`^M${acrossOf(2)} `));
    rerender(<PlaceOnGrid />);
    expect(dot() ?? line()).toBeNull();
  });

  it("tints the cells the Risk Register calls critical and high", () => {
    const { container } = render(<PlaceOnGrid />);
    const cells = (tone: string) =>
      container.querySelector(tone)?.getAttribute("d")?.split("Z").filter(Boolean).length;
    // 16, 20, 20 and 25; then 10, 12 and 15, each of them twice.
    expect(cells(".ink-fill-danger")).toBe(4);
    expect(cells(".ink-fill-warning")).toBe(6);
  });
});

describe("the slips", () => {
  const papers = (duplicates?: number) => {
    cleanup();
    return render(<SlipPaper duplicates={duplicates} />).container.querySelectorAll(".ink-note");
  };

  it("are a pile of one more than the duplicates grouped into them", () => {
    expect(papers()).toHaveLength(1);
    expect(papers(0)).toHaveLength(1);
    expect(papers(2)).toHaveLength(3);
    expect(papers(30)).toHaveLength(PILE_EDGES + 1);
  });

  it("keep the pile inside its own row", () => {
    expect(pileRoom()).toBeUndefined();
    expect(pileRoom(0)).toBeUndefined();
    expect(pileRoom(30)).toEqual(pileRoom(PILE_EDGES));
    expect(papers(2)[0]).toHaveStyle({
      transform: `translate(${pileRoom(2)?.marginRight}px, ${pileRoom(2)?.marginBottom}px)`,
    });
  });

  it("lie face down, one for each cause, until they are shown", () => {
    const container = show(
      <WritePanel
        premortem={premortem([cause("a"), cause("b"), cause("c")], { phase: "write" })}
        actions={ACTIONS}
        onAdd={noop}
      />
    );
    expect(container.querySelector("[data-tally]")).toHaveAttribute("data-tally", "3/3");
    fireEvent.click(screen.getByRole("button", { name: "Show causes" }));
    expect(container.querySelector("[data-tally]")).toBeNull();
    expect(container.querySelectorAll("[data-pile='1']")).toHaveLength(3);
  });
});

describe("the votes", () => {
  it("are one dot each, as far as a row goes", () => {
    const dots = (votes: number) => {
      cleanup();
      const { container } = render(<VoteDots votes={votes} most={ROW_DOTS} />);
      return container.querySelector("[data-vote-dots]")?.getAttribute("data-vote-dots") ?? null;
    };
    expect(dots(0)).toBeNull();
    expect(dots(12)).toBe("12/12");
    expect(dots(34)).toBe(`${ROW_DOTS}/${ROW_DOTS}`);
  });

  it("paint the places of the top 3 only, and none before anybody has voted", () => {
    const painted = (p: Premortem) => {
      cleanup();
      votePanel(p);
      return within(screen.getByRole("list"))
        .getAllByLabelText(/^Rank \d$/)
        .filter((place) => place.querySelector(".ink-tint"))
        .map((place) => place.getAttribute("aria-label"));
    };
    expect(painted(premortem([cause("a"), cause("b"), cause("c"), cause("d")]))).toEqual([]);
    expect(
      painted(premortem([cause("a", 4), cause("b", 3), cause("c", 2), cause("d", 1)]))
    ).toEqual(["Rank 1", "Rank 2", "Rank 3"]);
    expect(painted(premortem([cause("a", 4), cause("b"), cause("c")]))).toEqual(["Rank 1"]);
  });

  it("are measured against the room's dots once the team is known, and spill past them", () => {
    const tube = (votes: number) => {
      cleanup();
      const container = votePanel(premortem([cause("a", votes)], { dotsPerPerson: 3 }));
      return container.querySelector<HTMLElement>(".meter-fill");
    };
    expect(tube(3)).toBeNull();
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana" },
        { id: "m2", name: "Ben" },
      ] as never,
    });
    expect(tube(0)?.style.width).toBe("0%");
    expect(tube(3)?.style.width).toBe("50%");
    expect(tube(3)?.closest("[data-over]")).toBeNull();
    expect(tube(9)?.style.width).toBe("100%");
    expect(tube(9)?.closest("[data-over]")).not.toBeNull();
  });
});

describe("the phases and the clipping", () => {
  it("tick what is over, paint what has begun, and leave each step its name", () => {
    render(<PhaseStepper phase="vote" onChange={noop} />);
    const steps = screen.getAllByRole("button");
    expect(
      steps.map((s) => s.querySelector("[data-phase-picture]")?.getAttribute("data-phase-picture"))
    ).toEqual(["done", "done", "now", "next"]);
    expect(steps.map((s) => s.querySelectorAll("[data-chosen]").length)).toEqual([1, 1, 0, 0]);
    expect(screen.getByRole("button", { name: "Step 3 of 4: Vote" })).toHaveAttribute(
      "aria-current",
      "step"
    );
  });

  it("has its photograph once the failure is described", () => {
    const { container, rerender } = render(<Clipping told={false}>…</Clipping>);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<Clipping told>It sank.</Clipping>);
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
