import { describe, expect, it } from "vitest";
import { generateTechRadarPrompts } from "@/lib/ai-prompts/tech-radar";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/** Tech Radar's copyable prompts: the day each blip last moved. */

describe("Tech Radar prompts", () => {
  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("give the day a blip moved by the clock in %s", (zone, movedAt, day) =>
    inZone(zone, () => {
      const [first] = generateTechRadarPrompts({
        blips: [{ id: "b1", name: "Vitest", ring: "trial", quadrant: "tools", movedAt }],
      });
      expect(first.prompt).toContain("| Vitest | trial | Tools | " + day + " |");
    })
  );
});
