/**
 * The words read off an object (the board as a list, Find, the CSV, the AI
 * prompts, a screen reader's description) are the words the board shows:
 * what stands between a "<" and a ">" in plain text is not a tag.
 */
import { describe, expect, it } from "vitest";
import { describeObject, objectText, searchObjects } from "@/lib/whiteboard/search";
import { objectWords } from "@/lib/whiteboard/object-words";
import { shapeFixture, stickyFixture, tableFixture, textFixture } from "./object-fixtures";

const RULE = "if a < b and c > d then stop";

describe("the words on an object", () => {
  it.each(["rect", "ellipse", "diamond", "triangle"] as const)(
    "keeps every word typed in a %s, tag-like or not",
    (type) => {
      for (const content of [RULE, "<Button> fails", "R&amp;D"]) {
        const o = shapeFixture(type, { content });
        expect(objectWords(o)).toBe(content);
        expect(objectText(o)).toBe(content);
        expect(describeObject(o)).toContain(`: ${content}`);
      }
    }
  );

  it("keeps a plain note's and a plain text box's words as the board shows them", () => {
    for (const o of [stickyFixture({ content: RULE }), textFixture({ content: RULE })]) {
      expect(objectWords(o)).toBe(RULE);
      expect(objectText(o)).toBe(RULE);
      expect(describeObject(o)).toContain(RULE);
    }
  });

  it("still takes the markup off rich text", () => {
    const o = stickyFixture({ content: "<p>Swap &lt;div&gt; for <strong>main</strong></p>" });
    expect(objectWords(o)).toBe("Swap <div> for main");
    expect(objectText(o)).toBe("Swap <div> for main");
  });

  it("keeps a table cell's words", () => {
    const o = tableFixture({ rows: [["Rule", RULE]] });
    expect(objectWords(o)).toBe(`Rule, ${RULE}`);
    expect(objectText(o)).toBe(`[Table]\nRule | ${RULE}`);
  });

  it("finds a box by a word inside the angle brackets", () => {
    const box = shapeFixture("rect", { id: "box", content: RULE });
    expect(searchObjects([box], "b and c").map((h) => h.id)).toEqual(["box"]);
  });
});
