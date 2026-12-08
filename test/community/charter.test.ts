// @vitest-environment node
/**
 * The community charter (lib/community/charter): a sound sectioned format in
 * our own words, its credit an https link, a reader that keeps a charter to
 * its sections and sizes, the gaps as sentences, and the check the CRUD's
 * `prepare` can call.
 */

import { describe, expect, it } from "vitest";
import {
  CHARTER_CREDIT,
  CHARTER_DRAFT_FORMAT,
  CHARTER_FORMAT,
  charterGapLines,
  charterOf,
  communityCatalogProblem,
} from "@/lib/community/charter";
import { creditUrl, formatProblems, hasPlaceholder } from "@/lib/sectioned/model";
import { COMMUNITY_ITEM_MAX } from "@/lib/stores/workspace-types";

describe("the charter format", () => {
  it("is sound, leads with what it cares about, and every starter has [brackets]", () => {
    expect(formatProblems(CHARTER_FORMAT)).toEqual([]);
    expect(formatProblems(CHARTER_DRAFT_FORMAT)).toEqual([]);
    expect(CHARTER_FORMAT.lead).toBe("domain");
    expect(CHARTER_FORMAT.sections.map((d) => d.id)).toEqual([
      "domain",
      "why",
      "who",
      "practice",
      "aims",
      "ways",
      "not",
      "support",
      "measures",
    ]);
    expect(CHARTER_FORMAT.sections.filter((d) => d.required).map((d) => d.id)).toEqual([
      "domain",
      "why",
      "who",
      "practice",
      "ways",
    ]);
    for (const d of CHARTER_FORMAT.sections) expect(hasPlaceholder(d.starter ?? "")).toBe(true);
    // The draft format reads the one-answer section as a list of one.
    expect(CHARTER_DRAFT_FORMAT.sections[0]).toMatchObject({ id: "domain", kind: "list", max: 1 });
  });

  it("credits Wenger-Trayner's three parts, over https", () => {
    expect(CHARTER_CREDIT.text).toContain("Etienne Wenger-Trayner");
    expect(CHARTER_CREDIT.text).toContain("The wording here is our own.");
    expect(creditUrl(CHARTER_CREDIT)).toMatch(/^https:\/\//);
    expect(CHARTER_FORMAT.credit).toBe(CHARTER_CREDIT);
  });
});

describe("reading a charter", () => {
  it("drops sections it doesn't have, keeps each list to its size and cuts long lines", () => {
    const sections = charterOf({
      sections: {
        domain: [
          { id: "a", text: "One" },
          { id: "b", text: "Two" },
        ],
        why: Array.from({ length: 9 }, (_, i) => ({ id: `w${i}`, text: `Why ${i}` })),
        invented: [{ id: "x", text: "Nope" }],
        practice: [{ id: "p", text: "y".repeat(COMMUNITY_ITEM_MAX + 50) }],
      },
    });
    expect(Object.keys(sections)).toEqual(["domain", "why", "practice"]);
    expect(sections.domain).toEqual([{ id: "a", text: "One" }]);
    expect(sections.why).toHaveLength(6);
    expect(sections.practice[0].text).toHaveLength(COMMUNITY_ITEM_MAX);
  });

  it("names what's still to write", () => {
    expect(charterGapLines({})).toEqual([
      "“What we care about” is empty.",
      "“Why it matters now” is empty.",
      "“Who it's for” is empty.",
      "“What we'll share or build” is empty.",
      "“How we'll run it” is empty.",
    ]);
    const lines = charterGapLines({
      domain: [{ id: "d", text: "Testing" }],
      why: [{ id: "w", text: "Today [what's hard]" }],
      who: [{ id: "o", text: "Testers" }],
      practice: [{ id: "p", text: "A guide" }],
      ways: [{ id: "y", text: "Monthly" }],
    });
    expect(lines).toEqual(["A line in “Why it matters now” still has [brackets] to fill in."]);
  });

  it("checks a stored charter against the format for the CRUD", () => {
    expect(communityCatalogProblem({ sections: {} })).toBeNull();
    expect(communityCatalogProblem({ sections: { why: [{ id: "a", text: "x" }] } })).toBeNull();
    expect(communityCatalogProblem({ sections: { nope: [] } })).toBe(
      'The charter has no section "nope".'
    );
    expect(
      communityCatalogProblem({
        sections: {
          domain: [
            { id: "a", text: "x" },
            { id: "b", text: "y" },
          ],
        },
      })
    ).toBe('"What we care about" holds one answer.');
    expect(
      communityCatalogProblem({
        sections: { why: Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, text: "x" })) },
      })
    ).toBe('"Why it matters now" holds 6 lines at most.');
  });
});
