/**
 * lib/org/moves.ts — who moves between teams, and the reteaming pattern a
 * change looks like (a leaf contract module, frozen after the base).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { movesBetween, suggestPattern, type Placement } from "@/lib/org/moves";

const place = (teams: Record<string, string[]>, loose: string[] = []): Placement => {
  const out = new Map<string, string | null>();
  for (const [team, people] of Object.entries(teams)) for (const p of people) out.set(p, team);
  for (const p of loose) out.set(p, null);
  return out;
};

describe("movesBetween", () => {
  it("lists everyone whose team changed, before's people first", () => {
    const before = place({ A: ["ana", "bo"], B: ["cy"] });
    const after = place({ A: ["ana"], B: ["cy", "bo"], C: ["di"] });
    expect(movesBetween(before, after)).toEqual([
      { person: "bo", from: "A", to: "B" },
      { person: "di", from: null, to: "C" },
    ]);
  });

  it("counts a team named the same, ignoring case and spacing, as no move", () => {
    expect(movesBetween(place({ Alpha: ["ana"] }), place({ " alpha ": ["ana"] }))).toEqual([]);
  });

  it("counts someone missing from a placement as having no team there", () => {
    expect(movesBetween(place({ A: ["ana"] }), place({}))).toEqual([
      { person: "ana", from: "A", to: null },
    ]);
    expect(movesBetween(place({}, ["bo"]), place({}))).toEqual([]);
  });
});

describe("suggestPattern", () => {
  it("is null when nobody moves, one-by-one when one person does", () => {
    const same = place({ A: ["ana", "bo"] });
    expect(suggestPattern(same, same)).toBeNull();
    expect(suggestPattern(place({ A: ["ana"], B: ["bo"] }), place({ A: ["ana", "bo"] }))).toBe(
      "one-by-one"
    );
  });

  it("is merge when two teams end up wholly in one", () => {
    expect(
      suggestPattern(
        place({ A: ["a1", "a2"], B: ["b1", "b2"] }),
        place({ AB: ["a1", "a2", "b1", "b2"] })
      )
    ).toBe("merge");
  });

  it("is grow-and-split when one team's people make two teams of their own", () => {
    expect(
      suggestPattern(
        place({ A: ["a1", "a2", "a3", "a4", "a5", "a6"] }),
        place({ A: ["a1", "a2", "a3"], A2: ["a4", "a5", "a6"] })
      )
    ).toBe("grow-and-split");
  });

  it("is isolation when a group of 4 or fewer from several teams forms a new team", () => {
    expect(
      suggestPattern(
        place({ A: ["a1", "a2", "a3"], B: ["b1", "b2", "b3"] }),
        place({ A: ["a1", "a2"], B: ["b1", "b2"], X: ["a3", "b3"] })
      )
    ).toBe("isolation");
  });

  it("is switch when people swap between teams that were there", () => {
    expect(
      suggestPattern(
        place({ A: ["a1", "a2"], B: ["b1", "b2"] }),
        place({ A: ["a1", "b1"], B: ["a2", "b2"] })
      )
    ).toBe("switch");
  });

  it("is one-by-one when people only join or leave", () => {
    expect(suggestPattern(place({ A: ["a1", "a2"] }), place({ A: ["a1", "a2", "n1", "n2"] }))).toBe(
      "one-by-one"
    );
  });

  it("imports nothing at run time, so the game never loads Reteaming's model", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/org/moves.ts"), "utf8");
    expect(source.match(/^import .*$/gm) ?? []).toEqual([
      'import type { ReteamingPattern } from "@/lib/stores/workspace-types";',
    ]);
  });
});
