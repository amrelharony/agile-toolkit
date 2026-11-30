/**
 * lib/scrum-patterns/ids.ts — the 31 Scrum patterns the toolkit names, with
 * their pages on scrumbook.org (a contract module, frozen after the base).
 * The addresses were copied from the site's index, never guessed: the
 * checked ones are pinned here, so a slip shows.
 */

import { describe, expect, it } from "vitest";
import {
  SCRUM_PATTERNS_INDEX,
  SCRUM_PATTERN_IDS,
  SCRUM_PATTERN_LANGUAGES,
  isPatternId,
} from "@/lib/scrum-patterns/ids";

describe("the Scrum patterns index", () => {
  it("names 31 patterns, each once, in the index's order", () => {
    expect(SCRUM_PATTERNS_INDEX).toHaveLength(31);
    expect(SCRUM_PATTERN_IDS).toHaveLength(31);
    expect(new Set(SCRUM_PATTERN_IDS).size).toBe(31);
    expect(SCRUM_PATTERNS_INDEX.map((p) => p.id)).toEqual([...SCRUM_PATTERN_IDS]);
    expect(new Set(SCRUM_PATTERNS_INDEX.map((p) => p.name)).size).toBe(31);
    expect(new Set(SCRUM_PATTERNS_INDEX.map((p) => p.url)).size).toBe(31);
  });

  it("makes each id from its name", () => {
    for (const p of SCRUM_PATTERNS_INDEX) {
      const id = p.name
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      expect(p.id, p.name).toBe(id);
      expect(p.id).toMatch(/^[a-z][a-z0-9-]{0,59}$/);
    }
  });

  it("links every pattern to a page on scrumbook.org", () => {
    for (const p of SCRUM_PATTERNS_INDEX) {
      expect(p.url, p.id).toMatch(/^https:\/\/scrumbook\.org\/[a-z0-9/-]+\.html$/);
      expect(SCRUM_PATTERN_LANGUAGES, p.id).toContain(p.language);
    }
  });

  it("keeps the irregular addresses the index gives", () => {
    const url = Object.fromEntries(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p.url]));
    expect(url["yesterdays-weather"]).toBe(
      "https://scrumbook.org/value-stream/estimation-points/yesterday-s-weather.html"
    );
    expect(url["kaizen-pulse"]).toBe(
      "https://scrumbook.org/product-organization-pattern-language/kaizen-pulse.html"
    );
    expect(url["swarming-one-piece-continuous-flow"]).toBe(
      "https://scrumbook.org/product-organization-pattern-language/development-team/swarming--one-piece-continuous-flow.html"
    );
    expect(url["illegitimus-non-interruptus"]).toBe(
      "https://scrumbook.org/product-organization-pattern-language/illegitimus-non-interruptus.html"
    );
    expect(url["emergency-procedure"]).toBe(
      "https://scrumbook.org/product-organization-pattern-language/emergency-procedure.html"
    );
    expect(url["happiness-metric"]).toBe(
      "https://scrumbook.org/retrospective-pattern-language/happiness-metric.html"
    );
    expect(url["sprint-goal"]).toBe("https://scrumbook.org/value-stream/sprint-goal.html");
    expect(Object.values(url)).not.toContain(
      "https://scrumbook.org/value-stream/estimation-points/yesterdays-weather.html"
    );
  });

  it("names the language the index lists each under, whatever its address says", () => {
    const of = (id: string) => SCRUM_PATTERNS_INDEX.find((p) => p.id === id)!;
    expect(of("happiness-metric").language).toBe("Product Organization Pattern Language");
    expect(of("involve-the-managers").language).toBe("Product Organization Pattern Language");
    expect(of("yesterdays-weather").language).toBe("Value Stream Pattern Language");
  });

  it("tells a pattern id from anything else", () => {
    expect(isPatternId("small-teams")).toBe(true);
    expect(isPatternId("Small Teams")).toBe(false);
    expect(isPatternId("pattern-1")).toBe(false);
    expect(isPatternId(undefined)).toBe(false);
  });
});
