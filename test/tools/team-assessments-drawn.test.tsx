import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { LevelStair } from "@/app/(tools)/team-assessments/level-stair";
import { InstrumentPicker } from "@/components/assessments/instrument-picker";
import { CHECK_PICTURES } from "@/lib/ink/drawings/options/team-assessments";
import { allChecks } from "../team-assessments/fixtures";

/** Team Assessments' own drawings: a picture per check, and the stair a conflict has climbed. */

describe("Choose a check", () => {
  it("has a picture of its own for every check, and adds no words to a card", async () => {
    const checks = await allChecks();
    expect(checks.map((c) => c.id).filter((id) => !CHECK_PICTURES[id])).toEqual([]);
    expect(new Set(checks.map((c) => CHECK_PICTURES[c.id].name)).size).toBe(checks.length);

    const picker = (art?: Parameters<typeof InstrumentPicker>[0]["art"]) =>
      render(<InstrumentPicker instruments={checks} value={null} onPick={() => {}} art={art} />)
        .container;
    const drawn = picker((c) => CHECK_PICTURES[c.id]);
    const plain = picker();
    expect(drawn.querySelectorAll("li svg.ink-art").length).toBe(checks.length);
    expect(plain.querySelectorAll("li svg.ink-art").length).toBe(0);
    expect(drawn.textContent).toBe(plain.textContent);
  });
});

describe("LevelStair", () => {
  it("fills the steps up to the level, of five", () => {
    const reached = (level: number | null) =>
      render(<LevelStair level={level} />).container.querySelectorAll("[data-reached]").length;
    expect([null, 0, 1, 3, 5, 9].map(reached)).toEqual([0, 0, 1, 3, 5, 5]);
  });
});
