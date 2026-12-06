// @vitest-environment node
/**
 * Team Types' load check: a well-formed instrument on the engine, catalogued
 * for Team Types alone, read the load way (a higher answer means more load,
 * nothing reversed), with half-open bands of our own over the whole scale
 * (Manageable, Stretched, Too much at 2.5 and 3.5) that send a stretched
 * team to the retro and an overloaded one to Reteaming, and statements in
 * our own words that echo none of Psych Safety's.
 */

import { describe, expect, it } from "vitest";
import { instrument } from "@/lib/assessments/instruments/team-load";
import { instrumentMeta, instrumentsFor, loadInstrument } from "@/lib/assessments/catalog";
import { serverInstrument } from "@/lib/assessments/catalog.server";
import { bandOf, instrumentProblems, metaOf } from "@/lib/assessments/instrument";
import { minNFor } from "@/lib/assessments/rounds";
import { TEAM_LOAD_INSTRUMENT_ID } from "@/lib/org/teams";
import { PSYCH_SAFETY_QUESTIONS } from "@/lib/psych-safety/instrument";
import { LOAD_TOO_MUCH_LABEL } from "@/lib/team-topologies/labels";

const bands = instrument.bands!;

describe("the team load check", () => {
  it("passes every engine rule, live round included", () => {
    expect(instrumentProblems(instrument)).toEqual([]);
  });

  it("is Team Types' check, under the id the base names", () => {
    expect(instrument.id).toBe(TEAM_LOAD_INSTRUMENT_ID);
    expect(instrument.toolId).toBe("team-topologies");
    expect(instrument.respondent).toBe("team");
    expect(instrument.sensitive).toBeUndefined();
    expect(instrument.minResponses).toBe(3);
    expect(minNFor(instrument, "team-topologies")).toBe(3);
    expect(instrument.scoring).toEqual({ kind: "mean" });
    expect(instrument.overall).toBe(true);
  });

  it("is catalogued as it is, listed for Team Types only, and on the server", async () => {
    expect(instrumentMeta("team-load")).toEqual(metaOf(instrument));
    expect(instrumentsFor("team-topologies").map((m) => m.id)).toEqual(["team-load"]);
    expect(instrumentsFor("team-assessments").map((m) => m.id)).not.toContain("team-load");
    expect(await loadInstrument("team-load")).toBe(instrument);
    expect(serverInstrument("team-load")).toBe(instrument);
  });

  it("reads the load way: Rarely to Almost always, nothing reversed, four dimensions of two", () => {
    expect(instrument.scale.points.map((p) => p.label)).toEqual([
      "Rarely",
      "Sometimes",
      "Often",
      "Most of the time",
      "Almost always",
    ]);
    expect(instrument.items.every((i) => !i.reversed)).toBe(true);
    expect(instrument.dimensions.map((d) => d.id)).toEqual([
      "scope",
      "waiting",
      "focus",
      "friction",
    ]);
    for (const d of instrument.dimensions) {
      expect(instrument.items.filter((i) => i.dimension === d.id)).toHaveLength(2);
    }
  });

  it("has half-open bands of its own over 1–5, edges at 2.5 and 3.5", () => {
    expect(bands.map((b) => [b.min, b.max, b.label])).toEqual([
      [1, 2.5, "Manageable"],
      [2.5, 3.5, "Stretched"],
      [3.5, 5, "Too much"],
    ]);
    expect(bandOf(bands, 2.49)?.label).toBe("Manageable");
    expect(bandOf(bands, 2.5)?.label).toBe("Stretched");
    expect(bandOf(bands, 3.49)?.label).toBe("Stretched");
    expect(bandOf(bands, 3.5)?.label).toBe("Too much");
    expect(bandOf(bands, 5)?.label).toBe("Too much");
    expect(LOAD_TOO_MUCH_LABEL).toBe(bands[bands.length - 1].label);
  });

  it("sends a stretched team to the retro and an overloaded one to Reteaming", () => {
    expect(bands.map((b) => b.toolId)).toEqual([undefined, "retro", "reteaming"]);
    for (const b of bands) expect(b.next).toBeTruthy();
  });

  it("echoes none of Psych Safety's published statements", () => {
    const theirs = new Set(PSYCH_SAFETY_QUESTIONS.map((q) => q.text.toLowerCase()));
    for (const item of instrument.items) expect(theirs.has(item.text.toLowerCase())).toBe(false);
  });

  it("credits the idea, not the words", () => {
    expect(instrument.credit?.text).toMatch(/team cognitive load in Team Topologies/);
    expect(instrument.credit?.text).toMatch(/questions are our own/);
    expect(instrument.credit?.url).toMatch(/^https:\/\//);
  });
});
