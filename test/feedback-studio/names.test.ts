// @vitest-environment node
/**
 * Names out of a note before the rewrite, and back after
 * (lib/feedback-studio/names, on the base's swapNames): the For text in any
 * case with its words, roster names as spelt, stable "[name n]" stand-ins
 * across the parts, a round trip back to the exact text, and a placeholder
 * the map doesn't know.
 */

import { describe, expect, it } from "vitest";
import { maskNames, unknownPlaceholder, unmaskNames } from "@/lib/feedback-studio/names";

const parts = (...texts: string[]) => texts.map((text, i) => ({ id: `p${i}`, text }));

describe("maskNames", () => {
  it("masks the For name and each of its words, in any case", () => {
    const m = maskNames(parts("priya sharma joined late", "Sharma asked twice", "PRIYA said so"), {
      forName: "Priya Sharma",
      roster: [],
    });
    expect(m.parts.map((p) => p.text)).toEqual([
      "[name 1] joined late",
      "[name 2] asked twice",
      "[name 3] said so",
    ]);
    expect(m.names).toEqual({
      "[name 1]": "priya sharma",
      "[name 2]": "Sharma",
      "[name 3]": "PRIYA",
    });
  });

  it("masks team members as the team list spells them, so 'may' isn't May", () => {
    const m = maskNames(parts("May said we may ship", "Will you ask? I will ask the PO."), {
      roster: ["May Chen", "Will"],
    });
    expect(m.parts[0].text).toBe("[name 1] said we may ship");
    expect(m.parts[1].text).toBe("[name 2] you ask? I will ask the PO.");
  });

  it("keeps a name's stand-in through every part, and keeps the ids", () => {
    const m = maskNames(parts("Lee spoke", "then Lee left", "Sam stayed"), {
      roster: ["Lee", "Sam"],
    });
    expect(m.parts.map((p) => p.id)).toEqual(["p0", "p1", "p2"]);
    expect(m.parts.map((p) => p.text)).toEqual([
      "[name 1] spoke",
      "then [name 1] left",
      "[name 2] stayed",
    ]);
  });

  it("never masks inside a word", () => {
    const m = maskNames(parts("Banana planning"), { roster: ["Ana"] });
    expect(m.parts[0].text).toBe("Banana planning");
    expect(m.names).toEqual({});
  });
});

describe("unmaskNames", () => {
  it("puts the exact text back, round trip", () => {
    const original = parts("Priya spoke over Lee", "Lee stopped");
    const m = maskNames(original, { forName: "lee", roster: ["Priya"] });
    expect(m.parts.map((p) => unmaskNames(p.text, m.names))).toEqual(original.map((p) => p.text));
  });

  it("spots a placeholder the map doesn't know", () => {
    const names = { "[name 1]": "Lee" };
    expect(unknownPlaceholder("Ask [name 1] first", names)).toBe(false);
    expect(unknownPlaceholder("Ask [name 2] first", names)).toBe(true);
    expect(unknownPlaceholder("No names here", names)).toBe(false);
  });
});
