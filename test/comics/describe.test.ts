// @vitest-environment node
/**
 * A story in a line (lib/comics/describe): the field note's first sentence for
 * the feed, and cut to what a search result shows for the page's meta
 * description and its structured data.
 */

import { describe, expect, it } from "vitest";
import { DESCRIPTION_MAX, firstSentence, storyDescription } from "@/lib/comics/describe";

/** Half an emoji left behind: a high surrogate with no low one after it, or the reverse. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

describe("firstSentence", () => {
  it.each([
    ["Write it down. Then leave.", "Write it down."],
    ["Ask first! Then act.", "Ask first!"],
    ["Who owns it? Nobody knows.", "Who owns it?"],
    ["Wait for it… then speak.", "Wait for it…"],
    ["Wait for it... then speak.", "Wait for it..."],
    ["One sentence with no end", "One sentence with no end"],
    ["Ends at the end.", "Ends at the end."],
  ])("reads %j as %j", (text, expected) => {
    expect(firstSentence(text)).toBe(expected);
  });

  it("keeps a closing quote or bracket with its sentence", () => {
    expect(firstSentence('She said "not yet." Then she left.')).toBe('She said "not yet."');
    expect(firstSentence("She said “not yet.” Then she left.")).toBe("She said “not yet.”");
    expect(firstSentence("Plan it (all of it.) Then go.")).toBe("Plan it (all of it.)");
  });

  it("doesn't end a sentence inside a number or a name", () => {
    expect(firstSentence("It took 3.5 days. Then more.")).toBe("It took 3.5 days.");
    expect(firstSentence("Open agile.amrelharony.com first. Then read.")).toBe(
      "Open agile.amrelharony.com first."
    );
  });

  it("collapses spaces and line breaks, and trims", () => {
    expect(firstSentence("  Hand the work\n over   in words.\n\nThen go.  ")).toBe(
      "Hand the work over in words."
    );
    expect(firstSentence("  \n ")).toBe("");
  });

  it("ends a sentence at an abbreviation followed by a space: a known limit", () => {
    expect(firstSentence("Name one thing, e.g. a list. Then go.")).toBe("Name one thing, e.g.");
  });
});

describe("storyDescription", () => {
  it("is at most 160 characters", () => {
    expect(DESCRIPTION_MAX).toBe(160);
  });

  it("is the first sentence alone when it fits", () => {
    expect(
      storyDescription("Write it down before you leave. The next person will thank you.")
    ).toBe("Write it down before you leave.");
    expect(storyDescription("")).toBe("");
  });

  it("keeps a sentence of exactly 160 characters whole", () => {
    const text = `${"abcd ".repeat(31)}abcd.`;
    expect(text).toHaveLength(160);
    expect(storyDescription(`${text} And more.`)).toBe(text);
  });

  it("cuts a 161-character sentence on a word, with an ellipsis", () => {
    const text = `${"abcd ".repeat(31)}abcde.`;
    expect(text).toHaveLength(161);
    const cut = storyDescription(text);
    expect(cut).toBe(`${"abcd ".repeat(30)}abcd…`);
    expect(cut.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it("cuts at a space as late as the 160th character, leaving room for the ellipsis", () => {
    const text = `${"x".repeat(159)} tail word.`;
    const cut = storyDescription(text);
    expect(cut).toBe(`${"x".repeat(159)}…`);
    expect(cut).toHaveLength(DESCRIPTION_MAX);
  });

  it("drops a comma or dash left before the cut", () => {
    const text = `${"abcd ".repeat(30)}abcd, efghij klmnop.`;
    expect(storyDescription(text)).toBe(`${"abcd ".repeat(30)}abcd…`);
    const dashed = `${"abcd ".repeat(30)}abcd — efghij klmnop.`;
    expect(storyDescription(dashed)).toBe(`${"abcd ".repeat(30)}abcd…`);
  });

  it("cuts one unbroken 300-character word mid-word", () => {
    const cut = storyDescription("x".repeat(300));
    expect(cut).toBe(`${"x".repeat(159)}…`);
    expect(cut).toHaveLength(DESCRIPTION_MAX);
  });

  it("cuts mid-word rather than leave a word or two when the only space is early", () => {
    const cut = storyDescription(`See ${"x".repeat(300)}`);
    expect(cut).toBe(`See ${"x".repeat(155)}…`);
    expect(cut).toHaveLength(DESCRIPTION_MAX);
  });

  it("never cuts through an emoji", () => {
    const cut = storyDescription("😀".repeat(100));
    expect(cut).toBe(`${"😀".repeat(79)}…`);
    expect(cut).not.toMatch(LONE_SURROGATE);
    expect(cut.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it("takes a shorter limit", () => {
    expect(storyDescription("Hand the work over in words the next person can act on.", 20)).toBe(
      "Hand the work over…"
    );
  });
});
