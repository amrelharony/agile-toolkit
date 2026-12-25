// @vitest-environment node
/**
 * Workshop runs (P3.8 a2), the pure parts: the 16 capture formats pass the
 * sectioned kit's checks and send only on real routes; the reader repairs
 * what a stored row can hold; what's still open; How-Now-Wow's tie rule;
 * Force Field's balance and the strong force nothing weakens; the
 * Lightning Decision Jam's effort and impact panes; adding and marking
 * lines; the reframe; the live rooms' sheets and how their totals come
 * back; the example; and the Markdown.
 */

import { describe, expect, it } from "vitest";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import { runDayText, runToMarkdown } from "@/app/(tools)/liberating-structures/run-markdown";
import { LS_CATALOG } from "@/lib/liberating-structures/catalog";
import {
  FORCE_FIELD_ID,
  HOW_NOW_WOW_ID,
  LS_CAPTURE,
  STAR_ID,
  STAR_QUALITIES,
  captureFormat,
  collectSections,
  lineRoutes,
  voteRooms,
} from "@/lib/liberating-structures/capture";
import {
  COLOUR_SCALE,
  DOTS_OPTIONS_MAX,
  STRENGTH_SCALE,
  defaultDotsPick,
  dotsSheet,
  roomSheetId,
  scaleQuestionnaire,
  withDotsResult,
  withScaleResult,
} from "@/lib/liberating-structures/rooms";
import { readRunHead, readRunHeads } from "@/lib/liberating-structures/run-head";
import {
  RUN_EXAMPLE_NO_SEND,
  RUN_PLACEHOLDER_NO_SEND,
  balanceText,
  blankRun,
  colourFromVotes,
  effortImpactPane,
  forceBalance,
  itemsOf,
  marksText,
  problemsToReframe,
  readWorkshopRun,
  readWorkshopRuns,
  runFits,
  runGaps,
  sendProblem,
  strongUncovered,
  withAddedLines,
  withMarks,
  withReframe,
  withStatus,
  writeFits,
} from "@/lib/liberating-structures/runs";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { SECTION_ID_PATTERN, formatProblems, hasPlaceholder } from "@/lib/sectioned/model";
import {
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  WORKSHOP_ITEM_MAX,
  type WorkshopRun,
} from "@/lib/stores/workspace-types";
import { CAIRO_NEW_YEAR, inZone } from "../utils/in-zone";

const NOW = "2026-12-06T10:00:00.000Z";
const LATER = "2026-12-06T11:00:00.000Z";
const ex = () => buildRunsExample(new Date(NOW));
const ldj = () => ex()[0];
const ff = () => ex()[1];
const hnw = () => ex()[2];
const ids = (() => {
  let n = 0;
  return () => `id${++n}`;
})();

describe("the capture formats", () => {
  it("are the catalog's sixteen formats that keep results, in its order", () => {
    const capture = LS_CATALOG.filter((s) => s.capture === true).map((s) => s.id);
    expect(Object.keys(LS_CAPTURE)).toEqual(capture);
    expect(capture).toHaveLength(16);
  });

  it("pass the sectioned kit's checks, with every route a real hand-off route", () => {
    const routes = new Set<string>(HANDOFF_ROUTE_IDS);
    for (const format of Object.values(LS_CAPTURE)) {
      expect(formatProblems(format), format.id).toEqual([]);
      expect(SECTION_ID_PATTERN.test(format.id)).toBe(true);
      expect(format.name).toBe(LS_CATALOG.find((s) => s.id === format.id)?.name);
      expect(format.sections.filter((d) => d.required).map((d) => d.id)).toEqual([
        format.sections[0].id,
      ]);
      for (const def of format.sections) {
        for (const r of def.routes ?? [])
          expect(routes.has(r), `${format.id}.${def.id} ${r}`).toBe(true);
        for (const r of Object.values(def.colourRoutes ?? {}).flat())
          expect(routes.has(r!)).toBe(true);
        if (def.covers) {
          expect(
            format.sections.some((d) => d.id === def.covers),
            def.id
          ).toBe(true);
        }
        // A section with an owner never collects: an answer there would name its poster.
        if (def.owner) expect(def.rooms ?? []).not.toContain("collect");
      }
    }
  });

  it("route How-Now-Wow's ideas by colour, and Sparring nowhere", () => {
    const ideas = LS_CAPTURE[HOW_NOW_WOW_ID].sections[0];
    expect(lineRoutes(ideas, { id: "a", text: "x", colour: "now" })).toEqual(["backlog-story"]);
    expect(lineRoutes(ideas, { id: "a", text: "x", colour: "wow" })).toEqual(["hypothesis"]);
    expect(lineRoutes(ideas, { id: "a", text: "x", colour: "how" })).toEqual([]);
    expect(lineRoutes(ideas, { id: "a", text: "x" })).toEqual([]);
    expect(LS_CAPTURE["ws-sparring"].sections.every((d) => !d.routes)).toBe(true);
    expect(LS_CAPTURE["ws-sparring"].note).toBe(
      "The feedback stays in this run: nothing is sent on from it."
    );
  });

  it("offer the rooms the draft names, and never the wall on a section with an owner", () => {
    const ldjFormat = LS_CAPTURE["ws-lightning-decision-jam"];
    expect(collectSections(ldjFormat).map((d) => d.id)).toEqual(["well", "problems", "ideas"]);
    expect(voteRooms(ldjFormat.sections[1])).toEqual(["dots"]);
    expect(voteRooms(LS_CAPTURE[STAR_ID].sections[0])).toEqual(["rating"]);
    expect(voteRooms(LS_CAPTURE[FORCE_FIELD_ID].sections[1])).toEqual(["strength"]);
    expect(voteRooms(LS_CAPTURE[HOW_NOW_WOW_ID].sections[0])).toEqual(["colour"]);
    expect(captureFormat("ls-impromptu")).toBeUndefined();
    expect(captureFormat("constructor")).toBeUndefined();
  });
});

describe("readWorkshopRun", () => {
  it("reads the example back as it was written, with no [placeholder] left", () => {
    for (const run of ex()) {
      expect(readWorkshopRun(run), run.title).toEqual(run);
      for (const items of Object.values(run.sections)) {
        for (const i of items) expect(hasPlaceholder(i.text), i.text).toBe(false);
      }
    }
  });

  it("skips a row it can't read: no id, or a format that keeps nothing", () => {
    expect(readWorkshopRun(null)).toBeNull();
    expect(readWorkshopRun({ ...ldj(), id: "" })).toBeNull();
    expect(readWorkshopRun({ ...ldj(), structureId: "ls-impromptu" })).toBeNull();
    expect(readWorkshopRun({ ...ldj(), structureId: "ls-nope" })).toBeNull();
    expect(readWorkshopRuns([null, ldj(), { id: "x" }, ldj()]).map((r) => r.id)).toEqual([
      ldj().id,
    ]);
  });

  it("drops marks off their scale, bad counts, owners where there is no owner column and stray answers", () => {
    const run = readWorkshopRun({
      ...ldj(),
      title: "  ",
      people: 1,
      sections: {
        nope: [{ id: "n1", text: "unknown section" }],
        well: [{ id: "w1", text: "x".repeat(400), owner: "Maya", votes: 3 }],
        problems: [
          { id: "p1", text: "A", votes: 1000 },
          { id: "p2", text: "B", votes: 4 },
          { id: "p2", text: "B again" },
        ],
        hmw: [{ id: "h1", text: "How might we?", covers: "gone" }],
        ideas: [{ id: "i1", text: "Idea", effort: 6, impact: 3, colour: "now" }],
      },
    })!;
    expect(run.title).toBe("Lightning Decision Jam");
    expect(run.people).toBeUndefined();
    expect(Object.keys(run.sections)).not.toContain("nope");
    expect(run.sections.well[0]).toEqual({ id: "w1", text: "x".repeat(WORKSHOP_ITEM_MAX) });
    expect(run.sections.problems).toEqual([
      { id: "p1", text: "A" },
      { id: "p2", text: "B", votes: 4 },
    ]);
    expect(run.sections.hmw).toEqual([{ id: "h1", text: "How might we?" }]);
    expect(run.sections.ideas).toEqual([{ id: "i1", text: "Idea", impact: 3 }]);
  });

  it("keeps How-Now-Wow's counts only as three, and puts STAR's qualities back", () => {
    const h = readWorkshopRun({
      ...hnw(),
      sections: { ideas: [{ id: "a", text: "x", colour: "pink", colourVotes: [1, 2] }] },
    })!;
    expect(h.sections.ideas).toEqual([{ id: "a", text: "x" }]);
    const star = readWorkshopRun({
      id: "r1",
      structureId: STAR_ID,
      title: "Us",
      status: "open",
      createdAt: NOW,
      updatedAt: NOW,
      sections: {
        ratings: [
          { id: "star-listening", text: "edited words", strength: 4 },
          { id: "extra", text: "a fifth quality" },
        ],
      },
    })!;
    expect(star.sections.ratings).toEqual(
      STAR_QUALITIES.map((q) =>
        q.id === "star-listening" ? { ...q, strength: 4 } : { id: q.id, text: q.text }
      )
    );
  });

  it("reads the runs' heads the same way, newest first", () => {
    const heads = readRunHeads(ex());
    expect(heads.map((h) => h.title)).toEqual([
      "Move to trunk-based development",
      "Releases slip every sprint",
      "Experiments for next quarter",
    ]);
    expect(readRunHead({ ...ff(), date: "2026-02-30" })?.date).toBeUndefined();
    expect(readRunHead({ ...ff(), status: "later" })?.status).toBe("open");
  });
});

describe("a new run", () => {
  it("starts empty, STAR with its four qualities, titled by its format when left blank", () => {
    const star = blankRun(STAR_ID, { title: " ", date: "2026-12-06", people: 6 }, NOW, "r1")!;
    expect(star).toMatchObject({
      id: "r1",
      title: "Generative Relationships STAR",
      status: "open",
    });
    expect(star.sections.ratings.map((i) => i.id)).toEqual(STAR_QUALITIES.map((q) => q.id));
    expect(blankRun("ls-impromptu", { title: "x" }, NOW)).toBeNull();
    const run = blankRun("ls-1-2-4-all", { title: "Ideas", invite: "Why?", people: 1 }, NOW)!;
    expect(run.people).toBeUndefined();
    expect(run.invite).toBe("Why?");
    expect(run.id).toMatch(/^wsrun_/);
  });

  it("is marked done and open again", () => {
    const done = withStatus(ff(), "done", LATER);
    expect(done).toMatchObject({ status: "done", doneAt: LATER, updatedAt: LATER });
    expect(withStatus(done, "open", LATER).doneAt).toBeUndefined();
  });
});

describe("what's still open", () => {
  it("names the empty required section, owners missing, forces unrated and the strong one uncovered", () => {
    const run: WorkshopRun = {
      ...ff(),
      sections: {
        ...ff().sections,
        change: [],
        push: [...ff().sections.push, { id: "p9", text: "A new force" }],
        do: [{ id: "d9", text: "Fix the [thing]", covers: "ex-ff-h1" }],
      },
    };
    const gaps = runGaps(run).map((g) => g.text);
    expect(gaps).toEqual([
      "“The change” is empty.",
      "“Fix the [thing]” still has [brackets] to fill in.",
      "“A new force” has no strength yet.",
      "“Fix the [thing]” has no owner.",
      "Nothing we'll do weakens “The pipeline takes 40 minutes” (strength 4).",
      "Nothing we'll do weakens “Long-lived branches are a habit” (strength 4).",
    ]);
  });

  it("names STAR qualities not rated and How-Now-Wow ideas with no colour", () => {
    const star = blankRun(STAR_ID, { title: "Us" }, NOW, "r1")!;
    expect(runGaps(star).filter((g) => g.kind === "unrated")).toHaveLength(4);
    const h = { ...hnw(), sections: { ideas: [{ id: "a", text: "Undo everywhere" }] } };
    expect(runGaps(h).map((g) => g.text)).toEqual(["“Undo everywhere” has no colour yet."]);
  });
});

describe("marks", () => {
  it("follow How-Now-Wow's tie rule: Now, then Wow, then How", () => {
    expect(colourFromVotes([0, 0, 0])).toBeNull();
    expect(colourFromVotes([1, 5, 2])).toBe("how");
    expect(colourFromVotes([3, 1, 3])).toBe("now");
    expect(colourFromVotes([1, 3, 3])).toBe("wow");
    expect(colourFromVotes([2, 2, 2])).toBe("now");
  });

  it("read as words", () => {
    const ldjFormat = LS_CAPTURE["ws-lightning-decision-jam"];
    const ideas = ldjFormat.sections.find((d) => d.id === "ideas")!;
    expect(marksText(ideas, ldj().sections.ideas[0])).toBe("6 votes · effort 1/5 · impact 5/5");
    expect(marksText(ideas, { id: "a", text: "x", votes: 1 })).toBe("1 vote");
    const hnwIdeas = LS_CAPTURE[HOW_NOW_WOW_ID].sections[0];
    expect(marksText(hnwIdeas, hnw().sections.ideas[0])).toBe("Now (6 · 1 · 1)");
    const top = LS_CAPTURE["ls-25-10"].sections[0];
    expect(marksText(top, { id: "a", text: "x", votes: 21 })).toBe("score 21");
  });

  it("are set only where the section takes them and on their scale", () => {
    const out = withMarks(
      ldj(),
      [
        { itemId: "ex-ldj-p5", votes: 2 },
        { itemId: "ex-ldj-i4", effort: 3, impact: null },
        { itemId: "ex-ldj-w1", votes: 1 },
        { itemId: "ex-ldj-p1", votes: 1000 },
        { itemId: "nope", votes: 1 },
        { itemId: "ex-ldj-p2" },
      ],
      LATER
    );
    expect(out.updated).toBe(2);
    expect(out.skipped).toBe(4);
    expect(itemsOf(out.run, "problems")[4].votes).toBe(2);
    expect(itemsOf(out.run, "ideas")[3]).toEqual({
      id: "ex-ldj-i4",
      text: "A release-day checklist",
      votes: 1,
      effort: 3,
    });
    expect(out.run.updatedAt).toBe(LATER);
  });
});

describe("Force Field", () => {
  it("adds each side's strengths and finds the strong force nothing weakens", () => {
    const b = forceBalance(ff());
    expect(b).toEqual({ push: 14, hold: 15, unrated: 0 });
    expect(balanceText(b)).toBe("Pushing 14 · Holding back 15");
    expect(strongUncovered(ff()).map((i) => i.id)).toEqual(["ex-ff-h3"]);
  });
});

describe("the Lightning Decision Jam", () => {
  it("places each idea in a Value vs Effort pane, impact playing value, high from 4", () => {
    const panes = ldj().sections.ideas.map(effortImpactPane);
    expect(panes).toEqual(["quick_wins", "quick_wins", "big_bets", "fill_ins"]);
    expect(effortImpactPane({ id: "a", text: "x", effort: 5, impact: 1 })).toBe("time_wasters");
    expect(effortImpactPane({ id: "a", text: "x", effort: 5 })).toBeNull();
  });

  it("reframes the problems no question answers yet, most votes first", () => {
    expect(problemsToReframe(ldj()).map((p) => p.id)).toEqual([
      "ex-ldj-p3",
      "ex-ldj-p4",
      "ex-ldj-p5",
    ]);
    const out = withReframe(
      ldj(),
      "ex-ldj-p3",
      "How might we keep the pipeline green?",
      LATER,
      ids
    );
    expect("run" in out).toBe(true);
    if (!("run" in out)) return;
    expect(itemsOf(out.run, "hmw").at(-1)).toEqual({
      id: out.itemId,
      text: "How might we keep the pipeline green?",
      covers: "ex-ldj-p3",
    });
    expect(withReframe(ldj(), "gone", "How might we?", LATER)).toEqual({ refused: "gone" });
    expect(
      withReframe(ldj(), "ex-ldj-p3", "How might we split stories so each fits in a sprint?", LATER)
    ).toEqual({ refused: "there" });
    const full: WorkshopRun = {
      ...ldj(),
      sections: {
        ...ldj().sections,
        hmw: Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, text: `HMW ${i}` })),
      },
    };
    expect(withReframe(full, "ex-ldj-p3", "How might we?", LATER)).toEqual({ refused: "full" });
  });
});

describe("adding lines", () => {
  it("adds within the room left, owners only where the section has them, repeats left out", () => {
    const out = withAddedLines(
      ldj(),
      "well",
      [
        { text: "Pairing on the tricky stories" },
        { text: "  Quick\nreviews ", owner: "Maya" },
        { text: "" },
      ],
      LATER,
      { makeId: ids }
    );
    expect(out.added).toHaveLength(1);
    expect(out.skipped).toBe(0);
    expect(itemsOf(out.run, "well").at(-1)).toEqual({ id: out.added[0], text: "Quick reviews" });
    const steps = withAddedLines(ldj(), "steps", [{ text: "Book it", owner: "Ravi" }], LATER);
    expect(itemsOf(steps.run, "steps").at(-1)?.owner).toBe("Ravi");
  });

  it("says why when nothing can go in", () => {
    expect(withAddedLines(ldj(), "nope", [{ text: "x" }], LATER).refused).toBe("unknown_section");
    const star = blankRun(STAR_ID, { title: "Us" }, NOW, "r1")!;
    expect(withAddedLines(star, "ratings", [{ text: "x" }], LATER).refused).toBe("fixed");
    const force = withAddedLines(ff(), "change", [{ text: "Another change" }], LATER);
    expect(force.refused).toBe("single_filled");
    const full = withAddedLines(
      ldj(),
      "hmw",
      Array.from({ length: 6 }, (_, i) => ({ text: `HMW ${i}` })),
      LATER
    );
    expect(full.added).toHaveLength(4);
    expect(full.skipped).toBe(2);
    expect(withAddedLines(full.run, "hmw", [{ text: "One more" }], LATER).refused).toBe("full");
    const replaced = withAddedLines(ldj(), "well", [{ text: "Only this" }], LATER, {
      replace: true,
    });
    expect(itemsOf(replaced.run, "well").map((i) => i.text)).toEqual(["Only this"]);
  });
});

describe("sending on", () => {
  it("refuses example runs and lines still holding a [placeholder]", () => {
    expect(sendProblem(ldj(), ldj().sections.steps[0])).toBe(RUN_EXAMPLE_NO_SEND);
    const real = { ...ldj(), id: "wsrun_1" };
    expect(sendProblem(real, { id: "a", text: "Ask [who]" })).toBe(RUN_PLACEHOLDER_NO_SEND);
    expect(sendProblem(real, real.sections.steps[0])).toBeNull();
  });
});

describe("row size", () => {
  it("refuses only a write that grows a row past what one row holds", () => {
    expect(runFits(ldj())).toBe(true);
    expect(writeFits(ldj(), ldj())).toBe(true);
    // A row already over the limit (an import, say) may still shrink, never grow.
    const big: WorkshopRun = { ...ldj(), title: "x".repeat(ENTITY_ROW_MAX_BYTES) };
    const bigger: WorkshopRun = { ...big, invite: "y".repeat(200) };
    expect(runFits(big)).toBe(false);
    expect(writeFits(ldj(), big)).toBe(false);
    expect(writeFits(big, bigger)).toBe(false);
    expect(writeFits(bigger, big)).toBe(true);
    expect(writeFits(null, big)).toBe(false);
  });
});

describe("the live rooms", () => {
  it("offer a dot vote on up to 12 lines, most votes first, by line id", () => {
    const run = { ...ldj(), id: "wsrun_abcdefgh" };
    expect(defaultDotsPick(run, "problems")).toEqual([
      "ex-ldj-p1",
      "ex-ldj-p2",
      "ex-ldj-p3",
      "ex-ldj-p4",
      "ex-ldj-p5",
    ]);
    const sheet = dotsSheet(run, "problems", defaultDotsPick(run, "problems"))!;
    expect(sheet).toMatchObject({
      id: "ls:problems:wsrun_abcdefgh",
      mode: "dots",
      limit: 3,
      title: "Problems: Releases slip every sprint",
    });
    expect(sheet.options.map((o) => o.id)).toEqual(defaultDotsPick(run, "problems"));
    for (const o of sheet.options) expect(ID_RE.test(o.id)).toBe(true);
    expect(dotsSheet(run, "ideas", ["ex-ldj-i1", "ex-ldj-i2"])?.limit).toBe(6);
    expect(dotsSheet(run, "problems", ["ex-ldj-p1"])).toBeNull();
    expect(dotsSheet(run, "well", ["ex-ldj-w1", "ex-ldj-w2"])).toBeNull();
    expect(DOTS_OPTIONS_MAX).toBe(VOTE_LIMITS.maxChoiceOptions);
  });

  it("cut every line, title and id to the room's caps", () => {
    const long = "界".repeat(280);
    const run: WorkshopRun = {
      ...ldj(),
      id: `wsrun_${"x".repeat(58)}`,
      title: long,
      sections: {
        ...ldj().sections,
        problems: [
          { id: "a", text: long },
          { id: "b", text: long },
        ],
      },
    };
    const sheet = dotsSheet(run, "problems", ["a", "b"])!;
    expect(sheet.id.length).toBeLessThanOrEqual(VOTE_LIMITS.maxIdChars);
    expect(sheet.title.length).toBeLessThanOrEqual(VOTE_LIMITS.maxTitleChars);
    for (const o of sheet.options) {
      expect(o.text.length).toBeLessThanOrEqual(VOTE_LIMITS.maxOptionChars);
    }
    const q = scaleQuestionnaire(
      { ...hnw(), sections: { ideas: [{ id: "a", text: long }] } },
      "ideas",
      "colour"
    )!;
    expect(q.questions[0].text.length).toBeLessThanOrEqual(VOTE_LIMITS.maxQuestionChars);
    expect(roomSheetId("r", "s")).toBe("ls:s:r");
  });

  it("ask Now, How or Wow, or a strength, on each line", () => {
    const q = scaleQuestionnaire(hnw(), "ideas", "colour")!;
    expect(q.scale).toBe(COLOUR_SCALE);
    expect(q.questions).toHaveLength(8);
    expect(scaleQuestionnaire(ff(), "hold", "strength")?.scale).toBe(STRENGTH_SCALE);
    const star = blankRun(STAR_ID, { title: "Us" }, NOW, "r1")!;
    expect(scaleQuestionnaire(star, "ratings", "rating")?.questions.map((x) => x.id)).toEqual(
      STAR_QUALITIES.map((x) => x.id)
    );
    expect(scaleQuestionnaire(ff(), "do", "strength")).toBeNull();
    for (const p of [...COLOUR_SCALE.points, ...STRENGTH_SCALE.points]) {
      expect(p.label.length).toBeLessThanOrEqual(VOTE_LIMITS.maxPointLabelChars);
    }
  });

  it("write a dot vote's totals into the votes by id, skipping a line deleted since", () => {
    const out = withDotsResult(
      ldj(),
      "problems",
      {
        options: [
          { id: "ex-ldj-p5", text: "Too many meetings", total: 4, backers: null },
          { id: "gone", text: "Deleted", total: 9, backers: null },
        ],
      },
      LATER
    );
    expect(out).toMatchObject({ updated: 1, skipped: 1 });
    expect(itemsOf(out.run, "problems")[4].votes).toBe(4);
  });

  it("write the colours with the tie rule, and strengths as the rounded mean", () => {
    const colours = withScaleResult(
      hnw(),
      "ideas",
      "colour",
      {
        scale: COLOUR_SCALE,
        questions: [
          { id: "ex-hnw-2", text: "", responses: 6, distribution: [3, 0, 3] },
          { id: "ex-hnw-6", text: "", responses: 2, distribution: null },
        ],
      },
      LATER
    );
    expect(colours).toMatchObject({ updated: 1, skipped: 1 });
    expect(itemsOf(colours.run, "ideas")[1]).toMatchObject({
      colour: "now",
      colourVotes: [3, 0, 3],
    });
    const strength = withScaleResult(
      ff(),
      "hold",
      "strength",
      {
        scale: STRENGTH_SCALE,
        questions: [{ id: "ex-ff-h4", text: "", responses: 4, distribution: [0, 0, 1, 2, 1] }],
      },
      LATER
    );
    expect(itemsOf(strength.run, "hold")[3].strength).toBe(4);
  });
});

describe("the Markdown", () => {
  it("writes the run, its question, its sections with marks and owners, and the credit", () => {
    const md = runToMarkdown(ldj(), { today: "2026-12-06" });
    expect(md).toContain("# Releases slip every sprint");
    expect(md).toContain("Lightning Decision Jam · 30 Nov 2026 · Done 30 Nov 2026 · 7 people");
    expect(md).toContain(
      "> What's getting in the way of shipping on the last day of the sprint right now?"
    );
    expect(md).toContain("## Problems\n\n- Release sign-off waits for one person · 6 votes");
    expect(md).toContain(
      "- How might we sign off a release without waiting for one person? (reframes: Release sign-off waits for one person)"
    );
    expect(md).toContain(
      "- Name a second person who can sign off (Maya) (for the idea: Two people can sign off, not one)"
    );
    expect(md).toContain("- Two people can sign off, not one · 6 votes · effort 1/5 · impact 5/5");
    expect(md).toContain("After AJ&Smart's Lightning Decision Jam");
    expect(md.trim().endsWith("Exported 6 Dec 2026.")).toBe(true);
  });

  // The run's own date is already a local day, so the three have to agree.
  it("gives the days it was done and exported on the reader's clock, not in UTC", async () => {
    await inZone("Africa/Cairo", () => {
      const run: WorkshopRun = { ...ldj(), date: "2027-01-01", doneAt: CAIRO_NEW_YEAR };
      const md = runToMarkdown(run, { today: CAIRO_NEW_YEAR });
      expect(md).toContain("Lightning Decision Jam · 1 Jan 2027 · Done 1 Jan 2027 · 7 people");
      expect(md.trim().endsWith("Exported 1 Jan 2027.")).toBe(true);
    });
  });

  it("adds Force Field's totals and How-Now-Wow's colours", () => {
    expect(runToMarkdown(ff(), { today: NOW })).toContain("Pushing 14 · Holding back 15");
    expect(runToMarkdown(ff(), { today: NOW })).toContain("· Open ·");
    expect(runToMarkdown(hnw(), { today: NOW })).toContain(
      "- Show the onboarding checklist to new users · Now (6 · 1 · 1)"
    );
    expect(runDayText("2026-11-16")).toBe("16 Nov 2026");
    expect(runDayText("soon")).toBe("soon");
  });
});
