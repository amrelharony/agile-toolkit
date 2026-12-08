/**
 * lib/scrum-guide/ids.ts — the Guide's 31 parts with its own headings (a
 * contract module, frozen after the base). The headings were copied from
 * the saved page's heading list; this pins their shape so a slip shows.
 */

import { describe, expect, it } from "vitest";
import {
  GUIDE_SECTIONS,
  GUIDE_SECTION_IDS,
  GUIDE_TOP_SECTIONS,
  guideHref,
  guidePlainText,
  guideSection,
  guideWordCount,
  isGuideSectionId,
  type GuideText,
} from "@/lib/scrum-guide/ids";

describe("the Guide's parts", () => {
  it("are the 31 ids in the Guide's order, each once", () => {
    expect(GUIDE_SECTION_IDS).toHaveLength(31);
    expect(new Set(GUIDE_SECTION_IDS).size).toBe(31);
    expect(GUIDE_SECTIONS.map((s) => s.id)).toEqual([...GUIDE_SECTION_IDS]);
  });

  it("have 8 top-level parts, End Note's Acknowledgements an h3 with two h4s under it", () => {
    expect(GUIDE_TOP_SECTIONS.map((s) => s.id)).toEqual([
      "purpose",
      "definition",
      "theory",
      "values",
      "team",
      "events",
      "artifacts",
      "end-note",
    ]);
    expect(guideSection("acknowledgements")).toMatchObject({ level: 3, parent: "end-note" });
    expect(guideSection("people")).toMatchObject({ level: 4, parent: "acknowledgements" });
    expect(guideSection("history")).toMatchObject({ level: 4, parent: "acknowledgements" });
  });

  it("sit one level under a part that comes before them", () => {
    GUIDE_SECTIONS.forEach((s, i) => {
      if (s.parent === null) {
        expect(s.level, s.id).toBe(2);
        return;
      }
      const parentAt = GUIDE_SECTIONS.findIndex((p) => p.id === s.parent);
      expect(parentAt, s.id).toBeGreaterThanOrEqual(0);
      expect(parentAt, s.id).toBeLessThan(i);
      expect(s.level, s.id).toBe(GUIDE_SECTIONS[parentAt].level + 1);
    });
  });

  it("keep the Guide's headings as the page writes them", () => {
    const titles = Object.fromEntries(GUIDE_SECTIONS.map((s) => [s.id, s.title]));
    expect(titles.purpose).toBe("Purpose of the Scrum Guide");
    expect(titles.sprint).toBe("The Sprint");
    expect(titles["planning-what"]).toBe("Topic Two: What can be Done this Sprint?");
    expect(titles["definition-of-done"]).toBe("Commitment: Definition of Done");
    expect(titles.history).toBe("Scrum Guide History");
    for (const s of GUIDE_SECTIONS) expect(s.title, s.id).toBe(s.title.trim());
  });

  it("look up by id, and link to the reader's anchor", () => {
    expect(guideSection("daily-scrum")?.title).toBe("Daily Scrum");
    expect(guideSection("nope")).toBeUndefined();
    expect(guideSection("constructor")).toBeUndefined();
    expect(isGuideSectionId("increment")).toBe(true);
    expect(isGuideSectionId("Increment")).toBe(false);
    expect(isGuideSectionId(3)).toBe(false);
    expect(guideHref("sprint-goal")).toBe("/scrum-guide#sg-sprint-goal");
  });
});

describe("the text a checksum reads", () => {
  const guide: GuideText = {
    title: "A title",
    sections: [
      {
        id: "purpose",
        level: 2,
        title: "Part one",
        blocks: [
          {
            kind: "p",
            runs: [{ text: "Plain and " }, { text: "slanted", em: true }, { text: "." }],
          },
          { kind: "ul", items: [[{ text: "First" }], [{ text: "Second", strong: true }]] },
          { kind: "quote", runs: [{ text: "Quoted", em: true }] },
        ],
      },
      { id: "definition", level: 2, title: "Part two", blocks: [] },
    ],
  };

  it("is the title, then each heading and block on a line, a list item a line", () => {
    expect(guidePlainText(guide)).toBe(
      "A title\nPart one\nPlain and slanted.\nFirst\nSecond\nQuoted\nPart two"
    );
  });

  it("counts words split on whitespace", () => {
    expect(guideWordCount(guidePlainText(guide))).toBe(12);
    expect(guideWordCount("  ")).toBe(0);
  });
});
