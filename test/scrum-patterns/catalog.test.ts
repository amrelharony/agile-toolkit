// @vitest-environment node
/**
 * lib/scrum-patterns/catalog.ts — what the toolkit says about each Scrum
 * pattern (P3.5's content step): one card per pattern in the index, our
 * own summaries and symptoms within their caps, real tools, signals only
 * the workspace rules can fire, and the "What's the trouble?" chips. The
 * real own-words check is reviewer (b)'s and the owner's; this pins what a
 * test can see.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getToolById } from "@/lib/constants/tools";
import {
  PATTERN_CARD_CAPS,
  PATTERN_TROUBLES,
  PATTERN_TROUBLE_CAPS,
  SCRUM_PATTERN_CATALOG,
  patternCard,
  patternsForSignal,
} from "@/lib/scrum-patterns/catalog";
import { SCRUM_PATTERN_IDS, isPatternId } from "@/lib/scrum-patterns/ids";

const QUOTES = /["“”«»]/;
const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** The signal ids runAntiPatternRules' detectors return (each detector builds `id: "<ID>"`). */
function firingSignals(): Set<string> {
  const src = readFileSync(
    path.resolve(__dirname, "../../src/lib/analytics/anti-patterns.ts"),
    "utf8"
  );
  return new Set(Array.from(src.matchAll(/\bid:\s*"([A-Z_]+)"/g)).map((m) => m[1]));
}

describe("the pattern catalog", () => {
  it("has one card for each of the 31 patterns, in the index's order", () => {
    expect(SCRUM_PATTERN_CATALOG.map((c) => c.id)).toEqual([...SCRUM_PATTERN_IDS]);
  });

  it("keeps every summary within 280 characters, with no quote marks and no patlet", () => {
    for (const c of SCRUM_PATTERN_CATALOG) {
      expect(c.summary.trim().length, c.id).toBeGreaterThan(40);
      expect(c.summary.length, c.id).toBeLessThanOrEqual(PATTERN_CARD_CAPS.summary);
      expect(c.summary, c.id).not.toMatch(QUOTES);
      expect(c.summary, c.id).not.toMatch(/patlet/i);
      expect(c.summary, c.id).toMatch(/\.$/);
    }
  });

  it("gives every pattern 1 to 5 symptoms of at most 80 characters, each once", () => {
    for (const c of SCRUM_PATTERN_CATALOG) {
      expect(c.symptoms.length, c.id).toBeGreaterThanOrEqual(PATTERN_CARD_CAPS.minSymptoms);
      expect(c.symptoms.length, c.id).toBeLessThanOrEqual(PATTERN_CARD_CAPS.symptoms);
      expect(new Set(c.symptoms.map(key)).size, c.id).toBe(c.symptoms.length);
      for (const s of c.symptoms) {
        expect(s.trim(), c.id).toBe(s);
        expect(s.length, `${c.id}: ${s}`).toBeGreaterThan(0);
        expect(s.length, `${c.id}: ${s}`).toBeLessThanOrEqual(PATTERN_CARD_CAPS.symptom);
        expect(s, c.id).not.toMatch(QUOTES);
        expect(s[0], `${c.id}: ${s}`).toBe(s[0].toUpperCase());
      }
    }
  });

  it("writes every summary in words of its own, never another card's", () => {
    expect(new Set(SCRUM_PATTERN_CATALOG.map((c) => key(c.summary))).size).toBe(31);
  });

  it("links up to 4 real tools per pattern, each once", () => {
    for (const c of SCRUM_PATTERN_CATALOG) {
      expect(c.tools.length, c.id).toBeGreaterThan(0);
      expect(c.tools.length, c.id).toBeLessThanOrEqual(PATTERN_CARD_CAPS.tools);
      expect(new Set(c.tools).size, c.id).toBe(c.tools.length);
      for (const t of c.tools) expect(getToolById(t), `${c.id} → ${t}`).toBeDefined();
    }
  });

  it("maps only signals the workspace rules really fire", () => {
    const firing = firingSignals();
    // The six detectors runAntiPatternRules runs (a broken scan would pass vacuously).
    expect(firing.size).toBe(6);
    for (const c of SCRUM_PATTERN_CATALOG) {
      for (const s of c.signals ?? []) expect(firing.has(s), `${c.id} → ${s}`).toBe(true);
    }
  });

  it("maps each firing signal to the patterns P3.5 names", () => {
    expect(patternsForSignal("STALE_IMPEDIMENT")).toEqual(["scrumming-the-scrum"]);
    expect(patternsForSignal("COMMITMENT_EROSION")).toEqual(["yesterdays-weather"]);
    expect(patternsForSignal("VELOCITY_DECLINE_WITH_SCOPE_CREEP")).toEqual([
      "illegitimus-non-interruptus",
      "sprint-goal",
    ]);
    expect(patternsForSignal("BUS_FACTOR_UNDER_TWO")).toEqual([
      "swarming-one-piece-continuous-flow",
      "cross-functional-team",
    ]);
    expect(patternsForSignal("RISK_STACKING")).toEqual(["dependencies-first"]);
    expect(patternsForSignal("TECH_DEBT_ACCELERATING")).toEqual([
      "whack-the-mole",
      "good-housekeeping",
    ]);
    expect(patternsForSignal("LATE_BURN_WITH_BLOCKERS")).toEqual([]);
    expect(patternsForSignal("REFINEMENT_PASS_RATE_LOW")).toEqual([]);
  });

  it("finds a card by id, and nothing for anything else", () => {
    expect(patternCard("kaizen-pulse")?.id).toBe("kaizen-pulse");
    expect(patternCard("nope")).toBeUndefined();
    expect(patternCard("constructor")).toBeUndefined();
  });

  it("imports only types, so it reaches nothing else", () => {
    const src = readFileSync(
      path.resolve(__dirname, "../../src/lib/scrum-patterns/catalog.ts"),
      "utf8"
    );
    const imports = Array.from(src.matchAll(/^import\s.*$/gm)).map((m) => m[0]);
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) expect(line).toMatch(/^import type /);
  });
});

describe("the trouble chips", () => {
  it("offers about a dozen chips, each once", () => {
    expect(PATTERN_TROUBLES.length).toBeGreaterThanOrEqual(10);
    expect(PATTERN_TROUBLES.length).toBeLessThanOrEqual(14);
    expect(new Set(PATTERN_TROUBLES.map((t) => t.id)).size).toBe(PATTERN_TROUBLES.length);
    expect(new Set(PATTERN_TROUBLES.map((t) => key(t.label))).size).toBe(PATTERN_TROUBLES.length);
  });

  it("keeps each label short, in sentence case, with no quote marks", () => {
    for (const t of PATTERN_TROUBLES) {
      expect(t.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(t.label.length, t.id).toBeLessThanOrEqual(PATTERN_TROUBLE_CAPS.label);
      expect(t.label[0], t.id).toBe(t.label[0].toUpperCase());
      expect(t.label, t.id).not.toMatch(QUOTES);
      expect(t.label, t.id).not.toMatch(/[.!?]$/);
    }
  });

  it("points each chip to 2 to 4 real patterns, each once", () => {
    for (const t of PATTERN_TROUBLES) {
      expect(t.patterns.length, t.id).toBeGreaterThanOrEqual(PATTERN_TROUBLE_CAPS.minPatterns);
      expect(t.patterns.length, t.id).toBeLessThanOrEqual(PATTERN_TROUBLE_CAPS.patterns);
      expect(new Set(t.patterns).size, t.id).toBe(t.patterns.length);
      for (const p of t.patterns) expect(isPatternId(p), `${t.id} → ${p}`).toBe(true);
    }
  });

  it("keeps the chips P3.5 drafted", () => {
    const labels = PATTERN_TROUBLES.map((t) => t.label);
    for (const label of [
      "Work arrives mid-sprint",
      "We plan more than we finish",
      "Retros change nothing",
      "Nobody can say the Sprint Goal",
      "We wait on other teams",
      "Too much work in progress",
      "Stakeholders skip the Review",
      "The backlog is a long wish list",
    ]) {
      expect(labels).toContain(label);
    }
  });
});
