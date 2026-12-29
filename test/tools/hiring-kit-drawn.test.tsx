import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PanelScale, placeScores } from "@/app/(tools)/hiring-kit/candidates/panel-scale";
import {
  InterviewerBadges,
  MinutesMark,
  Weights,
  folderOf,
} from "@/app/(tools)/hiring-kit/hiring-art";
import { FOLDER, FOLDER_DECIDED, FOLDER_OPEN } from "@/lib/ink/drawings/options/hiring-kit";

/** What the Hiring Kit draws from a plan and its scorecards stands where the numbers say. */

const scores = (...means: number[]) =>
  means.map((mean, i) => ({ interviewer: `Person ${i + 1}`, mean }));

describe("the panel's scores on a line from 1 to 4", () => {
  it("puts everybody at their own mean, the ends inside the box", () => {
    const { placed, at } = placeScores(scores(4, 1, 2.5), 332);
    expect(placed.map((p) => [p.name, p.x, p.lane])).toEqual([
      ["Person 2", 16, 0],
      ["Person 3", 166, 0],
      ["Person 1", 316, 0],
    ]);
    expect(at(3)).toBe(216);
    // A score outside the scale stays on the line.
    expect([at(0), at(9)]).toEqual([16, 316]);
  });

  it("stacks equal scores, and counts the ones past the third", () => {
    expect(placeScores(scores(3, 3), 332).placed.map((p) => p.lane)).toEqual([0, 1]);
    const crowd = placeScores(scores(3, 3, 3, 3, 3, 1), 332);
    expect(crowd.placed).toHaveLength(4);
    expect(crowd.more).toEqual([{ x: 216, count: 2 }]);
  });

  it("stacks two that are close only where they'd cover each other", () => {
    const near = scores(2, 2.2);
    expect(placeScores(near, 332).placed.map((p) => p.lane)).toEqual([0, 1]);
    expect(placeScores(near, 632).placed.map((p) => p.lane)).toEqual([0, 0]);
  });

  it("draws no stretch between scores that agree, and is hidden from readers", () => {
    const agreed = render(<PanelScale scores={scores(3, 3)} panel={3} />);
    expect(agreed.container.querySelector("[data-spread]")).toBeNull();
    expect(agreed.container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    agreed.unmount();
    // 320 px wide until it is measured: 2 stands at 112, 4 at 304.
    const apart = render(<PanelScale scores={scores(4, 2)} panel={3} />);
    expect(apart.container.querySelector("[data-spread]")).toHaveAttribute(
      "data-spread",
      "112-304"
    );
  });
});

describe("the plan's small marks", () => {
  const dials = (minutes: number) => {
    const { container, unmount } = render(<MinutesMark minutes={minutes} />);
    const slices = Array.from(container.querySelectorAll("circle[stroke-dasharray]")).map((c) => {
      const [filled, around] = c.getAttribute("stroke-dasharray")!.split(" ").map(Number);
      return Math.round((filled / around) * 100);
    });
    unmount();
    return slices;
  };

  it("fills a dial for every hour, and a slice for the rest", () => {
    expect(dials(45)).toEqual([75]);
    expect(dials(60)).toEqual([100]);
    expect(dials(90)).toEqual([100, 50]);
    expect(dials(480)).toEqual(Array(8).fill(100));
  });

  it("piles up as many weights as the competency counts", () => {
    for (const count of [1, 2, 3]) {
      const { container, unmount } = render(<Weights count={count} />);
      expect(container.querySelectorAll(".ink-paint")).toHaveLength(count);
      expect(container.querySelectorAll("[stroke-dasharray]")).toHaveLength(3 - count);
      unmount();
    }
  });

  it("has a badge for each interviewer, or one empty place", () => {
    const { container, rerender } = render(<InterviewerBadges names={["Sam", "Priya Shah"]} />);
    expect(container.textContent).toBe("SPS");
    rerender(<InterviewerBadges names={[]} />);
    expect(container.textContent).toBe("");
    expect(container.querySelectorAll("circle")).toHaveLength(1);
  });

  it("never shows in the folder which way a decision went", () => {
    const decided = (outcome: "hire" | "no-hire") =>
      folderOf({ decision: { outcome, reason: "Why", at: "2026-12-28T10:00:00.000Z" } });
    expect(decided("hire")).toBe(FOLDER_DECIDED);
    expect(decided("no-hire")).toBe(FOLDER_DECIDED);
    expect(folderOf({ debriefOpenedAt: "2026-12-28T10:00:00.000Z" })).toBe(FOLDER_OPEN);
    expect(folderOf({})).toBe(FOLDER);
  });
});
