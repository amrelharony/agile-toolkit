// @vitest-environment node
/**
 * lib/scrum-guide/notes.ts — the toolkit's notes on the 2020 Scrum Guide
 * (P3.5's content step): one per part that has something to add, keyed by
 * the Guide's own part ids, with the 2020 changes on the parts they belong
 * to, in our own words and within their caps, and only real tools and
 * patterns.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getToolById } from "@/lib/constants/tools";
import { GUIDE_SECTION_IDS, isGuideSectionId } from "@/lib/scrum-guide/ids";
import {
  GUIDE_NOTES,
  GUIDE_NOTE_CAPS,
  GUIDE_REVISIONS_URL,
  guideNote,
  type GuideNote,
} from "@/lib/scrum-guide/notes";
import { isPatternId } from "@/lib/scrum-patterns/ids";

const entries = Object.entries(GUIDE_NOTES) as [string, GuideNote][];

describe("the toolkit's notes on the Guide", () => {
  it("keys every note by one of the Guide's parts, in the Guide's order", () => {
    for (const [id] of entries) expect(isGuideSectionId(id), id).toBe(true);
    const order = GUIDE_SECTION_IDS.filter((id) => Object.hasOwn(GUIDE_NOTES, id));
    expect(entries.map(([id]) => id)).toEqual(order);
    expect(entries.length).toBeGreaterThanOrEqual(20);
  });

  it("has something to say in every note", () => {
    for (const [id, n] of entries) {
      expect(Boolean(n.new2020) || n.tools.length > 0 || n.patterns.length > 0, id).toBe(true);
    }
  });

  it("says what changed in 2020 on the six parts it changed, within 200 characters", () => {
    const changed = entries.filter(([, n]) => n.new2020 !== undefined).map(([id]) => id);
    expect(changed.sort()).toEqual(
      ["artifacts", "daily-scrum", "developers", "planning-why", "product-goal", "team"].sort()
    );
    for (const [id, n] of entries) {
      if (n.new2020 === undefined) continue;
      expect(n.new2020.length, id).toBeLessThanOrEqual(GUIDE_NOTE_CAPS.new2020);
      expect(n.new2020, id).toMatch(/^New in 2020: [A-Za-z]/);
      expect(n.new2020, id).toMatch(/\.$/);
      expect(n.new2020, id).not.toMatch(/["“”]/);
    }
    expect(GUIDE_NOTES.team?.new2020).toMatch(/self-managing/);
    expect(GUIDE_NOTES.developers?.new2020).toMatch(/Developers/);
    expect(GUIDE_NOTES["planning-why"]?.new2020).toMatch(/third topic/);
    expect(GUIDE_NOTES["daily-scrum"]?.new2020).toMatch(/three Daily Scrum questions/);
    expect(GUIDE_NOTES.artifacts?.new2020).toMatch(/commitment/);
    expect(GUIDE_NOTES["product-goal"]?.new2020).toMatch(/Product Goal/);
  });

  it("links the scrumguides.org revisions page", () => {
    expect(GUIDE_REVISIONS_URL).toBe("https://scrumguides.org/revisions.html");
  });

  it("names up to 4 real tools and up to 4 known patterns per note, each once", () => {
    for (const [id, n] of entries) {
      expect(n.tools.length, id).toBeLessThanOrEqual(GUIDE_NOTE_CAPS.tools);
      expect(new Set(n.tools).size, id).toBe(n.tools.length);
      for (const t of n.tools) expect(getToolById(t), `${id} → ${t}`).toBeDefined();
      expect(n.patterns.length, id).toBeLessThanOrEqual(GUIDE_NOTE_CAPS.patterns);
      expect(new Set(n.patterns).size, id).toBe(n.patterns.length);
      for (const p of n.patterns) expect(isPatternId(p), `${id} → ${p}`).toBe(true);
    }
  });

  it("finds a part's note, and nothing for a part without one or anything else", () => {
    expect(guideNote("daily-scrum")).toBe(GUIDE_NOTES["daily-scrum"]);
    expect(guideNote("people")).toBeUndefined();
    expect(guideNote("toString")).toBeUndefined();
    expect(guideNote("nope")).toBeUndefined();
  });

  it("imports only types, so the server-rendered Reader loads no catalog through it", () => {
    const src = readFileSync(path.resolve(__dirname, "../../src/lib/scrum-guide/notes.ts"), "utf8");
    const imports = Array.from(src.matchAll(/^import\s.*$/gm)).map((m) => m[0]);
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) expect(line).toMatch(/^import type /);
  });
});
