import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  SentimentRail,
  StakeholderDot,
  gapArrow,
  sentimentDot,
} from "@/app/(tools)/stakeholder-map/sentiment";
import { SENTIMENTS, type Sentiment } from "@/app/(tools)/stakeholder-map/model";

/** What the Stakeholder Map draws beside its words follows from the sentiments. */

const rail = (now: Sentiment | null, need: Sentiment | null) => {
  const { container } = render(<SentimentRail now={now} need={need} />);
  const faces = Array.from(container.querySelectorAll("[data-mood]"));
  const ringed = (selector: string) =>
    faces.findIndex((f) => f.closest("[data-step]")!.querySelector(selector) !== null);
  return {
    moods: faces.map((f) => f.getAttribute("data-mood")).join(""),
    now: ringed(".border-text"),
    need: ringed(".border-dashed"),
    faint: container.querySelectorAll(".opacity-40").length,
    arrow: container.querySelectorAll("svg:not([data-mood]) path").length > 0,
  };
};

describe("the rail from blocker to champion", () => {
  it("rings the face now and the one needed, with an arrow between them", () => {
    expect(rail("blocker", "supporter")).toEqual({
      moods: "12345",
      now: 0,
      need: 3,
      faint: 3,
      arrow: true,
    });
    // Warmer than needed: the same rail, read the other way.
    expect(rail("champion", "neutral")).toMatchObject({ now: 4, need: 2, arrow: true });
  });

  it("has no arrow on target, nor while either is not set", () => {
    expect(rail("neutral", "neutral")).toMatchObject({ now: 2, need: 2, faint: 4, arrow: false });
    expect(rail("skeptic", null)).toMatchObject({ now: 1, need: -1, arrow: false });
    expect(rail(null, "champion")).toMatchObject({ now: -1, need: 4, arrow: false });
    expect(rail(null, null)).toMatchObject({ now: -1, need: -1, faint: 5, arrow: false });
  });

  it("makes the arrow as long as the gap, one face a step, and turns it when past", () => {
    // Faces stand 40 apart, the first with its middle at 20.
    expect(gapArrow("blocker", "champion")).toEqual({ from: 20, to: 180 });
    expect(gapArrow("supporter", "champion")).toEqual({ from: 140, to: 180 });
    expect(gapArrow("champion", "neutral")).toEqual({ from: 180, to: 100 });
    expect(gapArrow("skeptic", "skeptic")).toBeNull();
  });
});

describe("somebody's dot", () => {
  it("looks different for every sentiment, and for none", () => {
    const looks = [...SENTIMENTS, null].map(sentimentDot);
    expect(new Set(looks).size).toBe(6);
  });

  it("has the initials the map writes in it, and says nothing itself", () => {
    const { container } = render(
      <StakeholderDot stakeholder={{ name: "Marco Ruiz", currentSentiment: "blocker" }} />
    );
    expect(container).toHaveTextContent(/^MR$/);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstElementChild).toHaveClass("bg-danger");
  });
});
