/**
 * "Find in the Guide" (lib/scrum-guide/search): the page reads the parts
 * from its own server-rendered HTML and Amr's search_guide from the
 * generated text, and both give the same matches. Also: the best part
 * first, a phrase over loose words, snippets cut to 200 characters, a
 * count of every part that matches (not only the eight listed), and
 * nothing for words it can't match.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { GuideReader } from "@/app/(tools)/scrum-guide/guide-reader";
import {
  NO_GUIDE_MATCH,
  matchCountText,
  sectionsFromDom,
} from "@/app/(tools)/scrum-guide/reader-tools";
import { GUIDE_2020 } from "@/lib/scrum-guide/guide-2020";
import { GUIDE_SECTION_IDS } from "@/lib/scrum-guide/ids";
import {
  GUIDE_SEARCH_MAX,
  GUIDE_SNIPPET_MAX,
  findInGuide,
  guideSearchSections,
  guideWords,
  searchGuide,
} from "@/lib/scrum-guide/search";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

afterEach(cleanup);

const QUERIES = [
  "Sprint Goal",
  "Product Goal",
  "Definition of Done",
  "self-managing",
  "Daily Scrum",
  "timebox",
  "courage",
  "Scrum Master",
  "increment",
  "zzz qqq",
];

describe("searchGuide", () => {
  it("gives the same matches from the rendered page and from the generated text", () => {
    const { container } = render(
      <LiveAnnouncerProvider>
        <GuideReader />
      </LiveAnnouncerProvider>
    );
    const fromDom = sectionsFromDom(container);
    const fromText = guideSearchSections(GUIDE_2020);
    expect(fromDom.map((s) => s.id)).toEqual([...GUIDE_SECTION_IDS]);
    expect(fromDom).toEqual(fromText);
    for (const q of QUERIES) expect(searchGuide(fromDom, q), q).toEqual(searchGuide(fromText, q));
  });

  it("puts the part that names the words first", () => {
    const sections = guideSearchSections(GUIDE_2020);
    expect(searchGuide(sections, "Sprint Goal")[0].sectionId).toBe("sprint-goal");
    expect(searchGuide(sections, "Product Goal")[0].sectionId).toBe("product-goal");
    expect(searchGuide(sections, "Definition of Done")[0].sectionId).toBe("definition-of-done");
    expect(searchGuide(sections, "Daily Scrum")[0].sectionId).toBe("daily-scrum");
  });

  it.each(["15", "10", "2010", "each day"])(
    "finds literal numbers and timebox language for %s",
    (q) => {
      const results = searchGuide(guideSearchSections(GUIDE_2020), q);
      expect(results.some((m) => m.snippet.toLowerCase().includes(q))).toBe(true);
      if (q === "15") expect(results.map((r) => r.sectionId)).toContain("daily-scrum");
    }
  );

  it("keeps to eight matches with short snippets, and finds nothing in stop words", () => {
    const sections = guideSearchSections(GUIDE_2020);
    const many = searchGuide(sections, "Scrum Team");
    expect(many).toHaveLength(GUIDE_SEARCH_MAX);
    for (const m of many) expect(m.snippet.length).toBeLessThanOrEqual(GUIDE_SNIPPET_MAX);
    expect(searchGuide(sections, "the and of")).toEqual([]);
    expect(searchGuide(sections, "zzz qqq")).toEqual([]);
  });

  it("counts every part that matches, beyond the eight it lists", () => {
    const sections = guideSearchSections(GUIDE_2020);
    // Each part searched on its own: whether it matches at all.
    const all = (q: string) => sections.filter((s) => searchGuide([s], q).length > 0).length;
    const goal = findInGuide(sections, "Sprint Goal");
    expect(goal.matches).toEqual(searchGuide(sections, "Sprint Goal"));
    expect(goal.matches).toHaveLength(GUIDE_SEARCH_MAX);
    expect(goal.total).toBe(all("Sprint Goal"));
    expect(goal.total).toBeGreaterThan(GUIDE_SEARCH_MAX);
    expect(findInGuide(sections, "courage").total).toBe(all("courage"));
    expect(findInGuide(sections, "the and of")).toEqual({ matches: [], total: 0 });
  });

  it("says the whole count, and that the list has the best when it is cut", () => {
    expect(matchCountText(8, 24, "Sprint Goal")).toBe(
      "24 parts match “Sprint Goal”; the best 8 are listed."
    );
    expect(matchCountText(3, 3, "timebox")).toBe("3 parts match “timebox”.");
    expect(matchCountText(1, 1, "inspection")).toBe("1 part matches “inspection”.");
    expect(matchCountText(0, 0, "zzz")).toBe(NO_GUIDE_MATCH);
  });

  it("matches word forms and keeps the Guide's own words that retros drop", () => {
    expect(guideWords("Sprints and teams").sort()).toEqual(["sprint", "team"]);
    const fixture = [
      { id: "a", title: "One", text: "Planning the work.\nMore here." },
      { id: "b", title: "Two", text: "Nothing to see." },
    ];
    expect(searchGuide(fixture, "plans").map((m) => m.sectionId)).toEqual(["a"]);
    expect(searchGuide(fixture, "plans")[0].snippet).toBe("Planning the work. More here.");
  });

  it("cuts a long snippet round the first hit, on words", () => {
    const text = `${"lorem ".repeat(80)}target ${"ipsum ".repeat(80)}`;
    const [m] = searchGuide([{ id: "a", title: "T", text }], "target");
    expect(m.snippet.length).toBeLessThanOrEqual(GUIDE_SNIPPET_MAX);
    expect(m.snippet.startsWith("…")).toBe(true);
    expect(m.snippet.endsWith("…")).toBe(true);
    expect(m.snippet).toContain("target");
  });
});
