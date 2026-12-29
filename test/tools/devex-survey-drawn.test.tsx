import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/devex-survey",
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { TooltipProvider } from "@/components/ui/tooltip";
import { averageMarks } from "@/app/(tools)/devex-survey/average-track";
import { DevexSurveyClient } from "@/app/(tools)/devex-survey/devex-survey-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DevexResponse } from "@/lib/stores/workspace-types";

/** DevEx Survey, drawn: what each score looks like, and where an average stands from 1 to 5. */

describe("the marks on an average's track", () => {
  it("marks the average, and nothing without one", () => {
    expect(averageMarks(3.4, null)).toEqual([{ kind: "now", at: 3.4 }]);
    expect(averageMarks(null, 2)).toEqual([]);
    expect(averageMarks(NaN, 2)).toEqual([]);
  });

  it("points from the round before to this one when they stand apart", () => {
    expect(averageMarks(4.5, 2)).toEqual([
      { kind: "before", at: 2 },
      { kind: "move", from: 2, to: 4.5 },
      { kind: "now", at: 4.5 },
    ]);
    expect(averageMarks(3.1, 3).map((m) => m.kind)).toEqual(["before", "now"]);
  });
});

describe("the page", () => {
  const response = (id: string, date: string, scores: [number, number, number]): DevexResponse => ({
    id,
    respondent: id,
    date,
    flowState: scores[0],
    feedbackLoops: scores[1],
    cognitiveLoad: scores[2],
  });
  const show = (responses: DevexResponse[]) => {
    useWorkspaceStore.setState({ devexSurveys: [{ id: "devexSurvey:current", responses }] });
    render(<DevexSurveyClient />, { wrapper: TooltipProvider });
  };
  const tile = (label: string) => screen.getByText(label).closest(".taped") as HTMLElement;
  const places = (label: string) =>
    Array.from(tile(label).querySelectorAll<HTMLElement>("[data-ruler] span.rounded-full")).map(
      (dot) => parseFloat(dot.style.left)
    );
  const drawn = (el: HTMLElement) =>
    Array.from(el.querySelectorAll("[data-ink]")).map((d) => d.getAttribute("data-ink"));

  beforeEach(() => localStorage.clear());

  it("puts each average at its place from 1 to 5, the round before first", () => {
    show([response("a", "2026-09-01", [1, 3, 5]), response("b", "2026-12-01", [5, 3, 2])]);
    expect(places("Flow state (avg)")).toEqual([0, 100]);
    expect(places("Feedback loops (avg)")).toEqual([50, 50]);
    expect(places("Cognitive load (avg)")).toEqual([100, 25]);
  });

  it("shows the picture of the score nearest the average", () => {
    show([
      response("a", "2026-12-01", [4, 2, 1]),
      response("b", "2026-12-01", [5, 2, 1]),
      response("c", "2026-12-02", [4, 3, 1]),
    ]);
    expect(drawn(tile("Flow state (avg)"))).toContain("flow-4");
    expect(drawn(tile("Feedback loops (avg)"))).toContain("feedback-2");
    expect(drawn(tile("Cognitive load (avg)"))).toContain("load-1");
  });

  it("puts no mark on the track without answers", () => {
    show([]);
    expect(places("Flow state (avg)")).toEqual([]);
    expect(drawn(tile("Flow state (avg)"))).toEqual(["good-end"]);
  });

  it("shows the chart of the scores from the first answer on", () => {
    const chart = "Score distribution, latest round";
    show([]);
    expect(screen.queryByText(chart)).not.toBeInTheDocument();
    cleanup();
    show([response("a", "2026-12-01", [4, 2, 1])]);
    expect(screen.getByText(chart)).toBeInTheDocument();
  });

  it("stands the sun at the high end, and at the low end for cognitive load", () => {
    show([]);
    const sunFirst = (label: string) => {
      const track = tile(label).querySelector("[data-ruler]")?.parentElement;
      return track?.firstElementChild?.getAttribute("data-ink") === "good-end";
    };
    expect(sunFirst("Flow state (avg)")).toBe(false);
    expect(sunFirst("Feedback loops (avg)")).toBe(false);
    expect(sunFirst("Cognitive load (avg)")).toBe(true);
  });

  it("draws every score of every question, and keeps the digits as their names", () => {
    show([]);
    for (const [name, art] of [
      ["Flow state", "flow"],
      ["Feedback loops", "feedback"],
      ["Cognitive load", "load"],
    ]) {
      const radios = within(screen.getByRole("radiogroup", { name })).getAllByRole("radio");
      expect(radios.map((r) => r.textContent)).toEqual(["1", "2", "3", "4", "5"]);
      expect(radios.map((r) => drawn(r)[0])).toEqual([1, 2, 3, 4, 5].map((n) => `${art}-${n}`));
    }
  });
});
