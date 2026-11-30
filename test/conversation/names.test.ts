import { describe, expect, it } from "vitest";
import { NAME_LABELS, restoreNames, swapNames } from "@/lib/conversation/names";

/**
 * One name swap for the AI tasks: Coaching Studio's roster names
 * ("Teammate A") and Feedback Studio's For text plus roster ("[name 1]").
 */

const roster = (...names: string[]) => names.map((name) => ({ name }));

describe("NAME_LABELS", () => {
  it("teammate: Teammate A to Z, then a teammate", () => {
    expect(NAME_LABELS.teammate(1)).toBe("Teammate A");
    expect(NAME_LABELS.teammate(2)).toBe("Teammate B");
    expect(NAME_LABELS.teammate(26)).toBe("Teammate Z");
    expect(NAME_LABELS.teammate(27)).toBe("a teammate");
    expect(NAME_LABELS.teammate(0)).toBe("a teammate");
  });

  it("bracket: [name n]", () => {
    expect(NAME_LABELS.bracket(1)).toBe("[name 1]");
    expect(NAME_LABELS.bracket(12)).toBe("[name 12]");
  });
});

describe("swapNames", () => {
  it("swaps roster names for Teammate A, B… by first appearance", () => {
    const out = swapNames(
      ["Sam asked Priya to pair.", "Then Priya and Sam shipped it."],
      roster("Priya", "Sam")
    );
    expect(out.texts).toEqual([
      "Teammate A asked Teammate B to pair.",
      "Then Teammate B and Teammate A shipped it.",
    ]);
    expect(out.map).toEqual({ "Teammate A": "Sam", "Teammate B": "Priya" });
  });

  it('leaves "I will ask the PO" alone for a roster Will (case-sensitive)', () => {
    const out = swapNames(["I will ask the PO.", "Will joined late."], roster("Will"));
    expect(out.texts).toEqual(["I will ask the PO.", "Teammate A joined late."]);
    expect(out.map).toEqual({ "Teammate A": "Will" });
  });

  it("tries the full name first, then each word of 2 letters or more", () => {
    const out = swapNames(
      ["Priya Sharma led it; Priya then asked Sharma's lead.", "J. Li helped, as did J."],
      roster("Priya Sharma", "J. Li")
    );
    expect(out.texts).toEqual([
      "Teammate A led it; Teammate B then asked Teammate C's lead.",
      "Teammate D helped, as did J.",
    ]);
    expect(out.map).toEqual({
      "Teammate A": "Priya Sharma",
      "Teammate B": "Priya",
      "Teammate C": "Sharma",
      "Teammate D": "J. Li",
    });
  });

  it("matches whole words on Unicode letter and digit edges", () => {
    const out = swapNames(
      ["Ana ate a banana with Anabel.", "Zoë said hi to Zoëlle.", "ana2 and Ana"],
      roster("Ana", "Zoë")
    );
    expect(out.texts).toEqual([
      "Teammate A ate a banana with Anabel.",
      "Teammate B said hi to Zoëlle.",
      "ana2 and Teammate A",
    ]);
  });

  it("matches a name with any run of spaces between its words", () => {
    const out = swapNames(["Priya  Sharma\nsaid so"], roster("Priya Sharma"));
    expect(out.texts).toEqual(["Teammate A\nsaid so"]);
    expect(out.map).toEqual({ "Teammate A": "Priya  Sharma" });
  });

  it("keeps a name's stand-in across calls when the texts come in the same order", () => {
    const setup = "Sam is my report.";
    const turn1 = "How is Priya doing?";
    const first = swapNames([setup, turn1], roster("Priya", "Sam"));
    const second = swapNames([setup, turn1, "Sam said Priya helped."], roster("Priya", "Sam"));
    expect(second.texts.slice(0, 2)).toEqual(first.texts);
    expect(second.texts[2]).toBe("Teammate A said Teammate B helped.");
    expect(second.map).toEqual(first.map);
  });

  it("is case-insensitive for a candidate that says so, keeping each spelling apart", () => {
    const out = swapNames(
      ["priya was great. Priya Sharma too. may I?"],
      [{ name: "Priya Sharma", caseSensitive: false }, { name: "May" }],
      { label: NAME_LABELS.bracket }
    );
    expect(out.texts).toEqual(["[name 1] was great. [name 2] too. may I?"]);
    expect(out.map).toEqual({ "[name 1]": "priya", "[name 2]": "Priya Sharma" });
  });

  it("restores a roster name used at the start of a sentence exactly", () => {
    const out = swapNames(["Will you join? Will said yes."], roster("Will"), {
      label: NAME_LABELS.bracket,
    });
    expect(out.texts).toEqual(["[name 1] you join? [name 1] said yes."]);
    expect(restoreNames(out.texts[0], out.map)).toBe("Will you join? Will said yes.");
  });

  it("gives every name after the 26th 'a teammate', which can't be put back", () => {
    const names = Array.from(
      { length: 28 },
      (_, i) => `Person${String.fromCharCode(65 + (i % 26))}${i}`
    );
    const out = swapNames([names.join(" ")], roster(...names));
    const words = out.texts[0].split(" a teammate");
    expect(out.texts[0].startsWith("Teammate A Teammate B")).toBe(true);
    expect(words).toHaveLength(3);
    expect(out.map["Teammate Z"]).toBe(names[25]);
    expect(out.map).not.toHaveProperty("a teammate");
    expect(Object.keys(out.map)).toHaveLength(26);
  });

  it("changes nothing without candidates, and skips blank or one-letter ones", () => {
    expect(swapNames(["Sam and Priya"], [])).toEqual({ texts: ["Sam and Priya"], map: {} });
    expect(swapNames(["A J. B"], roster("", "  ", "A", "J."))).toEqual({
      texts: ["A J. B"],
      map: {},
    });
  });

  it("reads texts that aren't strings as empty", () => {
    const out = swapNames([undefined as unknown as string, "Sam"], roster("Sam"));
    expect(out.texts).toEqual(["", "Teammate A"]);
  });

  it("escapes a name's regex characters", () => {
    const out = swapNames(["Ana (PO) and Ana."], roster("Ana (PO)"));
    expect(out.texts).toEqual(["Teammate A and Teammate B."]);
    expect(out.map).toEqual({ "Teammate A": "Ana (PO)", "Teammate B": "Ana" });
  });
});

describe("restoreNames", () => {
  it("round-trips both label styles", () => {
    const texts = ["Sam asked Priya Sharma.", "Priya said Sam was right."];
    for (const label of [NAME_LABELS.teammate, NAME_LABELS.bracket]) {
      const out = swapNames(texts, roster("Priya Sharma", "Sam"), { label });
      expect(out.texts.map((t) => restoreNames(t, out.map))).toEqual(texts);
    }
  });

  it("puts back the longest label first, and only whole labels", () => {
    const map = { "[name 1]": "Sam", "[name 12]": "Priya", "Teammate A": "Lee" };
    expect(restoreNames("[name 12] met [name 1]", map)).toBe("Priya met Sam");
    expect(restoreNames("Teammate Ab met Teammate A.", map)).toBe("Teammate Ab met Lee.");
  });

  it("never re-reads a restored name as a label", () => {
    const map = { "Teammate A": "Teammate B", "Teammate B": "Sam" };
    expect(restoreNames("Teammate A and Teammate B", map)).toBe("Teammate B and Sam");
  });

  it("leaves text without labels, and an empty map, as they are", () => {
    expect(restoreNames("Nothing to restore", { "Teammate A": "Sam" })).toBe("Nothing to restore");
    expect(restoreNames("Teammate A", {})).toBe("Teammate A");
    expect(restoreNames("", { "Teammate A": "Sam" })).toBe("");
  });
});
