/**
 * The RLHF Log's pictures say what the data says: the bar's parts are as wide as their
 * counts and follow the page's own three figures, and the hand is on the winner's side.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { SideMark, VerdictBar } from "@/app/(tools)/rlhf-log/verdict";
import { VERDICT_ART } from "@/lib/ink/drawings/options/rlhf-log";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RlhfPair } from "@/lib/stores/workspace-types";

const pair = (id: number, winner: RlhfPair["winner"]): RlhfPair => ({
  id: `p${id}`,
  prompt: `Question ${id}`,
  responseA: "Yes",
  responseB: "No",
  winner,
  loggedAt: new Date(Date.UTC(2026, 10, 1, 0, id)).toISOString(),
});

beforeEach(() => useWorkspaceStore.setState({ rlhfPairs: [] }));
afterEach(cleanup);

const parts = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-part]"), (p) => [
    p.dataset.part,
    Number(p.style.flexGrow),
  ]);
const thumb = (root: ParentNode, side: "A" | "B") =>
  root.querySelector(`[data-side="${side}"] [data-hand]`)?.getAttribute("data-hand") ?? null;

describe("the bar of verdicts", () => {
  it("is an empty slot before the first pair", () => {
    const { container } = render(<VerdictBar counts={{ A: 0, B: 0, tie: 0 }} />);
    expect(container.querySelector("[data-verdicts]")).not.toBeNull();
    expect(parts(container)).toEqual([]);
  });

  it("goes from A over the ties to B, each as wide as its count, and leaves out a zero", () => {
    const { container, rerender } = render(<VerdictBar counts={{ A: 5, B: 2, tie: 1 }} />);
    expect(parts(container)).toEqual([
      ["A", 5],
      ["tie", 1],
      ["B", 2],
    ]);
    rerender(<VerdictBar counts={{ A: 0, B: 400, tie: 0 }} />);
    expect(parts(container)).toEqual([["B", 400]]);
  });
});

describe("the hand on a side", () => {
  it("is up for the winner, absent for the other, level for both in a tie, and waits for a choice", () => {
    const both = (winner: RlhfPair["winner"] | null) => {
      const { container, unmount } = render(
        <>
          <SideMark side="A" winner={winner} />
          <SideMark side="B" winner={winner} />
        </>
      );
      const hands = [thumb(container, "A"), thumb(container, "B")];
      unmount();
      return hands;
    };
    expect(both("A")).toEqual(["up", null]);
    expect(both("B")).toEqual([null, "up"]);
    expect(both("tie")).toEqual(["side", "side"]);
    expect(both(null)).toEqual([null, null]);
  });
});

it("in a tie the two hands lie towards each other, not both at A", () => {
  const { container } = render(
    <>
      <SideMark side="A" winner="tie" />
      <SideMark side="B" winner="tie" />
    </>
  );
  const turned = (side: "A" | "B") =>
    container.querySelector(`[data-side="${side}"] .-scale-x-100`) !== null;
  expect([turned("A"), turned("B")]).toEqual([true, false]);
});

it("a tile that counts nothing has no paint in its picture", () => {
  useWorkspaceStore.setState({ rlhfPairs: [pair(1, "B")] });
  const { container } = render(
    <TooltipProvider>
      <RlhfLogClient />
    </TooltipProvider>
  );
  const drawn = Array.from(container.querySelectorAll("[data-ink]"), (x) =>
    x.getAttribute("data-ink")
  );
  expect(drawn).toContain(`${VERDICT_ART.A.name}-none`);
  expect(drawn).toContain(`${VERDICT_ART.tie.name}-none`);
  expect(drawn).toContain(VERDICT_ART.B.name);
  expect(drawn).not.toContain(`${VERDICT_ART.B.name}-none`);
});

it("a logged pair and the bar agree with the figures on the page", () => {
  useWorkspaceStore.setState({
    rlhfPairs: [pair(1, "A"), pair(2, "B"), pair(3, "B"), pair(4, "tie")],
  });
  const { container } = render(
    <TooltipProvider>
      <RlhfLogClient />
    </TooltipProvider>
  );
  expect(parts(container)).toEqual([
    ["A", 1],
    ["tie", 1],
    ["B", 2],
  ]);
  const card = screen.getByText("Prompt: Question 3").closest("li")!;
  expect(thumb(card, "A")).toBeNull();
  expect(thumb(card, "B")).toBe("up");
  // The letters say who answered; the stamp starts with the stored verdict.
  expect(within(card).getAllByText("A")).toHaveLength(1);
  expect(card.querySelector(".ink-stamp")).toHaveTextContent(/^B/);
});
