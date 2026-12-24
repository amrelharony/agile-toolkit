// @vitest-environment node
/**
 * Scrum Guide & Patterns' pure modules: the pattern log's reader (unknown
 * patterns, statuses and links dropped, one mark per pattern with a real
 * mark over an example, notes cut, bad days repaired), its changes (a real
 * mark replacing an example, the same status changing nothing, notes, look
 * backs and links), the matcher without AI and `cleanMatches`, the signal
 * mapping (only signals the rules can fire), and the Markdown.
 */

import { describe, expect, it } from "vitest";
import type { AntiPatternId } from "@/lib/analytics/anti-patterns";
import { SCRUM_PATTERN_CATALOG, patternsForSignal } from "@/lib/scrum-patterns/catalog";
import { SCRUM_PATTERNS_CREDIT } from "@/lib/scrum-patterns/credit";
import { SCRUM_PATTERN_IDS } from "@/lib/scrum-patterns/ids";
import { MATCH_MAX, cleanMatches, matchPatterns } from "@/lib/scrum-patterns/match";
import {
  PATTERN_NOTE_MAX,
  daysBetween,
  emptyPatternLog,
  findPatternLog,
  fitsPatternLog,
  markFor,
  patternDay,
  readPatternLog,
  realMarks,
  sentToRetro,
  validatePatternNote,
  withMarkPatch,
  withStatus,
  withoutMark,
} from "@/lib/scrum-patterns/model";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import type { GuideText } from "@/lib/scrum-guide/ids";
import { partToMarkdown, patternsToMarkdown } from "@/app/(tools)/scrum-guide/markdown";
import { buildExample } from "@/app/(tools)/scrum-guide/example";
import {
  SCRUM_PATTERN_LOG_ID,
  type RetroBoard,
  type ScrumPatternLog,
  type ScrumPatternMark,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";
const mark = (over: Partial<ScrumPatternMark> = {}): ScrumPatternMark => ({
  id: "smark_a",
  patternId: "yesterdays-weather",
  status: "trying",
  since: "2026-11-01",
  updatedAt: AT,
  ...over,
});
const log = (marks: ScrumPatternMark[]): ScrumPatternLog => ({
  id: SCRUM_PATTERN_LOG_ID,
  marks,
  createdAt: AT,
  updatedAt: AT,
});

describe("readPatternLog", () => {
  it("is null for anything but a log, and always has the singleton id", () => {
    expect(readPatternLog(null)).toBeNull();
    expect(readPatternLog([])).toBeNull();
    expect(readPatternLog({ id: "other", marks: [] })?.id).toBe(SCRUM_PATTERN_LOG_ID);
    expect(findPatternLog([{ id: "x" }, log([mark()])])?.marks).toHaveLength(1);
    expect(findPatternLog(undefined)).toBeNull();
  });

  it("drops unknown patterns and statuses, and links that aren't Retro Actions", () => {
    const read = readPatternLog({
      ...log([]),
      marks: [
        mark({ id: "a", patternId: "made-up" }),
        { ...mark({ id: "b", patternId: "kaizen-pulse" }), status: "maybe" },
        mark({
          id: "c",
          patternId: "sprint-goal",
          sentTo: [
            { route: "impediment", targetId: "i1", at: AT },
            { route: "retro-action", targetId: "card1", at: AT },
          ],
        }),
        "junk",
      ],
    })!;
    expect(read.marks.map((m) => m.patternId)).toEqual(["sprint-goal"]);
    expect(read.marks[0].sentTo).toEqual([{ route: "retro-action", targetId: "card1", at: AT }]);
  });

  it("keeps one mark per pattern: a real one over an example, else the newest", () => {
    const read = readPatternLog(
      log([
        mark({
          id: exampleId("x"),
          patternId: "kaizen-pulse",
          updatedAt: "2026-11-30T00:00:00.000Z",
        }),
        mark({ id: "real", patternId: "kaizen-pulse", status: "using" }),
        mark({ id: "old", patternId: "vision", updatedAt: "2026-11-01T00:00:00.000Z" }),
        mark({ id: "new", patternId: "vision", updatedAt: "2026-11-25T00:00:00.000Z" }),
      ])
    )!;
    expect(read.marks.map((m) => m.id)).toEqual(["real", "new"]);
  });

  it("cuts notes to the capture cap and repairs bad days and times", () => {
    const read = readPatternLog(
      log([
        {
          ...mark({ note: "n".repeat(900), reviewedAt: "2026-02-31" }),
          since: "nope",
          updatedAt: "2026-11-21T10:00:00Z",
        },
      ])
    )!;
    const m = read.marks[0];
    expect(m.note).toHaveLength(PATTERN_NOTE_MAX);
    expect(m.since).toBe("2026-11-21");
    expect(m.updatedAt).toBe("2026-11-21T10:00:00.000Z");
    expect(m).not.toHaveProperty("reviewedAt");
  });

  it("gives a mark without an id, or with a repeated one, its own", () => {
    const read = readPatternLog(
      log([
        { ...mark({ patternId: "vision" }), id: "" },
        mark({ id: "same", patternId: "sprint-goal" }),
        mark({ id: "same", patternId: "small-items" }),
      ])
    )!;
    const ids = read.marks.map((m) => m.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe("smark_vision");
  });
});

describe("changing marks", () => {
  const at = { today: "2026-12-01", now: "2026-12-01T10:00:00.000Z", id: "smark_new" };

  it("adds a mark, starts a new since on a new status, and changes nothing for the same one", () => {
    const one = withStatus(emptyPatternLog(AT), "vision", "trying", at);
    expect(markFor(one, "vision")).toMatchObject({ id: "smark_new", since: "2026-12-01" });
    expect(withStatus(one, "vision", "trying", at)).toBe(one);
    const later = withStatus(one, "vision", "using", { ...at, today: "2026-12-20" });
    expect(markFor(later, "vision")).toMatchObject({ status: "using", since: "2026-12-20" });
  });

  it("drops the look-back day when the status changes, keeping the note and links", () => {
    const sentTo = [{ route: "retro-action" as const, targetId: "c1", at: AT }];
    const start = log([mark({ reviewedAt: "2026-11-03", note: "Plan to last sprint", sentTo })]);
    // Trying, looked back on 3 Nov, set aside, then tried again on 1 Dec.
    const aside = withStatus(start, "yesterdays-weather", "not-now", {
      ...at,
      today: "2026-11-10",
    });
    expect(markFor(aside, "yesterdays-weather")).not.toHaveProperty("reviewedAt");
    const again = withStatus(aside, "yesterdays-weather", "trying", at);
    const m = markFor(again, "yesterdays-weather")!;
    expect(m).toMatchObject({
      id: "smark_a",
      status: "trying",
      since: "2026-12-01",
      note: "Plan to last sprint",
      sentTo,
    });
    expect(m).not.toHaveProperty("reviewedAt");
    // The same status again keeps it.
    expect(withStatus(start, "yesterdays-weather", "trying", at)).toBe(start);
  });

  it("replaces an example mark with a real one", () => {
    const start = log([mark({ id: exampleId("kp"), patternId: "kaizen-pulse", note: "Example" })]);
    const next = withStatus(start, "kaizen-pulse", "trying", at);
    expect(next.marks).toHaveLength(1);
    expect(next.marks[0]).toMatchObject({ id: "smark_new", status: "trying" });
    expect(next.marks[0]).not.toHaveProperty("note");
    expect(realMarks(next)).toHaveLength(1);
    expect(realMarks(start)).toHaveLength(0);
  });

  it("patches notes, look backs and links, and clears them with null or blanks", () => {
    const start = log([mark()]);
    const noted = withMarkPatch(
      start,
      "yesterdays-weather",
      { note: "  Plan to last sprint " },
      AT
    );
    expect(markFor(noted, "yesterdays-weather")?.note).toBe("Plan to last sprint");
    const cleared = withMarkPatch(noted, "yesterdays-weather", { note: " " }, AT);
    expect(markFor(cleared, "yesterdays-weather")).not.toHaveProperty("note");
    const looked = withMarkPatch(start, "yesterdays-weather", { reviewedAt: "2026-12-01" }, AT);
    expect(markFor(looked, "yesterdays-weather")?.reviewedAt).toBe("2026-12-01");
    const sent = withMarkPatch(
      start,
      "yesterdays-weather",
      { sentTo: [{ route: "retro-action", targetId: "c1", at: AT }] },
      AT
    );
    expect(markFor(sent, "yesterdays-weather")?.sentTo).toHaveLength(1);
    expect(withMarkPatch(start, "vision", { note: "x" }, AT)).toBe(start);
  });

  it("removes a mark, and leaves a log without it alone", () => {
    const start = log([mark()]);
    expect(withoutMark(start, "yesterdays-weather", AT).marks).toEqual([]);
    expect(withoutMark(start, "vision", AT)).toBe(start);
  });

  it("checks the note's length and the row's size", () => {
    expect(validatePatternNote("x".repeat(PATTERN_NOTE_MAX))).toBeNull();
    expect(validatePatternNote("x".repeat(PATTERN_NOTE_MAX + 1))).toMatch(/500 characters/);
    expect(fitsPatternLog(log([mark()]))).toBe(true);
  });

  it("says sent only while the Retro Actions card is still on a board", () => {
    const m = mark({ sentTo: [{ route: "retro-action", targetId: "c1", at: AT }] });
    const board = { id: "retro:current", cards: [{ id: "c1" }] } as unknown as RetroBoard;
    expect(sentToRetro(m, [board])).toBe(true);
    expect(sentToRetro(m, [{ ...board, cards: [] }])).toBe(false);
    expect(sentToRetro(mark(), [board])).toBe(false);
    // Carried onto a later retro, and the first one deleted since: still sent.
    const copy = [{ id: "c2", carriedFrom: "c1" }] as unknown as RetroBoard["cards"];
    expect(sentToRetro(m, [{ ...board, cards: copy }])).toBe(true);
  });

  it("writes days the British way and counts whole days", () => {
    expect(patternDay("2026-09-03")).toMatch(/^3 Sept? 2026$/);
    expect(patternDay("not a day")).toBe("not a day");
    expect(patternDay("2026-12-01")).toBe("1 Dec 2026");
    expect(daysBetween("2026-11-01", "2026-11-29")).toBe(28);
  });
});

describe("matching without AI", () => {
  it("finds patterns from the symptoms' words, best first, at most five", () => {
    const out = matchPatterns("We plan more than we finish every sprint");
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(MATCH_MAX);
    expect(out[0].patternId).toBe("yesterdays-weather");
    expect(out[0].why).toBe("It fits: We plan more than we finish.");
  });

  it("leaves out skipped patterns and finds nothing for words that match none", () => {
    const skipped = matchPatterns("We plan more than we finish", ["yesterdays-weather"]);
    expect(skipped.map((m) => m.patternId)).not.toContain("yesterdays-weather");
    expect(matchPatterns("zzz qqq")).toEqual([]);
    expect(matchPatterns("")).toEqual([]);
  });

  it("keeps an answer to known, unskipped patterns, once each, with a reason", () => {
    const out = cleanMatches(
      [
        { patternId: "vision", why: " Long-term aim " },
        { patternId: "vision", why: "Again" },
        { patternId: "made-up", why: "No" },
        { patternId: "sprint-goal", why: "Skipped" },
        { patternId: "small-items", why: "  " },
        { patternId: "kaizen-pulse", why: "One change at a time" },
      ],
      ["sprint-goal"]
    );
    expect(out).toEqual([
      { patternId: "vision", why: "Long-term aim" },
      { patternId: "kaizen-pulse", why: "One change at a time" },
    ]);
  });
});

describe("the signal mapping", () => {
  /** The ids runAntiPatternRules can return (its six detectors). */
  const FIRING: AntiPatternId[] = [
    "STALE_IMPEDIMENT",
    "COMMITMENT_EROSION",
    "VELOCITY_DECLINE_WITH_SCOPE_CREEP",
    "BUS_FACTOR_UNDER_TWO",
    "RISK_STACKING",
    "TECH_DEBT_ACCELERATING",
  ];

  it("maps only signals the rules can fire", () => {
    const mapped = new Set(SCRUM_PATTERN_CATALOG.flatMap((c) => c.signals ?? []));
    for (const id of Array.from(mapped)) expect(FIRING).toContain(id);
  });

  it("points each firing signal at the patterns P3.5 names", () => {
    expect(patternsForSignal("STALE_IMPEDIMENT")).toEqual(["scrumming-the-scrum"]);
    expect(patternsForSignal("COMMITMENT_EROSION")).toEqual(["yesterdays-weather"]);
    expect(patternsForSignal("RISK_STACKING")).toEqual(["dependencies-first"]);
    expect(patternsForSignal("TECH_DEBT_ACCELERATING").sort()).toEqual(
      ["good-housekeeping", "whack-the-mole"].sort()
    );
  });
});

describe("the Markdown", () => {
  it("lists real marks by status, with day, note and link, then the credit", () => {
    const md = patternsToMarkdown(
      log([
        mark({ status: "using", note: "We plan to\nlast sprint.", since: "2026-09-03" }),
        mark({ id: "b", patternId: "kaizen-pulse", reviewedAt: "2026-11-29" }),
        ...buildExample(new Date(AT)),
      ]),
      { today: "2026-12-01" }
    );
    expect(md).toContain("# Scrum patterns we use");
    expect(md).toContain("As of 1 Dec 2026.");
    expect(md).toContain("## Using");
    expect(md).toContain("**Yesterday's Weather**, since");
    expect(md).toContain(": We plan to last sprint.");
    expect(md).toContain("## Trying");
    expect(md).toContain("looked back on 29 Nov 2026");
    expect(md).not.toContain("## Not now");
    expect(md).toContain("https://scrumbook.org/");
    expect(md.trim().endsWith(SCRUM_PATTERNS_CREDIT)).toBe(true);
    expect(SCRUM_PATTERN_IDS).toContain("kaizen-pulse");
  });

  it("says when nothing is marked", () => {
    expect(patternsToMarkdown(null)).toContain("No patterns marked yet.");
  });

  it("copies a part with its sub-parts, lists and emphasis, then the full credit", () => {
    const guide: GuideText = {
      title: "Fixture",
      sections: [
        {
          id: "theory",
          level: 2,
          title: "Part A",
          blocks: [{ kind: "p", runs: [{ text: "Plain " }, { text: "stressed ", em: true }] }],
        },
        {
          id: "transparency",
          level: 3,
          title: "Part A1",
          blocks: [
            { kind: "ul", items: [[{ text: "one" }], [{ text: "two", strong: true }]] },
            { kind: "ol", items: [[{ text: "first" }]] },
            { kind: "quote", runs: [{ text: "said", em: true, strong: true }] },
          ],
        },
        { id: "values", level: 2, title: "Part B", blocks: [] },
      ],
    };
    const md = partToMarkdown(guide, "theory");
    expect(md).toContain("# Part A\n\nPlain *stressed* ");
    expect(md).toContain("## Part A1\n\n- one\n- **two**\n\n1. first\n\n> ***said***");
    expect(md).not.toContain("Part B");
    expect(md).toContain(GUIDE_ATTRIBUTION.copyright);
    expect(md).toContain(GUIDE_ATTRIBUTION.licenceUrl);
    expect(md).toContain(GUIDE_ATTRIBUTION.sourceUrl);
    expect(md).toContain("Shown here unchanged");
    expect(partToMarkdown(guide, "nope")).toBe("");
  });
});
