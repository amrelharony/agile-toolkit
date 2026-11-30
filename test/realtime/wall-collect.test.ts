import { describe, expect, it } from "vitest";
import { lineFromPost, linesFromPosts } from "@/lib/realtime/wall-room/collect";

/**
 * A wall round's posts as lines for a tool's list: the shared helper lifted
 * from Kickoff's "Collect from the room" (whose tests run it through its own
 * names, unchanged).
 */

const post = (text: string, merged: string[] = []) => ({ text, votes: 0, merged });

describe("lineFromPost", () => {
  it("is the post's text, then what was merged into it as (also: …)", () => {
    expect(lineFromPost(post("Fewer meetings"), 200)).toBe("Fewer meetings");
    expect(
      lineFromPost(post("Fewer meetings", ["No Friday meetings", "Shorter standups"]), 200)
    ).toBe("Fewer meetings (also: No Friday meetings; Shorter standups)");
  });

  it("is one line, with runs of spaces and line breaks as one space", () => {
    expect(lineFromPost(post("  Pair  on\nbugs  "), 200)).toBe("Pair on bugs");
  });

  it("cuts to max with an ellipsis, never splitting an emoji", () => {
    const cut = lineFromPost(post("a".repeat(30)), 10);
    expect(cut).toBe(`${"a".repeat(9)}…`);
    expect(cut).toHaveLength(10);
    const emoji = lineFromPost(post(`${"a".repeat(8)}😀😀😀`), 10);
    expect(emoji.length).toBeLessThanOrEqual(10);
    expect(emoji.endsWith("…")).toBe(true);
    expect(emoji).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    // Exactly at max: kept whole.
    expect(lineFromPost(post("b".repeat(10)), 10)).toBe("b".repeat(10));
  });
});

describe("linesFromPosts", () => {
  const posts = [
    post("Ship smaller"),
    post("Fewer meetings", ["No meetings on Friday"]),
    post("ship   SMALLER"),
    post("   "),
    post("Pair on bugs"),
  ];

  it("keeps the posts' order, without blanks or repeats (case and spaces ignored)", () => {
    expect(linesFromPosts(posts, [], 10, 200)).toEqual({
      texts: ["Ship smaller", "Fewer meetings (also: No meetings on Friday)", "Pair on bugs"],
      left: 0,
    });
  });

  it("leaves out lines the list already holds", () => {
    expect(linesFromPosts(posts, ["  pair ON bugs"], 10, 200).texts).toEqual([
      "Ship smaller",
      "Fewer meetings (also: No meetings on Friday)",
    ]);
  });

  it("takes only as many as there is room for, and counts the rest", () => {
    expect(linesFromPosts(posts, [], 2, 200)).toEqual({
      texts: ["Ship smaller", "Fewer meetings (also: No meetings on Friday)"],
      left: 1,
    });
    expect(linesFromPosts(posts, [], 0, 200)).toEqual({ texts: [], left: 3 });
  });

  it("reads a room that isn't a whole number of lines safely", () => {
    expect(linesFromPosts(posts, [], -2, 200)).toEqual({ texts: [], left: 3 });
    expect(linesFromPosts(posts, [], Number.NaN, 200)).toEqual({ texts: [], left: 3 });
    expect(linesFromPosts(posts, [], 1.7, 200).texts).toHaveLength(1);
  });

  it("compares lines after the cut, so two long posts that cut alike count once", () => {
    const long = [post(`${"x".repeat(20)} one`), post(`${"x".repeat(20)} two`)];
    expect(linesFromPosts(long, [], 5, 10).texts).toEqual([`${"x".repeat(9)}…`]);
  });

  it("has nothing to give from no posts", () => {
    expect(linesFromPosts([], ["a"], 5, 200)).toEqual({ texts: [], left: 0 });
  });
});
