// @vitest-environment node
/**
 * The Johari tab's rules (lib/know-each-other/johari): the seeded word
 * order, the pass-the-phone fold (totals only, a sheet counted once, its
 * words of the set only, at most 4, nobody past 99), the paper counts'
 * checks, the panes from own words plus the team's totals, nothing below
 * KNOW_JOHARI_MIN, and the writes that save own words or totals.
 */

import { describe, expect, it } from "vitest";
import {
  EMPTY_TALLY,
  blankCounts,
  countsTyped,
  foldSheet,
  johariPanes,
  peersOf,
  seededWords,
  tallyReady,
  teamWords,
  validateJohariCounts,
  withPeers,
  withSelfWords,
  withWindow,
  type JohariTally,
} from "@/lib/know-each-other/johari";
import { readKnowProfile } from "@/lib/know-each-other/model";
import { wordSet } from "@/lib/know-each-other/words";
import {
  KNOW_JOHARI_MIN,
  KNOW_MAX,
  type KnowPeers,
  type KnowProfile,
} from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T10:00:00.000Z";
const person = (over: Partial<KnowProfile> = {}): KnowProfile => ({
  id: "know_p1",
  name: "Maya",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const peers = (counts: Record<string, number>, people = 5): KnowPeers => ({
  counts,
  people,
  how: "paper",
  at: AT,
});

describe("seededWords", () => {
  it("gives every word of the set once, in the same order for the same person and set", () => {
    const a = seededWords("know_p1", "with-people");
    expect(a.map((w) => w.id).sort()).toEqual(
      wordSet("with-people")
        .words.map((w) => w.id)
        .sort()
    );
    expect(seededWords("know_p1", "with-people")).toEqual(a);
  });

  it("orders the words differently for someone else", () => {
    const orders = ["know_a", "know_b", "know_c", "know_d"].map((id) =>
      seededWords(id, "with-people")
        .map((w) => w.id)
        .join()
    );
    expect(new Set(orders).size).toBeGreaterThan(1);
  });
});

describe("the pass-the-phone fold", () => {
  it("adds one person and one to each word they picked, nothing else", () => {
    let t: JohariTally = EMPTY_TALLY;
    t = foldSheet(t, ["listener", "fair"], "with-people");
    t = foldSheet(t, ["listener", "honest", "funny"], "with-people");
    expect(t).toEqual({ counts: { listener: 2, fair: 1, honest: 1, funny: 1 }, people: 2 });
    expect(EMPTY_TALLY).toEqual({ counts: {}, people: 0 });
  });

  it("drops words of other sets, repeats and anything past 4", () => {
    const t = foldSheet(
      EMPTY_TALLY,
      ["listener", "listener", "curious", "fair", "funny", "honest", "tactful"],
      "with-people"
    );
    expect(t.people).toBe(1);
    expect(Object.keys(t.counts)).toEqual(["listener", "fair", "funny", "honest"]);
  });

  it("counts nobody for a sheet with no word of the set", () => {
    expect(foldSheet(EMPTY_TALLY, [], "with-people")).toBe(EMPTY_TALLY);
    expect(foldSheet(EMPTY_TALLY, ["curious"], "with-people")).toBe(EMPTY_TALLY);
  });

  it("takes nobody past 99 people", () => {
    const full: JohariTally = { counts: { fair: KNOW_MAX.people }, people: KNOW_MAX.people };
    expect(foldSheet(full, ["fair"], "with-people")).toBe(full);
  });

  it("is ready for its window from KNOW_JOHARI_MIN people", () => {
    expect(KNOW_JOHARI_MIN).toBe(3);
    let t = EMPTY_TALLY;
    for (let i = 0; i < KNOW_JOHARI_MIN - 1; i++) t = foldSheet(t, ["fair"], "with-people");
    expect(tallyReady(t)).toBe(false);
    t = foldSheet(t, ["fair"], "with-people");
    expect(tallyReady(t)).toBe(true);
  });
});

describe("validateJohariCounts", () => {
  const draft = (people: string, counts: Record<string, string>) => ({ people, counts });

  it("takes whole counts up to the people, a blank as none", () => {
    const r = validateJohariCounts(
      draft("5", { listener: "4", fair: "", funny: "0" }),
      "with-people"
    );
    expect(r).toEqual({ ok: true, values: { people: 5, counts: { listener: 4 } } });
  });

  it("refuses people outside 3 to 99", () => {
    for (const p of ["", "2", "100", "4.5", "-3", "x"]) {
      const r = validateJohariCounts(draft(p, { fair: "1" }), "with-people");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.people).toBe("Enter how many people took part, from 3 to 99.");
    }
  });

  it("refuses a count over the people, or one that isn't whole", () => {
    const r = validateJohariCounts(draft("4", { fair: "5", honest: "1.5" }), "with-people");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.fair).toBe("That's more than the 4 people who took part.");
    expect(r.errors.honest).toBe("Enter a whole number, or leave it empty for none.");
  });

  it("refuses more picks than 4 a person, and no picks at all", () => {
    const words = wordSet("with-people").words;
    const many = Object.fromEntries(words.map((w) => [w.id, "3"]));
    const over = validateJohariCounts(draft("3", many), "with-people");
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.errors.total).toBe(
        "That's 36 picks from 3 people. Each person picks up to 4 words, so 12 at most."
      );
    }
    const none = validateJohariCounts(draft("3", {}), "with-people");
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.errors.total).toBe("Enter how many people picked at least one word.");
  });

  it("ignores words of other sets", () => {
    const r = validateJohariCounts(draft("3", { curious: "3", fair: "2" }), "with-people");
    expect(r).toEqual({ ok: true, values: { people: 3, counts: { fair: 2 } } });
  });

  it("knows when anything is typed", () => {
    expect(countsTyped(blankCounts())).toBe(false);
    expect(countsTyped({ people: " ", counts: { fair: "" } })).toBe(false);
    expect(countsTyped({ people: "", counts: { fair: "1" } })).toBe(true);
  });
});

describe("panes from own words plus the team's totals", () => {
  it("puts each word in one pane", () => {
    const win = {
      setId: "with-people" as const,
      self: ["listener", "fair"],
      peers: peers({ listener: 3, honest: 2 }),
    };
    const panes = johariPanes(win)!;
    expect(panes.open.map((w) => w.id)).toEqual(["listener"]);
    expect(panes.hidden.map((w) => w.id)).toEqual(["fair"]);
    expect(panes.blind.map((w) => w.id)).toEqual(["honest"]);
    expect(panes.unknown).toHaveLength(9);
  });

  it("gives nothing below KNOW_JOHARI_MIN people", () => {
    const below = { setId: "with-people" as const, peers: { ...peers({ fair: 1 }), people: 2 } };
    expect(johariPanes(below)).toBeNull();
    expect(teamWords(below)).toEqual([]);
  });

  it("lists the team's words most picked first, then in the set's order", () => {
    const words = teamWords({
      setId: "with-people",
      peers: peers({ fair: 2, listener: 4, honest: 2 }),
    });
    expect(words.map((w) => [w.id, w.count, w.of])).toEqual([
      ["listener", 4, 5],
      ["fair", 2, 5],
      ["honest", 2, 5],
    ]);
  });
});

describe("saving a window", () => {
  it("saves own words, keeping the team's totals, and reads back clean", () => {
    const p = person({ windows: [{ setId: "with-people", peers: peers({ fair: 2 }) }] });
    const next = withSelfWords(p, "with-people", ["fair", "curious", "honest"], LATER);
    expect(next.windows).toEqual([
      { setId: "with-people", self: ["fair", "honest"], peers: peers({ fair: 2 }) },
    ]);
    expect(next.updatedAt).toBe(LATER);
    expect(readKnowProfile(next)).toEqual(next);
  });

  it("saves the team's totals, replacing older ones and keeping own words", () => {
    const p = person({
      windows: [{ setId: "with-people", self: ["fair"], peers: peers({ honest: 3 }) }],
    });
    const fresh = peersOf({ people: 4, counts: { fair: 2 } }, "pass", LATER);
    const next = withPeers(p, "with-people", fresh, LATER);
    expect(next.windows).toEqual([{ setId: "with-people", self: ["fair"], peers: fresh }]);
    expect(readKnowProfile(next)).toEqual(next);
  });

  it("keeps one window per set, each in its place", () => {
    const p = person({
      windows: [
        { setId: "how-i-work", self: ["thorough"] },
        { setId: "with-people", self: ["fair"] },
      ],
    });
    const next = withSelfWords(p, "how-i-work", ["persistent"], LATER);
    expect(next.windows?.map((w) => w.setId)).toEqual(["how-i-work", "with-people"]);
    expect(next.windows?.[0].self).toEqual(["persistent"]);
  });

  it("drops a window left with neither own words nor totals, and the list when empty", () => {
    const p = person({ windows: [{ setId: "with-people", self: ["fair"] }] });
    expect(withSelfWords(p, "with-people", [], LATER).windows).toBeUndefined();
    expect(withWindow(p, "with-people", undefined, LATER).windows).toBeUndefined();
  });
});
