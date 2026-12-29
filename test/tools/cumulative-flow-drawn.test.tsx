import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  FlowPipe,
  OUT_CARDS,
  PIPE_CARDS,
  pipeCards,
} from "@/app/(tools)/cumulative-flow/components/flow-pipe";

/** Little's Law drawn as a pipe: its cards are the team's own numbers. */

const law = (avgWip: number, finished: number, days = 10) => ({
  avgWip,
  days,
  throughputPerDay: finished / days,
  leadTimeDays: 4.5,
});

describe("Little's Law as a pipe", () => {
  it("holds a card for each item in progress, the last one cut to its share", () => {
    expect(pipeCards(0)).toEqual({ whole: 0, part: 0 });
    expect(pipeCards(4.6)).toEqual({ whole: 4, part: 0.6 });
    expect(pipeCards(3)).toEqual({ whole: 3, part: 0 });
    // No sliver of a card that rounds to a whole one.
    expect(pipeCards(2.999)).toEqual({ whole: 3, part: 0 });
    expect(pipeCards(180.4)).toEqual({ whole: PIPE_CARDS, part: 0 });
  });

  it("draws the cards that came out, and says every number beside them", () => {
    const { container } = render(<FlowPipe law={law(4.6, 4)} />);
    const pipe = container.firstElementChild as HTMLElement;
    expect(pipe).toHaveAttribute("aria-hidden", "true");
    expect(pipe).toHaveTextContent("4.6 in progress on average");
    expect(pipe).toHaveTextContent("4 finished in 10 days");
    expect(pipe).toHaveTextContent("≈ 4.5 days");
    const out = Array.from(pipe.querySelectorAll("[data-tally]")).pop();
    expect(out).toHaveAttribute("data-tally", "4/4");
  });

  it("stops drawing past what fits, says how many more, and stays whole when empty", () => {
    const { container, rerender } = render(<FlowPipe law={law(60, 90)} />);
    const tallies = () => container.querySelectorAll("[data-tally]");
    expect(tallies()).toHaveLength(PIPE_CARDS + 1);
    expect(tallies()[PIPE_CARDS]).toHaveAttribute("data-tally", `${OUT_CARDS}/${OUT_CARDS}`);
    expect(screen.getByText(`+${60 - PIPE_CARDS}`)).toBeInTheDocument();
    expect(screen.getByText(`+${90 - OUT_CARDS}`)).toBeInTheDocument();
    rerender(<FlowPipe law={law(PIPE_CARDS, OUT_CARDS)} />);
    expect(container).not.toHaveTextContent("+");
    rerender(<FlowPipe law={law(0, 1)} />);
    expect(tallies()).toHaveLength(1);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});
