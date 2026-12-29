import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  HygieneGauge,
  ScoreKey,
  ScoreTrack,
  completeArt,
  freshArt,
  testedArt,
} from "@/app/(tools)/runbook-scorer/score-art";

const gauge = (value: number | null) =>
  render(<HygieneGauge value={value} />)
    .container.querySelector("[data-gauge]")
    ?.getAttribute("data-gauge");

describe("Runbook scorer: the drawn scores", () => {
  it("runs the gauge from the lowest hygiene there is, 1, to 5, with no needle before a score", () => {
    expect([gauge(1), gauge(3), gauge(5), gauge(null)]).toEqual(["0", "50", "100", "empty"]);
  });

  it("fills a score's track by its digit, and leaves it dashed until there is one", () => {
    const width = (value: number | undefined) =>
      render(<ScoreTrack value={value} fill="bg-accent" />).container.querySelector<HTMLElement>(
        ".meter-fill"
      )?.style.width;
    expect([width(1), width(3), width(5), width(undefined)]).toEqual([
      "20%",
      "60%",
      "100%",
      undefined,
    ]);
  });

  it("has a picture of its own for every answer, and one for none", () => {
    const arts = [
      ...([1, 2, 3, 4, 5] as const).flatMap((n) => [freshArt(n), completeArt(n)]),
      testedArt(true),
      testedArt(false),
    ].map((a) => a.name);
    expect(new Set(arts).size).toBe(12);
    const none = [freshArt(undefined), completeArt(undefined), testedArt(undefined)];
    expect(none.map((a) => a.name)).toEqual(["not-scored", "not-scored", "not-scored"]);
  });

  it("shows the scales once, as a picture only", () => {
    const { container } = render(<ScoreKey />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("button, input, a")).toBeNull();
  });
});
