/**
 * Coaching Studio's catalogues and records (lib/coaching): the three talk
 * models and the agreement are sound sectioned formats in our own words;
 * every card, starter and help tool exists; the action steps match the
 * rows module's; the format-aware readers repair bad rows (a session's
 * `self` kept as stored, the other side's fields dropped); every record at
 * its caps fits a row; the forms, the writes and the day helpers.
 */

import { describe, expect, it } from "vitest";
import { builtInDeck } from "@/lib/card-decks/decks";
import { AGREEMENT_FORMAT, canAgree, partyProblems, reviewDue } from "@/lib/coaching/agreement";
import {
  ALL_STEP_IDS,
  COACH_FORMATS,
  COACH_FORMAT_LIST,
  SEND_STEPS,
  coachStep,
  commitmentStep,
  fillFrame,
} from "@/lib/coaching/models";
import {
  COACHING_TOO_BIG,
  agreementLabel,
  blankAgreement,
  blankSession,
  cleanWords,
  dayLabel,
  dueActions,
  findSession,
  fitsRow,
  lineSendProblem,
  lineSource,
  localStampDay,
  partiesFrom,
  readAgreements,
  readSessions,
  sessionLabel,
  stepSends,
  validateAgreement,
  validateSession,
  withAbout,
  withAgreementItems,
  withAgreementStatus,
  withDue,
  withItemLinks,
  withPartyAgreed,
  withPartyName,
  withReview,
  withScale,
  withSessionStatus,
  withWords,
  EMPTY_AGREEMENT,
  EMPTY_SESSION,
} from "@/lib/coaching/model";
import { ACTION_STEPS } from "@/lib/coaching/rows";
import { OWN_SCENE, SCENES, SCENE_IDS, sceneName } from "@/lib/coaching/scenes";
import { HELP_TOOLS, SITUATIONS, situationFor } from "@/lib/coaching/situations";
import { getToolById } from "@/lib/constants/tools";
import { formatProblems } from "@/lib/sectioned/model";
import {
  COACH_MODELS,
  COACHING_MAX,
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  type CoachingAgreement,
  type CoachingSession,
} from "@/lib/stores/workspace-types";
import { isVipOnly } from "@/lib/tools/catalog";
import { exampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T09:00:00.000Z";

const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "Moving into the PO role",
  self: true,
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const agreement = (over: Partial<CoachingAgreement> = {}): CoachingAgreement => ({
  id: "cagree_1",
  title: "Coaching a new Product Owner",
  parties: [
    { role: "coach", name: "Me" },
    { role: "coachee", name: "Noor" },
  ],
  sections: {},
  reviews: [],
  status: "draft",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

/** A string of `n` characters that are each 3 bytes in UTF-8. */
const wide = (n: number) => "€".repeat(n);

describe("the talk models", () => {
  it("are sound sectioned formats, every step a list with its purpose and questions", () => {
    for (const f of COACH_FORMAT_LIST) {
      expect(formatProblems(f), f.id).toEqual([]);
      for (const s of f.sections) {
        expect(s.kind).toBe("list");
        expect(s.prompt).toBe(s.purpose);
        expect(s.questions.length, `${f.id}.${s.id}`).toBeGreaterThanOrEqual(2);
        expect(s.questions.length, `${f.id}.${s.id}`).toBeLessThanOrEqual(7);
        expect(s.max).toBeLessThanOrEqual(TOOL_LIST_MAX.sectionItems);
      }
    }
    expect(COACH_FORMAT_LIST.map((f) => f.id)).toEqual([...COACH_MODELS]);
  });

  it("names each model's steps as drafted, with the leads and credits", () => {
    expect(COACH_FORMATS.grow.sections.map((s) => s.id)).toEqual([
      "goal",
      "reality",
      "options",
      "will",
    ]);
    expect(COACH_FORMATS.oskar.sections.map((s) => s.id)).toEqual([
      "outcome",
      "scaling",
      "know-how",
      "affirm",
      "action",
      "review",
    ]);
    expect(COACH_FORMATS.clean.sections.map((s) => s.id)).toEqual(["outcome", "explore", "next"]);
    expect(COACH_FORMATS.grow.credit?.text).toMatch(
      /Graham Alexander, Alan Fine and Sir John Whitmore/
    );
    expect(COACH_FORMATS.oskar.credit?.text).toMatch(/Paul Z Jackson and Mark McKergow/);
    expect(COACH_FORMATS.clean.credit?.text).toMatch(/not the published clean questions/);
    expect(coachStep("oskar", "scaling")?.scale).toBe(true);
    expect(ALL_STEP_IDS).toEqual([
      "goal",
      "reality",
      "options",
      "will",
      "outcome",
      "scaling",
      "know-how",
      "affirm",
      "action",
      "review",
      "explore",
      "next",
    ]);
  });

  it("have one action step each, the one rows.ts names", () => {
    for (const m of COACH_MODELS) {
      const actions = COACH_FORMATS[m].sections.filter((s) => s.commitment).map((s) => s.id);
      expect(actions, m).toEqual([ACTION_STEPS[m]]);
      expect(commitmentStep(m).id).toBe(ACTION_STEPS[m]);
    }
  });

  it("point only to Card Decks' coaching cards, and Clean Language to none", () => {
    const deck = builtInDeck("coaching")!;
    const ids = new Set(deck.cards.map((c) => c.id));
    for (const f of COACH_FORMAT_LIST) {
      for (const s of f.sections)
        for (const id of s.cards ?? []) expect(ids.has(id), id).toBe(true);
    }
    expect(COACH_FORMATS.clean.sections.every((s) => !s.cards)).toBe(true);
    // Our own questions: none copies a Card Decks card.
    const texts = new Set(deck.cards.map((c) => c.text.toLowerCase()));
    for (const f of COACH_FORMAT_LIST) {
      for (const s of f.sections)
        for (const q of s.questions) expect(texts.has(q.toLowerCase())).toBe(false);
    }
  });

  it("send on only from Reality, Options and Will, or Know-how and Action", () => {
    expect(SEND_STEPS).toEqual({
      grow: ["reality", "options", "will"],
      oskar: ["know-how", "action"],
      clean: [],
    });
    for (const m of COACH_MODELS)
      for (const id of SEND_STEPS[m]) expect(coachStep(m, id), id).toBeDefined();
  });

  it("fills a Clean frame with the person's words, quoted, and never shows the marker", () => {
    expect(fillFrame("What is {X} like for you?", "  a brick\nwall ")).toBe(
      "What is “a brick wall” like for you?"
    );
    expect(fillFrame("What is {X} like for you?", "")).toBe("What is … like for you?");
    expect(
      COACH_FORMATS.clean.sections.flatMap((s) => s.questions).some((q) => q.includes("{X}"))
    ).toBe(true);
  });
});

describe("the agreement", () => {
  it("is a sound format of our own: a long purpose, then lists", () => {
    expect(formatProblems(AGREEMENT_FORMAT)).toEqual([]);
    expect(AGREEMENT_FORMAT.credit).toBeUndefined();
    expect(AGREEMENT_FORMAT.sections.map((s) => [s.id, s.kind, s.max])).toEqual([
      ["purpose", "long", 1],
      ["goals", "list", 5],
      ["how", "list", 8],
      ["roles", "list", 6],
      ["privacy", "list", 5],
      ["checks", "list", 5],
      ["ending", "list", 4],
    ]);
  });

  it("needs a coach and a person coached, each person once", () => {
    expect(
      partyProblems([
        { role: "coach", name: "Me" },
        { role: "coachee", name: "Noor" },
      ])
    ).toEqual([]);
    expect(partyProblems([{ role: "coach", name: "Me" }, { role: "coachee" }])).toEqual([
      "Name the person you coach.",
    ]);
    expect(
      partyProblems([
        { role: "coach", name: "Me" },
        { role: "coachee", name: "noor" },
        { role: "sponsor", name: "Noor" },
      ])
    ).toEqual(["Each person can take one part only."]);
  });

  it("is agreed only once everyone ticked, and its review is due from its day until one is logged", () => {
    const a = agreement();
    expect(canAgree(a)).toBe(false);
    const ticked = agreement({
      parties: a.parties.map((p) => ({ ...p, agreedAt: AT })),
    });
    expect(canAgree(ticked)).toBe(true);
    const agreed = { ...ticked, status: "agreed" as const, reviewOn: "2026-12-01" };
    expect(reviewDue(agreed, "")).toBe(false);
    expect(reviewDue(agreed, "2026-11-30")).toBe(false);
    expect(reviewDue(agreed, "2026-12-01")).toBe(true);
    expect(
      reviewDue({ ...agreed, reviews: [{ at: "2026-12-01T08:00:00.000Z" }] }, "2026-12-02")
    ).toBe(false);
    expect(
      reviewDue({ ...agreed, reviews: [{ at: "2026-11-20T08:00:00.000Z" }] }, "2026-12-02")
    ).toBe(true);
    expect(reviewDue({ ...agreed, status: "ended" }, "2026-12-02")).toBe(false);
  });
});

describe("starters, help tools and scenes", () => {
  it("name only real tools a visitor can open", () => {
    for (const id of [...HELP_TOOLS, ...SITUATIONS.flatMap((s) => s.tools)]) {
      const tool = getToolById(id);
      expect(tool, id).toBeDefined();
      expect(isVipOnly(tool!), id).toBe(false);
    }
    expect(HELP_TOOLS).toHaveLength(22);
    for (const s of SITUATIONS) for (const t of s.tools) expect(HELP_TOOLS, t).toContain(t);
  });

  it("finds the nearest starter by whole words, the first on a tie", () => {
    expect(situationFor("Our daily standup is a status report")?.id).toBe("status-daily");
    expect(situationFor("Retros feel flat and boring")?.id).toBe("flat-retros");
    expect(situationFor("Nothing matches here")).toBeUndefined();
    // "retrospectively" is not the word "retro".
    expect(situationFor("retrospectively")).toBeUndefined();
  });

  it("has eight scenes of our own, each with a setup, and My own talk", () => {
    expect(SCENES).toHaveLength(8);
    expect(SCENE_IDS).toContain(OWN_SCENE);
    expect(new Set(SCENE_IDS).size).toBe(SCENE_IDS.length);
    for (const s of SCENES) {
      expect(s.who.length).toBeLessThanOrEqual(COACHING_MAX.sceneWho);
      expect(s.about.length).toBeLessThanOrEqual(COACHING_MAX.sceneAbout);
      expect(s.want.length).toBeLessThanOrEqual(COACHING_MAX.sceneWant);
    }
    expect(sceneName(OWN_SCENE)).toBe("My own talk");
    expect(sceneName("po-mid-sprint")).toBe("Asking the PO to stop adding work mid-sprint");
  });
});

describe("reading sessions and agreements", () => {
  it("keeps self as stored and drops the other side's fields", () => {
    const [mine] = readSessions([
      session({
        who: "Noor",
        whoMemberId: "m1",
        agreementId: "cagree_1",
        about: "Busy",
        kind: "my-time",
      }),
    ]);
    expect(mine.self).toBe(true);
    expect(mine.who).toBeUndefined();
    expect(mine.agreementId).toBeUndefined();
    expect(mine.about).toBe("Busy");
    expect(mine.kind).toBe("my-time");
    const [theirs] = readSessions([
      session({ self: false, who: "Noor", about: "x", kind: "my-time" }),
    ]);
    expect(theirs.self).toBe(false);
    expect(theirs.who).toBe("Noor");
    expect(theirs.about).toBeUndefined();
    expect(theirs.kind).toBeUndefined();
  });

  it("reads lines against the model: unknown steps go, caps apply, due only on the action step", () => {
    const [s] = readSessions([
      session({
        sections: {
          goal: [{ id: "a", text: "x".repeat(900), due: "2026-12-01" } as never],
          will: [
            { id: "b", text: "Do it", due: "2026-12-01" },
            { id: "c", text: "Later", due: "soon" },
          ],
          explore: [{ id: "d", text: "Not a GROW step" }],
          reality: Array.from({ length: 15 }, (_, i) => ({ id: `r${i}`, text: `R${i}` })),
        },
      }),
    ]);
    expect(Object.keys(s.sections).sort()).toEqual(["goal", "reality", "will"]);
    expect(s.sections.goal[0].text).toHaveLength(COACHING_MAX.item);
    expect(s.sections.goal[0].due).toBeUndefined();
    expect(s.sections.will.map((i) => i.due)).toEqual(["2026-12-01", undefined]);
    expect(s.sections.reality).toHaveLength(10);
  });

  it("drops an unknown starter, and reads an agreement's sections against its format", () => {
    expect(readSessions([session({ kind: "made-up" })])[0].kind).toBeUndefined();
    const [a] = readAgreements([
      agreement({
        sections: {
          purpose: [
            { id: "p1", text: "One" },
            { id: "p2", text: "Two" },
          ],
          goals: Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, text: `G${i}` })),
          bogus: [{ id: "z", text: "z" }],
        },
      }),
    ]);
    expect(a.sections.purpose).toHaveLength(1);
    expect(a.sections.goals).toHaveLength(5);
    expect(a.sections).not.toHaveProperty("bogus");
  });

  it("finds one session by id through the readers", () => {
    expect(findSession([session(), { id: "bad" }], "csession_1")?.title).toBe(
      "Moving into the PO role"
    );
    expect(findSession([{ id: "bad" }], "bad")).toBeNull();
    expect(findSession(undefined, "csession_1")).toBeNull();
  });
});

describe("size", () => {
  it("fits every record at its caps in 3-byte text, and refuses one past the row cap", () => {
    const fullItems = (prefix: string, n: number, max: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `${prefix}${String(i).padStart(6, "0")}`,
        text: wide(max),
        due: "2026-12-01",
        sentTo: [
          { route: "impediment" as const, targetId: "x".repeat(36), at: AT },
          { route: "retro-topic" as const, targetId: "y".repeat(36), at: AT },
        ],
      }));
    const oskar = session({
      model: "oskar",
      title: wide(COACHING_MAX.title),
      about: wide(COACHING_MAX.about),
      sections: Object.fromEntries(
        COACH_FORMATS.oskar.sections.map((s) => [s.id, fullItems(s.id, s.max, COACHING_MAX.item)])
      ),
      scale: { now: 4, wanted: 7 },
    });
    expect(fitsRow(oskar)).toBe(true);
    const clean = session({
      model: "clean",
      words: Array.from({ length: COACHING_MAX.words }, () => wide(COACHING_MAX.word)),
      sections: Object.fromEntries(
        COACH_FORMATS.clean.sections.map((s) => [s.id, fullItems(s.id, s.max, COACHING_MAX.item)])
      ),
    });
    expect(fitsRow(clean)).toBe(true);
    const a = agreement({
      title: wide(COACHING_MAX.title),
      parties: [
        { role: "coach", name: wide(COACHING_MAX.who), agreedAt: AT },
        { role: "coachee", name: wide(COACHING_MAX.who), memberId: "m".repeat(200), agreedAt: AT },
        { role: "sponsor", name: wide(COACHING_MAX.who), memberId: "s".repeat(200), agreedAt: AT },
      ],
      sections: Object.fromEntries(
        AGREEMENT_FORMAT.sections.map((s) => [
          s.id,
          fullItems(s.id, s.max, s.kind === "long" ? COACHING_MAX.long : COACHING_MAX.item),
        ])
      ),
      reviews: Array.from({ length: COACHING_MAX.reviews }, () => ({
        at: AT,
        note: wide(COACHING_MAX.note),
      })),
    });
    expect(fitsRow(a)).toBe(true);
    expect(jsonBytes(a)).toBeLessThan(ENTITY_ROW_MAX_BYTES / 2);
    expect(fitsRow({ ...oskar, about: "x".repeat(ENTITY_ROW_MAX_BYTES) })).toBe(false);
    expect(COACHING_TOO_BIG).toBe(
      "This record is too big to save. Shorten or remove some lines. Nothing was saved."
    );
  });
});

describe("the session form", () => {
  const draft = (over: Partial<typeof EMPTY_SESSION> = {}) => ({ ...EMPTY_SESSION, ...over });

  it("needs a title and who it's about, and a person's name for a session with someone", () => {
    const empty = validateSession(draft());
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors.title).toBe("Give the session a title.");
      expect(empty.errors.self).toBe("Say who it's about.");
    }
    const person = validateSession(draft({ title: "Backlog", self: false }));
    expect(person.ok || person.errors.who).toBe("Name the person you coach.");
  });

  it("keeps each side's own fields and checks the caps and the day", () => {
    const self = validateSession(
      draft({
        title: " Busy  week ",
        self: true,
        who: "Noor",
        about: "Too much",
        kind: "my-time",
        agreementId: "a",
      })
    );
    expect(self).toEqual({
      ok: true,
      values: { model: "grow", title: "Busy week", self: true, about: "Too much", kind: "my-time" },
    });
    const person = validateSession(
      draft({
        model: "oskar",
        title: "Backlog",
        self: false,
        who: "Noor",
        about: "x",
        agreementId: "cagree_1",
        date: "2026-12-01",
      })
    );
    expect(person).toEqual({
      ok: true,
      values: {
        model: "oskar",
        title: "Backlog",
        self: false,
        who: "Noor",
        agreementId: "cagree_1",
        date: "2026-12-01",
      },
    });
    const bad = validateSession(
      draft({
        title: "x".repeat(COACHING_MAX.title + 1),
        self: true,
        about: "y".repeat(COACHING_MAX.about + 1),
        kind: "nope",
        date: "2026-02-30",
      })
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["about", "date", "kind", "title"]);
  });

  it("starts a session open with no lines, each side keeping only its own fields", () => {
    const s = blankSession({
      id: "csession_2",
      model: "clean",
      title: "Stuck",
      self: false,
      who: "Noor",
      whoMemberId: "m1",
      about: "dropped",
      kind: "my-time",
      date: "2026-11-30",
      now: AT,
    });
    expect(s).toEqual({
      id: "csession_2",
      model: "clean",
      title: "Stuck",
      self: false,
      who: "Noor",
      whoMemberId: "m1",
      date: "2026-11-30",
      sections: {},
      status: "open",
      createdAt: AT,
      updatedAt: AT,
    });
  });
});

describe("session writes", () => {
  it("marks done with when, and open again without it", () => {
    const done = withSessionStatus(session(), "done", LATER);
    expect(done).toMatchObject({ status: "done", doneAt: LATER, updatedAt: LATER });
    const open = withSessionStatus(done, "open", AT);
    expect(open.status).toBe("open");
    expect(open).not.toHaveProperty("doneAt");
  });

  it("sets and clears OSKAR's numbers, Clean's words and a due day", () => {
    const s = withScale(
      withScale(session({ model: "oskar" }), "now", 4, LATER),
      "wanted",
      11,
      LATER
    );
    expect(s.scale).toEqual({ now: 4 });
    expect(withScale(s, "now", null, LATER)).not.toHaveProperty("scale");
    expect(cleanWords([" a  wall ", "A wall", "", "door"])).toEqual(["a wall", "door"]);
    expect(withWords(session({ model: "clean" }), ["x", "x", "y"], LATER).words).toEqual([
      "x",
      "y",
    ]);
    const withLine = session({ sections: { will: [{ id: "w1", text: "Ask" }] } });
    expect(withDue(withLine, "w1", "2026-12-03", LATER)?.sections.will[0].due).toBe("2026-12-03");
    expect(withDue(withLine, "w1", "bad", LATER)?.sections.will[0]).toEqual({
      id: "w1",
      text: "Ask",
    });
    expect(withDue(withLine, "nope", "2026-12-03", LATER)).toBeNull();
  });

  it("changes what's going on only on a session about your own situation", () => {
    expect(withAbout(session({ self: false }), { about: "x" }, LATER)).toBeNull();
    expect(withAbout(session({ about: "old" }), { about: "  new  " }, LATER)?.about).toBe("new");
  });

  it("keeps a line's links without stamping the session", () => {
    const s = session({ sections: { reality: [{ id: "r1", text: "Slow" }] } });
    const linked = withItemLinks(
      s,
      "r1",
      () => [{ route: "impediment", targetId: "i1", at: LATER }],
      LATER
    )!;
    expect(linked.updatedAt).toBe(AT);
    expect(linked.sections.reality[0].sentTo).toEqual([
      { route: "impediment", targetId: "i1", at: LATER },
    ]);
    const unlinked = withItemLinks(linked, "r1", () => [], LATER)!;
    expect(unlinked.sections.reality[0]).not.toHaveProperty("sentTo");
  });

  it("lists an open session's actions past their day, oldest first, and none before today is known", () => {
    const s = session({
      sections: {
        will: [
          { id: "a", text: "A", due: "2026-11-28" },
          { id: "b", text: "B", due: "2026-11-25" },
          { id: "c", text: "C", due: "2026-12-05" },
        ],
      },
    });
    expect(dueActions(s, "2026-11-30").map((i) => i.id)).toEqual(["b", "a"]);
    expect(dueActions(s, "")).toEqual([]);
    expect(dueActions({ ...s, status: "done" }, "2026-11-30")).toEqual([]);
  });

  it("sends a line from your own session only, with its back-link, never from an example", () => {
    const mine = session();
    const item = { id: "r1", text: "  The board is out of date  " };
    expect(stepSends(mine, "reality")).toBe(true);
    expect(stepSends(mine, "goal")).toBe(false);
    expect(stepSends({ ...mine, self: false }, "reality")).toBe(false);
    expect(stepSends({ ...mine, model: "clean" }, "next")).toBe(false);
    expect(lineSource(mine, item)).toEqual({
      title: "The board is out of date",
      sourceRef: { tool: "coaching-studio", id: "r1", doc: "csession_1" },
    });
    expect(lineSendProblem(mine, item)).toBeNull();
    expect(lineSendProblem({ ...mine, id: exampleId("s") }, item)).toBe(
      "Example lines aren't sent anywhere."
    );
  });
});

describe("the agreement form and writes", () => {
  it("needs a title, a coach and the person coached, each person once", () => {
    const empty = validateAgreement({ ...EMPTY_AGREEMENT, coach: "" });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(Object.keys(empty.errors).sort()).toEqual(["coach", "coachee", "title"]);
    const twice = validateAgreement({ ...EMPTY_AGREEMENT, title: "T", coachee: "me" });
    expect(twice.ok || twice.errors.coachee).toBe("Each person can take one part only.");
    expect(
      validateAgreement({ ...EMPTY_AGREEMENT, title: "T", coachee: "Noor", sponsor: " " })
    ).toEqual({
      ok: true,
      values: { title: "T", coach: "Me", coachee: "Noor" },
    });
  });

  it("starts a draft whose parties carry the team's member ids, never the coach's", () => {
    const parties = partiesFrom(
      { coach: "Me", coachee: "Noor", sponsor: "Head of product" },
      (n) => (n === "Noor" ? "m1" : n === "Me" ? "m0" : undefined)
    );
    expect(parties).toEqual([
      { role: "coach", name: "Me" },
      { role: "coachee", name: "Noor", memberId: "m1" },
      { role: "sponsor", name: "Head of product" },
    ]);
    expect(blankAgreement({ id: "cagree_2", title: " T ", parties, now: AT })).toMatchObject({
      title: "T",
      status: "draft",
      reviews: [],
      sections: {},
    });
  });

  it("moves draft → agreed → ended → agreed, and back to draft clears the ticks", () => {
    const a = agreement();
    expect(withAgreementStatus(a, "agreed", LATER)).toBeNull();
    const ticked = ["coach", "coachee"].reduce<CoachingAgreement>(
      (cur, role) => withPartyAgreed(cur, role as "coach", true, AT)!,
      a
    );
    const agreed = withAgreementStatus(ticked, "agreed", LATER)!;
    expect(agreed).toMatchObject({ status: "agreed", agreedAt: LATER });
    expect(withPartyAgreed(agreed, "coach", false, LATER)).toBeNull();
    const ended = withAgreementStatus(agreed, "ended", LATER)!;
    expect(ended).toMatchObject({ status: "ended", endedAt: LATER, agreedAt: LATER });
    const reopened = withAgreementStatus(ended, "agreed", LATER)!;
    expect(reopened.status).toBe("agreed");
    expect(reopened).not.toHaveProperty("endedAt");
    expect(reopened.agreedAt).toBe(LATER);
    const back = withAgreementStatus(agreed, "draft", LATER)!;
    expect(back.status).toBe("draft");
    expect(back).not.toHaveProperty("agreedAt");
    expect(back.parties.every((p) => !p.agreedAt)).toBe(true);
    expect(withAgreementStatus(a, "ended", LATER)).toBeNull();
  });

  it("renames a party in a draft, keeping the tick only for the same name", () => {
    const a = agreement({
      parties: [
        { role: "coach", name: "Me", agreedAt: AT },
        { role: "coachee", name: "Noor", agreedAt: AT },
      ],
    });
    expect(withPartyName(a, "coachee", "Noor", "m1", LATER)?.parties[1]).toEqual({
      role: "coachee",
      name: "Noor",
      memberId: "m1",
      agreedAt: AT,
    });
    expect(withPartyName(a, "coachee", "Sam", undefined, LATER)?.parties[1]).toEqual({
      role: "coachee",
      name: "Sam",
    });
    expect(withPartyName(a, "coachee", "", undefined, LATER)).toBeNull();
    expect(withPartyName(a, "coachee", "me", undefined, LATER)).toBeNull();
    const sponsored = withPartyName(a, "sponsor", "Head of product", undefined, LATER)!;
    expect(sponsored.parties.map((p) => p.role)).toEqual(["coach", "coachee", "sponsor"]);
    expect(withPartyName(sponsored, "sponsor", "", undefined, LATER)!.parties).toHaveLength(2);
    expect(
      withPartyName({ ...a, status: "agreed" }, "coachee", "Sam", undefined, LATER)
    ).toBeNull();
  });

  it("changes a section's lines in a draft only", () => {
    const lines = [{ id: "l1", text: "Nothing leaves the room" }];
    expect(withAgreementItems(agreement(), "privacy", lines, LATER)).toMatchObject({
      sections: { privacy: lines },
      updatedAt: LATER,
    });
    expect(withAgreementItems(agreement({ status: "agreed" }), "privacy", lines, LATER)).toBeNull();
    expect(withAgreementItems(agreement({ status: "ended" }), "privacy", lines, LATER)).toBeNull();
  });

  it("keeps the 12 newest reviews, notes cut to their cap", () => {
    let a = agreement();
    for (let i = 0; i < 14; i++) {
      a = withReview(
        a,
        i === 13 ? "n".repeat(COACHING_MAX.note + 5) : `Review ${i}`,
        `2026-11-${String(i + 1).padStart(2, "0")}T09:00:00.000Z`
      );
    }
    expect(a.reviews).toHaveLength(COACHING_MAX.reviews);
    expect(a.reviews[0].note).toBe("Review 2");
    expect(a.reviews.at(-1)?.note).toHaveLength(COACHING_MAX.note);
    expect(withReview(agreement(), "  ", AT).reviews).toEqual([{ at: AT }]);
  });

  it("clears the review day once its review is logged, and keeps it for an early one", () => {
    const a = agreement({ status: "agreed", reviewOn: "2026-12-10" });
    // On the day, or after it: that day's review, so the day is done with.
    expect(withReview(a, "", LATER, "2026-12-10")).not.toHaveProperty("reviewOn");
    expect(withReview(a, "", LATER, "2026-12-12")).not.toHaveProperty("reviewOn");
    // Before it, or with today not known: the day still stands.
    expect(withReview(a, "", LATER, "2026-12-09").reviewOn).toBe("2026-12-10");
    expect(withReview(a, "", LATER).reviewOn).toBe("2026-12-10");
    expect(withReview(agreement(), "", LATER, "2026-12-10")).not.toHaveProperty("reviewOn");
  });
});

describe("labels and days", () => {
  it("reads days the British way and makes labels with no words of the record's own", () => {
    expect(dayLabel("2026-12-03")).toBe("3 Dec 2026");
    expect(dayLabel("2026-13-01")).toBe("");
    expect(dayLabel(undefined)).toBe("");
    expect(sessionLabel({ model: "oskar", date: "2026-12-03" })).toBe("OSKAR session · 3 Dec 2026");
    expect(agreementLabel({ status: "agreed", agreedAt: "2026-12-03T10:00:00.000Z" })).toBe(
      "Coaching agreement · agreed 3 Dec 2026"
    );
    expect(agreementLabel({ status: "ended", endedAt: "2026-12-04T10:00:00.000Z" })).toBe(
      "Coaching agreement · ended 4 Dec 2026"
    );
    expect(agreementLabel({ status: "draft" })).toBe("Coaching agreement · draft");
  });

  it("reads a stamp as the day it fell on where it runs, for the page", () => {
    // Local times either side of midnight: in any zone but UTC, one of
    // them falls on another UTC day.
    expect(localStampDay(new Date(2026, 11, 4, 0, 30).toISOString())).toBe("2026-12-04");
    expect(localStampDay(new Date(2026, 11, 3, 23, 30).toISOString())).toBe("2026-12-03");
    expect(localStampDay("not a time")).toBe("");
    expect(localStampDay(undefined)).toBe("");
  });
});
