// @vitest-environment node
/**
 * Scrum Guide & Patterns' copyable prompts: explain a part of the Guide,
 * compare two patterns, and plan a trial of one. They hold no workspace
 * data and no Guide text: only the part's heading, the patterns' names and
 * the toolkit's own summaries.
 */

import { describe, expect, it } from "vitest";
import { generateScrumGuidePrompts } from "@/lib/ai-prompts/scrum-guide";
import { patternCard } from "@/lib/scrum-patterns/catalog";

describe("generateScrumGuidePrompts", () => {
  const prompts = generateScrumGuidePrompts({
    partId: "sprint-goal",
    patternIds: ["yesterdays-weather", "kaizen-pulse"],
  });

  it("writes the three prompts, in order", () => {
    expect(prompts.map((p) => p.id)).toEqual([
      "scrum-guide-explain",
      "scrum-guide-compare",
      "scrum-guide-trial",
    ]);
  });

  it("names the part by its heading and the Guide's authors", () => {
    expect(prompts[0].prompt).toContain('"Commitment: Sprint Goal", from the 2020 Scrum Guide');
    expect(prompts[0].prompt).toContain("Ken Schwaber and Jeff Sutherland");
  });

  it("compares the two patterns with the toolkit's summaries and plans a trial of the first", () => {
    expect(prompts[1].prompt).toContain(
      `- Yesterday's Weather: ${patternCard("yesterdays-weather")!.summary}`
    );
    expect(prompts[1].prompt).toContain("- Kaizen Pulse:");
    expect(prompts[2].description).toContain("Yesterday's Weather");
    expect(prompts[2].prompt).toContain("A Scrum Book");
  });

  it("leaves out the explain prompt for an unknown part", () => {
    const out = generateScrumGuidePrompts({
      partId: "nope" as never,
      patternIds: ["vision", "sprint-goal"],
    });
    expect(out.map((p) => p.id)).toEqual(["scrum-guide-compare", "scrum-guide-trial"]);
  });
});
