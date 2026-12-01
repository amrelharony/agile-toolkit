// @vitest-environment node
/**
 * Know Each Other's model: the one reader (malformed and old rows, item ids
 * kept as they are, bad heads dropped with their items, reading twice gives
 * the same row), the head ids, the caps and a row at every cap in 3-byte
 * text, who has left the team and who hasn't started, the writes that answer
 * a prompt or fill a branch, the Johari panes, the words and things people
 * share, the settings' normaliser and prompt rules, and the Markdown (which
 * never holds a game fact).
 */

import { describe, expect, it } from "vitest";
import { SECTION_ID_PATTERN } from "@/lib/sectioned/model";
import {
  ENTITY_ROW_MAX_BYTES,
  KNOW_MAX,
  type KnowProfile,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { exampleId } from "@/lib/utils/example-id";
import { newKnowHeadId, newKnowProfileId } from "@/lib/know-each-other/ids";
import {
  KNOW_EPOCH,
  checkPerson,
  controlName,
  isOnTeam,
  listedNames,
  manualProgress,
  mapProgress,
  notStarted,
  partSize,
  peopleWhoLeft,
  profileLine,
  readKnowProfile,
  readKnowProfiles,
  validatePerson,
  withBranchLabel,
  withHeadItems,
  withItemLinks,
  withoutBranch,
} from "@/lib/know-each-other/model";
import { commonWords, thingLine, thingsInCommon } from "@/lib/know-each-other/common";
import { johariPanes, ownWords } from "@/lib/know-each-other/johari";
import {
  FACT_BANK,
  FACT_PROMPTS,
  MANUAL_BANK,
  MANUAL_PROMPTS,
  MAP_BANK,
  MAP_BRANCHES,
} from "@/lib/know-each-other/prompts";
import {
  KNOW_SETTINGS_INITIAL,
  addPrompts,
  normalizeKnowSettings,
  restorePromptProblem,
  skippedPromptsText,
  validatePrompt,
} from "@/lib/know-each-other/state";
import { KNOW_WORD_SETS, plural } from "@/lib/know-each-other/words";
import { KNOW_PROFILE } from "../stores/phase44-fixtures";
import { buildExample } from "@/app/(tools)/know-each-other/example";
import { knowToMarkdown } from "@/app/(tools)/know-each-other/markdown";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-25T09:00:00.000Z";

const person = (over: Partial<KnowProfile> = {}): KnowProfile => ({
  id: "know_a",
  name: "Maya",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const member = (id: string, name: string): TeamMember => ({ id, name }) as TeamMember;

describe("readKnowProfiles", () => {
  it("drops rows with no id or no name, unknown keys, repeats, and keeps 50", () => {
    const rows = [
      { name: "No id" },
      { id: "know_x", name: "   " },
      { id: "know_y", name: "Bidi‮name" },
      { ...person(), secret: "drop me" },
      { ...person(), name: "Second Maya" },
      ...Array.from({ length: 60 }, (_, i) => person({ id: `know_${i}`, name: `P${i}` })),
    ];
    const read = readKnowProfiles(rows);
    expect(read).toHaveLength(KNOW_MAX.profiles);
    expect(read[0]).toEqual(person());
    expect(read[0]).not.toHaveProperty("secret");
    expect(readKnowProfiles("nope")).toEqual([]);
    expect(readKnowProfiles(null)).toEqual([]);
  });

  it("keeps the base's fixture as it is, but the words its set doesn't have", () => {
    // The fixture's "calm" and "curious" aren't in "How I work": the window drops them.
    const read = readKnowProfile(KNOW_PROFILE)!;
    expect(read.manual).toEqual(KNOW_PROFILE.manual);
    expect(read.map).toEqual(KNOW_PROFILE.map);
    expect(read.facts).toEqual(KNOW_PROFILE.facts);
    expect(read.windows).toBeUndefined();
  });

  it("keeps item ids of 1 to 64 characters as they are, and drops bad heads with their items", () => {
    const raw = person({
      manual: {
        heads: [
          { id: "reach-me", label: "Reach me" },
          { id: "Bad Id", label: "Dropped" },
          { id: "reach-me", label: "Again" },
          { id: "best-work", label: "" },
        ],
        answers: {
          "reach-me": [{ id: "Ab_9-x", text: "Message me" }],
          "Bad Id": [{ id: "z", text: "gone" }],
        },
      },
      map: {
        heads: [{ id: "fun", label: "Fun" }],
        items: {
          fun: [
            { id: "x".repeat(64), text: "Hiking" },
            { id: "x".repeat(65), text: "too long an id" },
            { id: "Ab_9-x", text: "repeats the answer's id" },
          ],
        },
      },
    });
    const read = readKnowProfile(raw)!;
    expect(read.manual?.heads).toEqual([{ id: "reach-me", label: "Reach me" }]);
    expect(read.manual?.answers).toEqual({ "reach-me": [{ id: "Ab_9-x", text: "Message me" }] });
    expect(read.map?.items.fun).toEqual([{ id: "x".repeat(64), text: "Hiking" }]);
    // Reading twice gives the same row.
    expect(readKnowProfile(read)).toEqual(read);
  });

  it("reads malformed parts as nothing, never crashing", () => {
    const read = readKnowProfile({
      id: "know_m",
      name: "Omar",
      manual: "nope",
      map: { heads: "x", items: 3 },
      facts: "not a list",
      windows: [{ setId: "nope" }, { setId: "with-people", self: "x" }],
      createdAt: "yesterday",
      repliedAt: 5,
    })!;
    expect(read).toEqual({
      id: "know_m",
      name: "Omar",
      createdAt: KNOW_EPOCH,
      updatedAt: KNOW_EPOCH,
    });
  });

  it("keeps facts to 3 of 120, with playedAt only when it is an ISO time", () => {
    const read = readKnowProfile(
      person({
        facts: [
          { id: "f1", text: "x".repeat(200), playedAt: "soon" },
          { id: "f2", text: "Two", playedAt: LATER },
          { id: "f3", text: "Three" },
          { id: "f4", text: "Four" },
        ],
      })
    )!;
    expect(read.facts).toHaveLength(3);
    expect(read.facts![0].text).toHaveLength(KNOW_MAX.fact);
    expect(read.facts![0]).not.toHaveProperty("playedAt");
    expect(read.facts![1].playedAt).toBe(LATER);
  });

  it("keeps a window's own words in its set (4 at most) and only sound totals", () => {
    const good = {
      setId: "with-people",
      self: ["listener", "listener", "nope", "fair", "funny", "honest", "tactful"],
      peers: { counts: { listener: 3 }, people: 4, how: "pass", at: AT },
    };
    const read = readKnowProfile(
      person({
        windows: [
          good,
          { ...good, self: ["fair"] },
          {
            setId: "how-i-work",
            self: ["steady"],
            peers: { counts: { steady: 9 }, people: 4, how: "pass", at: AT },
          },
          {
            setId: "what-i-bring",
            peers: { counts: { curious: 1 }, people: 2, how: "paper", at: AT },
          },
        ] as never,
      })
    )!;
    expect(read.windows).toEqual([
      {
        setId: "with-people",
        self: ["listener", "fair", "funny", "honest"],
        peers: good.peers,
      },
      { setId: "how-i-work", self: ["steady"] },
    ]);
  });
});

describe("ids", () => {
  it("makes head ids of the kit's shape, and profile ids", () => {
    for (let i = 0; i < 200; i++) expect(newKnowHeadId()).toMatch(SECTION_ID_PATTERN);
    expect(newKnowProfileId()).toMatch(/^know_[A-Za-z0-9_-]{8}$/);
  });

  it("gives every starter and bank line an id of the kit's shape, within the caps", () => {
    for (const list of [MANUAL_BANK, MAP_BANK, FACT_BANK]) {
      const ids = new Set(list.map((l) => l.id));
      expect(ids.size).toBe(list.length);
      for (const l of list) {
        expect(l.id).toMatch(SECTION_ID_PATTERN);
        expect(l.label.length).toBeLessThanOrEqual(KNOW_MAX.promptLabel);
        expect(l.text.length).toBeLessThanOrEqual(KNOW_MAX.promptText);
        expect(l.tags.length).toBeGreaterThan(0);
      }
    }
    expect([MANUAL_PROMPTS.length, MAP_BRANCHES.length, FACT_PROMPTS.length]).toEqual([8, 8, 10]);
    expect([MANUAL_BANK.length, MAP_BANK.length, FACT_BANK.length]).toEqual([16, 14, 14]);
  });

  it("has three word sets of 12, each word id of the kit's shape", () => {
    expect(KNOW_WORD_SETS.map((s) => s.id)).toEqual(["how-i-work", "with-people", "what-i-bring"]);
    for (const s of KNOW_WORD_SETS) {
      expect(s.words).toHaveLength(12);
      expect(new Set(s.words.map((w) => w.id)).size).toBe(12);
      for (const w of s.words) expect(w.id).toMatch(SECTION_ID_PATTERN);
    }
  });
});

describe("a row at every cap", () => {
  it("stays under 40 KB in 3-byte text, far below the entity cap", () => {
    const t = (n: number) => "語".repeat(n);
    const heads = (n: number, p: string) =>
      Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, label: t(KNOW_MAX.promptLabel) }));
    const manualHeads = heads(KNOW_MAX.prompts, "m");
    const mapHeads = heads(KNOW_MAX.branches, "b");
    const row = readKnowProfile({
      id: "know_full",
      name: t(KNOW_MAX.name),
      memberId: "x".repeat(64),
      manual: {
        heads: manualHeads,
        answers: Object.fromEntries(
          manualHeads.map((h, i) => [h.id, [{ id: `a${i}`, text: t(KNOW_MAX.answer) }]])
        ),
      },
      map: {
        heads: mapHeads,
        items: Object.fromEntries(
          mapHeads.map((h, i) => [
            h.id,
            Array.from({ length: KNOW_MAX.branchItems }, (_, k) => ({
              id: `i${i}-${k}`,
              text: t(KNOW_MAX.mapItem),
            })),
          ])
        ),
      },
      facts: Array.from({ length: KNOW_MAX.facts }, (_, i) => ({
        id: `f${i}`,
        text: t(KNOW_MAX.fact),
        playedAt: AT,
      })),
      windows: KNOW_WORD_SETS.map((s) => ({
        setId: s.id,
        self: s.words.slice(0, 4).map((w) => w.id),
        peers: {
          counts: Object.fromEntries(s.words.map((w) => [w.id, 99])),
          people: 99,
          how: "paper",
          at: AT,
        },
      })),
      repliedAt: AT,
      createdAt: AT,
      updatedAt: AT,
    })!;
    expect(row.map?.heads).toHaveLength(KNOW_MAX.branches);
    expect(jsonBytes(row)).toBeLessThan(40 * 1024);
    expect(jsonBytes(row)).toBeLessThan(ENTITY_ROW_MAX_BYTES);
  });
});

describe("people", () => {
  const roster = [member("m1", "Maya"), member("m2", "Omar"), member(exampleId("m3"), "Lena")];

  it("checks a person to add: blank, hidden characters, taken, full, and the roster's spelling", () => {
    expect(checkPerson("  ", [], roster)).toMatchObject({ ok: false, code: "blank" });
    expect(checkPerson("Bad‮", [], roster)).toMatchObject({ ok: false, code: "hidden" });
    expect(checkPerson("maya", [person()], roster)).toMatchObject({
      ok: false,
      code: "exists",
      text: "Maya already has entries here.",
    });
    // An example row of the same name doesn't count.
    expect(checkPerson("maya", [person({ id: exampleId("x") })], roster).ok).toBe(true);
    const fifty = Array.from({ length: 50 }, (_, i) => person({ id: `k${i}`, name: `P${i}` }));
    expect(checkPerson("Ravi", fifty, roster)).toMatchObject({ ok: false, code: "full" });
    expect(checkPerson("  omar ", [], roster)).toEqual({
      ok: true,
      values: { name: "Omar", memberId: "m2" },
    });
    // Example members never lend their id.
    expect(checkPerson("lena", [], roster)).toEqual({ ok: true, values: { name: "lena" } });
    expect(validatePerson({ name: "" }, [], roster)).toEqual({
      ok: false,
      errors: { name: "Enter a name." },
    });
  });

  it("knows who is on the team, who left and who hasn't started", () => {
    const maya = person({ memberId: "m1" });
    const gone = person({ id: "know_b", name: "Sam", memberId: "m9" });
    const typed = person({ id: "know_c", name: "omar" });
    const ex = person({ id: exampleId("e"), name: "Ravi", memberId: "m8" });
    expect(isOnTeam(maya, roster)).toBe(true);
    expect(isOnTeam(typed, roster)).toBe(true);
    expect(isOnTeam(gone, roster)).toBe(false);
    expect(peopleWhoLeft([maya, gone, typed, ex], roster).map((p) => p.id)).toEqual(["know_b"]);
    // Nobody on the Team page: nobody has left.
    expect(peopleWhoLeft([gone], [member(exampleId("x"), "X")])).toEqual([]);
    expect(notStarted([maya], roster).map((m) => m.name)).toEqual(["Omar"]);
  });

  it("never says a re-added teammate both is on the team and has left", () => {
    // Maya was removed from the Team page and added again: same name, a new id.
    const maya = person({ memberId: "m1" });
    const again = [member("m7", "Maya"), member("m2", "Omar")];
    expect(isOnTeam(maya, again)).toBe(true);
    expect(peopleWhoLeft([maya], again)).toEqual([]);
    expect(notStarted([maya], again).map((m) => m.name)).toEqual(["Omar"]);
  });

  it("says what each person has filled in, facts as a count only", () => {
    const p = person({
      manual: {
        heads: [{ id: "reach-me", label: "Reach" }],
        answers: { "reach-me": [{ id: "a", text: "Chat" }] },
      },
      map: {
        heads: [
          { id: "fun", label: "Fun" },
          { id: "joys", label: "Joys" },
        ],
        items: { fun: [{ id: "i", text: "Hiking" }], joys: [] },
      },
      facts: [{ id: "f", text: "A secret fact" }],
      windows: [{ setId: "with-people", self: ["fair"] }],
    });
    expect(manualProgress(p, MANUAL_PROMPTS)).toEqual({ answered: 1, of: 8 });
    expect(mapProgress(p)).toEqual({ branches: 1, items: 1 });
    const line = profileLine(p, MANUAL_PROMPTS);
    expect(line).toBe("1 of 8 answers · 1 branch · 1 fact · Johari: With other people");
    expect(line).not.toContain("secret");
    expect(profileLine(person(), MANUAL_PROMPTS)).toBe("Nothing filled in yet.");
    expect(partSize(p, "manual")).toBe(1);
    expect(partSize(p, "map")).toBe(1);
    expect(plural(1, "branch", "branches")).toBe("1 branch");
  });
});

describe("writes", () => {
  it("answers a prompt, writing its head the first time with its label", () => {
    const head = { id: "reach-me", label: "Best ways to reach me" };
    const r = withHeadItems(person(), "manual", head, [{ id: "a", text: "Chat" }], LATER);
    expect(r).toEqual({
      ok: true,
      profile: person({
        manual: { heads: [head], answers: { "reach-me": [{ id: "a", text: "Chat" }] } },
        updatedAt: LATER,
      }),
    });
  });

  it("makes room by dropping empty heads, and refuses when every head holds something", () => {
    const heads = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, label: `B${i}` }));
    const full = person({
      map: {
        heads,
        items: Object.fromEntries(heads.map((h) => [h.id, [{ id: `${h.id}-1`, text: "x" }]])),
      },
    });
    const refused = withHeadItems(full, "map", { id: "new", label: "New" }, [], LATER);
    expect(refused).toEqual({
      ok: false,
      problem: "This map has 8 branches. Remove one to start another.",
    });
    const roomy = person({ map: { heads, items: { b0: [{ id: "x", text: "x" }] } } });
    const r = withHeadItems(roomy, "map", { id: "new", label: "New" }, [], LATER);
    expect(r.ok && r.profile.map?.heads.map((h) => h.id)).toEqual([
      "b0",
      "b2",
      "b3",
      "b4",
      "b5",
      "b6",
      "b7",
      "new",
    ]);
  });

  it("refuses more items than a head holds, never cutting the newer line", () => {
    const head = { id: "feedback", label: "How I like feedback" };
    const answered = person({
      manual: { heads: [head], answers: { feedback: [{ id: "new", text: "Written" }] } },
    });
    // An Undo of a cleared answer after a new one was written: [old, new].
    const two = [
      { id: "old", text: "Spoken" },
      { id: "new", text: "Written" },
    ];
    expect(withHeadItems(answered, "manual", head, two, LATER)).toEqual({
      ok: false,
      problem: "This prompt already has an answer. Clear it first to bring this one back.",
    });
    const branch = { id: "fun", label: "Fun" };
    const seven = Array.from({ length: 7 }, (_, i) => ({ id: `i${i}`, text: `Thing ${i}` }));
    expect(withHeadItems(person(), "map", branch, seven, LATER)).toEqual({
      ok: false,
      problem: "This branch is full (6). Delete a line to bring this one back.",
    });
    const six = withHeadItems(person(), "map", branch, seven.slice(0, 6), LATER);
    expect(six.ok && six.profile.map?.items.fun).toHaveLength(6);
  });

  it("renames and removes a branch, and records a send's links without stamping", () => {
    const head = { id: "fun", label: "Fun" };
    const p = person({ map: { heads: [head], items: { fun: [{ id: "i", text: "Hiking" }] } } });
    const renamed = withBranchLabel(p, head, "  Weekends ", LATER);
    expect(renamed.ok && renamed.profile.map?.heads).toEqual([{ id: "fun", label: "Weekends" }]);
    expect(withBranchLabel(p, head, " ", LATER)).toEqual({
      ok: false,
      problem: "Give the branch a name.",
    });
    expect(withoutBranch(p, "fun", LATER)).toEqual(person({ updatedAt: LATER }));
    const link = { route: "agreement-rule" as const, targetId: "r1", at: LATER };
    const sent = withItemLinks(p, "map", "fun", "i", () => [link])!;
    expect(sent.map?.items.fun[0].sentTo).toEqual([link]);
    expect(sent.updatedAt).toBe(AT);
    expect(withItemLinks(p, "map", "fun", "nope", () => [link])).toBeNull();
  });
});

describe("johari panes", () => {
  const window = {
    setId: "with-people" as const,
    self: ["listener", "funny"],
    peers: { counts: { listener: 4, encouraging: 2 }, people: 5, how: "pass" as const, at: AT },
  };

  it("puts each word in one pane, from the picks", () => {
    const panes = johariPanes(window)!;
    expect(panes.open.map((w) => [w.id, w.count])).toEqual([["listener", 4]]);
    expect(panes.blind.map((w) => w.id)).toEqual(["encouraging"]);
    expect(panes.hidden.map((w) => w.id)).toEqual(["funny"]);
    expect(panes.unknown).toHaveLength(9);
    expect(ownWords(window)).toEqual(["Good listener", "Funny"]);
  });

  it("shows no window without the team's totals from at least 3 people", () => {
    expect(johariPanes({ setId: "with-people", self: ["fair"] })).toBeNull();
    expect(johariPanes({ ...window, peers: { ...window.peers, people: 2 } })).toBeNull();
    expect(johariPanes(undefined)).toBeNull();
  });
});

describe("what people share", () => {
  it("finds words two or more people use, one count a person", () => {
    const common = commonWords([
      { name: "Maya", text: "Mornings, a message in the channel. Messages are best." },
      { name: "Omar", text: "A message is fine; mornings are busy." },
      { name: "Ravi", text: "Call me." },
    ]);
    expect(common.map((w) => [w.word, w.people])).toEqual([
      ["message", ["Maya", "Omar"]],
      ["mornings", ["Maya", "Omar"]],
    ]);
    expect(commonWords([{ name: "Maya", text: "Alone" }])).toEqual([]);
  });

  it("finds things in common across the maps, with each person's branch", () => {
    const [maya, , lena] = buildExample(new Date(AT));
    const things = thingsInCommon([maya, lena]);
    const hiking = things.find((t) => t.word.startsWith("hik"));
    expect(hiking && thingLine(hiking)).toBe(
      "hiking: Maya (What I do for fun), Lena (What I do for fun)"
    );
  });

  it("names an example row apart only beside a real row of the same name", () => {
    const [maya, , lena] = buildExample(new Date(AT));
    const realMaya = person({
      id: "know_real",
      map: {
        heads: [{ id: "fun", label: "Fun" }],
        items: { fun: [{ id: "r1", text: "Hiking trips" }] },
      },
    });
    expect(controlName(maya)).toBe("Maya (example)");
    expect(controlName(realMaya)).toBe("Maya");
    const names = listedNames([maya, lena, realMaya]);
    expect(names.get(maya.id)).toBe("Maya (example)");
    expect(names.get(lena.id)).toBe("Lena");
    expect(names.get("know_real")).toBe("Maya");
    const hiking = thingsInCommon([maya, realMaya]).find((t) => t.word.startsWith("hik"));
    expect(hiking?.people.map((p) => p.name)).toEqual(["Maya (example)", "Maya"]);
  });
});

describe("settings", () => {
  it("starts on the starter lists, and rebuilds whatever was stored", () => {
    expect(normalizeKnowSettings(undefined)).toEqual(KNOW_SETTINGS_INITIAL);
    const s = normalizeKnowSettings({
      manualPrompts: [
        { id: "a", label: "One", text: "Q1" },
        { id: "a", label: "Two", text: "Q2" },
        { id: "Bad", label: "Three", text: "Q3" },
        { id: "b", label: " one ", text: "Q4" },
        { id: "c", label: "x".repeat(60), text: "y".repeat(200) },
      ],
      mapBranches: [],
      factsAsked: 9,
      wordSetId: "nope",
      linkParts: ["words", "manual", "nope", "manual"],
      extra: true,
    });
    expect(s.manualPrompts).toEqual([
      { id: "a", label: "One", text: "Q1" },
      { id: "c", label: "x".repeat(40), text: "y".repeat(160) },
    ]);
    expect(s.mapBranches).toEqual([]);
    expect(s.factPrompts).toHaveLength(10);
    expect(s.factsAsked).toBe(2);
    expect(s.wordSetId).toBe("with-people");
    expect(s.linkParts).toEqual(["manual", "words"]);
    expect(s).not.toHaveProperty("extra");
  });

  it("checks a typed prompt: label, a label already there, room, and a question", () => {
    const list = [{ id: "a", label: "Focus", text: "When?" }];
    expect(validatePrompt({ label: " focus ", text: "Q" }, list, "manual")).toEqual({
      ok: false,
      errors: { label: "This list already has “focus”." },
    });
    expect(validatePrompt({ label: "Focus", text: "Q2" }, list, "manual", "a")).toEqual({
      ok: true,
      values: { label: "Focus", text: "Q2" },
    });
    expect(validatePrompt({ label: "", text: "" }, list, "manual")).toEqual({
      ok: false,
      errors: { label: "Give it a short label.", text: "Write the question." },
    });
    const eight = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, label: `B${i}`, text: "Q" }));
    expect(validatePrompt({ label: "New", text: "Q" }, eight, "map")).toEqual({
      ok: false,
      errors: { label: "This list is full (8 branches)." },
    });
  });

  it("adds prompts within the cap, skipping repeats by label or question", () => {
    let n = 0;
    const r = addPrompts(
      [{ id: "a", label: "Focus", text: "When?" }],
      [
        { label: "focus", text: "Other" },
        { label: "Other", text: "when?" },
        { label: "New", text: "Q" },
        { label: "", text: "Q" },
      ],
      "manual",
      () => `n${++n}`
    );
    expect(r.added).toEqual([{ id: "n1", label: "New", text: "Q" }]);
    expect(r.skippedAt).toEqual([0, 1, 3]);
    expect(r.skipped).toBe(3);
    expect(r.repeatAt).toEqual([0, 1]);
    expect(r.fullAt).toEqual([]);
  });

  it("says why suggestions were left out: a full list, or ones like them already there", () => {
    let n = 0;
    const five = Array.from({ length: 5 }, (_, i) => ({
      id: `p${i}`,
      label: `P${i}`,
      text: `Q${i}`,
    }));
    // Two suggestions with one label: the second repeats the first, though the list isn't full.
    const twins = addPrompts(
      five,
      [
        { label: "Focus", text: "When?" },
        { label: "focus", text: "Other?" },
      ],
      "manual",
      () => `n${++n}`
    );
    expect(twins.added).toHaveLength(1);
    expect(twins.repeatAt).toEqual([1]);
    expect(skippedPromptsText("manual", twins)).toBe(
      "The list already has a prompt like this one."
    );
    expect(skippedPromptsText("map", { fullAt: [], repeatAt: [0, 2] })).toBe(
      "The list already has branches like 2 of these."
    );
    const nine = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`,
      label: `P${i}`,
      text: `Q${i}`,
    }));
    const full = addPrompts(
      nine,
      [
        { label: "A", text: "A?" },
        { label: "B", text: "B?" },
      ],
      "manual",
      () => `n${++n}`
    );
    expect(full.fullAt).toEqual([1]);
    expect(skippedPromptsText("manual", full)).toBe("This list is full (10 prompts).");
    expect(skippedPromptsText("manual", { fullAt: [], repeatAt: [] })).toBeNull();
  });

  it("says when a removed prompt can't come back: its label again, or a full list", () => {
    const line = { id: "x", label: "Focus", text: "When?" };
    const nine = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`,
      label: `P${i}`,
      text: `Q${i}`,
    }));
    expect(restorePromptProblem(nine, line, "manual")).toBeNull();
    expect(
      restorePromptProblem([...nine, { id: "y", label: "Other", text: "?" }], line, "manual")
    ).toBe("Couldn't bring back “Focus”: this list is full (10 prompts). Remove one first.");
    expect(restorePromptProblem([{ id: "y", label: "FOCUS", text: "New?" }], line, "manual")).toBe(
      "Couldn't bring back “Focus”: the list has “FOCUS” again."
    );
    const eight = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, label: `B${i}`, text: "Q" }));
    expect(restorePromptProblem(eight, line, "map")).toBe(
      "Couldn't bring back “Focus”: this list is full (8 branches). Remove one first."
    );
  });
});

describe("knowToMarkdown", () => {
  const example = buildExample(new Date(AT));

  it("exports manuals, maps and windows, never a game fact", () => {
    const md = knowToMarkdown(example, { today: "2026-11-30", manualPrompts: MANUAL_PROMPTS });
    expect(md.startsWith("# Know each other\n\n30 Nov 2026\n\n## Maya")).toBe(true);
    expect(md).toContain(
      "### User manual\n\n- **Best ways to reach me:** A message in the team channel."
    );
    expect(md).toContain("### Personal map\n\n- What I do for fun\n  - Hiking\n  - Board games");
    expect(md).toContain("### Johari window (With other people)");
    expect(md).toContain("- Open: Good listener (4 of 5), Plain-spoken (2 of 5)");
    expect(md).toContain("- Hidden: Funny, Fair");
    expect(md).toContain("Personal maps are a Management 3.0 practice");
    expect(md).toContain("The Johari window is Joseph Luft and Harrington Ingham's model (1955).");
    expect(md.trimEnd().endsWith("Share it only with your team.")).toBe(true);
    for (const p of example) for (const f of p.facts ?? []) expect(md).not.toContain(f.text);
  });

  it("exports one person, with an answer under its prompt's label now", () => {
    const md = knowToMarkdown(example, {
      today: "",
      person: exampleId("know-ravi"),
      manualPrompts: [{ id: "help-with", label: "Ask me for", text: "?" }],
    });
    expect(md.startsWith("# Ravi\n\n### User manual")).toBe(true);
    expect(md).toContain("- **Ask me for:** Mobile builds and release notes.");
    expect(md).toContain("- **How I like feedback:** One to one");
    expect(md).not.toContain("## Maya");
  });
});
