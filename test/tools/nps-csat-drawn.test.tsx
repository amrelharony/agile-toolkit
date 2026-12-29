import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AnswerPile,
  CsatFigure,
  NpsFigure,
  NpsGroups,
  scoreFace,
} from "@/app/(tools)/nps-csat/figures";
import { ResponseRow } from "@/app/(tools)/nps-csat/response-row";
import { TooltipProvider } from "@/components/ui/tooltip";
import { KIND_ART, SCORE_FACES } from "@/lib/ink/drawings/options/nps-csat";
import { summarizeNps } from "@/lib/nps/score";
import type { NpsResponse } from "@/lib/stores/workspace-types";

const answer = (id: string, kind: "nps" | "csat", score: number, more = {}): NpsResponse =>
  ({ id, kind, score, date: "2026-12-01", createdAt: "2026-12-01T09:00:00Z", ...more }) as never;

const widths = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-nps-shares] .meter-fill")).map((el) => [
    el.className.match(/bg-\w+/)?.[0],
    parseFloat(el.style.width),
  ]);

describe("the NPS figure", () => {
  it("shares the bar out as the answers fall, and says nothing of its own", () => {
    const nps = summarizeNps([
      answer("a", "nps", 2),
      answer("b", "nps", 8),
      answer("c", "nps", 9),
      answer("d", "nps", 10),
    ]);
    const { container } = render(<NpsFigure nps={nps} />);
    expect(widths(container)).toEqual([
      ["bg-danger", 25],
      ["bg-warning", 25],
      ["bg-success", 50],
    ]);
    expect(container).toHaveTextContent("");
    expect(container.querySelector("[data-ruler]")).toBeInTheDocument();
  });

  it("draws one group alone, and nothing without answers", () => {
    const { container, rerender } = render(
      <NpsFigure nps={summarizeNps([answer("a", "nps", 0)])} />
    );
    expect(widths(container)).toEqual([["bg-danger", 100]]);
    rerender(<NpsFigure nps={summarizeNps([])} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the other figures", () => {
  it("leave an unknown share undrawn and keep a real zero", () => {
    const { container, rerender } = render(<CsatFigure satisfiedPct={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CsatFigure satisfiedPct={0} />);
    expect(container.querySelector(".meter")).toBeInTheDocument();
  });

  it("mark a pile that holds more than it shows", () => {
    const { container, rerender } = render(<AnswerPile count={20} />);
    expect(container.querySelector("[data-more]")).toBeNull();
    rerender(<AnswerPile count={21} />);
    expect(container.querySelector("[data-more]")).toBeInTheDocument();
    rerender(<AnswerPile count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("name the scale's groups for the eye only", () => {
    const { container } = render(<NpsGroups />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container).toHaveTextContent("");
  });
});

describe("the face a score wears", () => {
  it("follows the group the score counts in", () => {
    expect([0, 3, 4, 6, 7, 8, 9, 10].map((s) => scoreFace("nps", s))).toEqual([
      1, 1, 2, 2, 3, 3, 4, 5,
    ]);
    expect([1, 2, 3, 4, 5].map((s) => scoreFace("csat", s))).toEqual([1, 2, 3, 4, 5]);
  });

  it("is missing off the scale", () => {
    expect(scoreFace("csat", 9)).toBeNull();
    expect(scoreFace("nps", 11)).toBeNull();
  });
});

describe("a response", () => {
  it("keeps its words in the order they were read, and its comment whole", () => {
    render(
      <TooltipProvider>
        <ul>
          <ResponseRow
            response={answer("a", "nps", 3, { verbatim: "Card failed", respondent: "Mia" })}
            today="2026-12-28"
            onEdit={vi.fn()}
            onDelete={vi.fn()}
            onTag={vi.fn()}
          />
        </ul>
      </TooltipProvider>
    );
    const row = screen.getByRole("listitem");
    expect(row.textContent).toMatch(/NPS3DetractorMia“Card failed”$/i);
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(row).getAllByRole("button")).toHaveLength(2);
  });
});

describe("the drawings", () => {
  it("are one of their own for every survey and score", () => {
    const names = [...Object.values(KIND_ART), ...Object.values(SCORE_FACES)].map((d) => d.name);
    expect(new Set(names).size).toBe(7);
  });
});
