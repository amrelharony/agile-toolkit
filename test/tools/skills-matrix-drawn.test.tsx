import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { LevelMark, PairPicture, PersonMark, TargetHeads } from "@/app/(tools)/skills-matrix/marks";
import type { SkillProficiency } from "@/lib/stores/workspace-types";

/** What the matrix draws beside its words is worked out from the ratings. */

const mark = (level: SkillProficiency | null) =>
  render(<LevelMark level={level} />).container.querySelector("svg")!;

/** Where the filled part ends, clockwise from the top of a circle of 16 round (20, 20). */
const filledTo = (level: SkillProficiency) =>
  mark(level)
    .querySelector(".fill-accent")
    ?.getAttribute("d")
    ?.match(/([\d.]+ [\d.]+)Z$/)?.[1];

describe("a level as a circle filled by quarters", () => {
  it("fills a quarter a level: to three, six and nine o'clock, then all of it", () => {
    expect(filledTo(0)).toBeUndefined();
    expect(filledTo(1)).toBe("36 20");
    expect(filledTo(2)).toBe("20 36");
    expect(filledTo(3)).toBe("4 20");
    expect(filledTo(4)).toBe("20 4");
    // Expert has its star; the others show the quarters that are missing.
    expect(mark(4).querySelectorAll(".fill-card")).toHaveLength(2);
    expect(mark(3).querySelectorAll(".fill-card")).toHaveLength(1);
  });

  it("draws Not rated as a dashed ring, which None is not", () => {
    expect(mark(null).querySelector("[stroke-dasharray]")).not.toBeNull();
    expect(mark(null).querySelectorAll("path")).toHaveLength(1);
    expect(mark(0).querySelector("[stroke-dasharray]")).toBeNull();
  });
});

describe("a target as the people it asks for", () => {
  const heads = (atTarget: number, target: number | null) =>
    render(<TargetHeads c={{ atTarget, target }} />).container;

  it("inks who is there and dashes who is missing", () => {
    expect(heads(0, 2).querySelector("[data-tally]")).toHaveAttribute("data-tally", "0/2");
    expect(heads(1, 2).querySelector("[data-tally]")).toHaveAttribute("data-tally", "1/2");
    // More than were asked for still meet it: nobody is missing.
    expect(heads(5, 3).querySelector("[data-tally]")).toHaveAttribute("data-tally", "3/3");
  });

  it("turns to a meter when the heads don't fit, and is nothing without a target", () => {
    const many = heads(3, 12);
    expect(many.querySelector("[data-tally]")).toBeNull();
    expect(many.querySelector<HTMLElement>(".meter-fill")?.style.width).toBe("25%");
    expect(heads(0, null)).toBeEmptyDOMElement();
  });
});

describe("who teaches whom", () => {
  const ana = { id: "a", name: "Ana Costa", onRoster: true, legacyIds: [] };
  const zoe = { id: "z", name: "Zoe", onRoster: false, legacyIds: [] };

  it("shows both people and the level, or a door for help from outside", () => {
    const pair = render(<PairPicture mentor={zoe} learner={ana} outside={false} level={3} />);
    expect(pair.container.textContent).toBe("ZAC");
    expect(pair.container.querySelector("[data-level]")).toHaveAttribute("data-level", "3");
    expect(pair.container.querySelector("[data-ink]")).toBeNull();
    expect(pair.container.querySelector("[data-chosen]")).toBeNull();
    pair.unmount();
    const alone = render(<PairPicture learner={ana} outside level={2} done />);
    expect(alone.container.textContent).toBe("AC");
    expect(alone.container.querySelector('[data-ink="skills-from-outside"]')).not.toBeNull();
    expect(alone.container.querySelector("[data-chosen]")).not.toBeNull();
    // All of it repeats the sentence beside it.
    expect(alone.container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("dashes somebody who isn't on the team, or has left it", () => {
    expect(render(<PersonMark person={zoe} />).container.firstElementChild).toHaveClass(
      "border-dashed"
    );
    expect(render(<PersonMark person={undefined} />).container).toHaveTextContent("?");
    expect(render(<PersonMark person={ana} />).container.querySelector(".border-dashed")).toBe(
      null
    );
  });
});
