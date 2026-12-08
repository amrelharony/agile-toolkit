// @vitest-environment node
/**
 * lib/quiz/banks — Quiz's built-in sets (P3.5's content step): the light
 * index matches the sets it loads, and every one of the 62 questions is a
 * well-formed, playable quiz question with a topic, inside P3.5's tighter
 * caps (4 options, 200-character prompts, always an explanation), linked
 * only to real Guide parts and patterns, and naming no certification, exam
 * or vendor, and none shares a run of 8 words with the 2020 Scrum Guide
 * (through Quiz's one normaliser, `guideWords`). The own-words check itself
 * is reviewer (b)'s and the owner's.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_SETS,
  BUILT_IN_SET_IDS,
  builtInSetInfo,
  isBuiltInSetId,
  loadBuiltInSet,
  type BuiltInQuestion,
  type BuiltInSet,
} from "@/lib/quiz/banks";
import { QUIZ_ID_RE, isPlayable, lineKey, questionProblems } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { GUIDE_2020 } from "@/lib/scrum-guide/guide-2020";
import { guidePlainText, isGuideSectionId } from "@/lib/scrum-guide/ids";
import { isPatternId } from "@/lib/scrum-patterns/ids";
import {
  GUIDE_RUN_WORDS,
  guideShingles,
  guideWords,
  sharesGuideRun,
} from "@/lib/quiz-tool/closeness";

const COUNTS: Record<string, number> = {
  "scrum-guide": 20,
  "scrum-in-practice": 12,
  "product-ownership": 10,
  flow: 10,
  "scrum-patterns": 10,
};

async function loadAll(): Promise<BuiltInSet[]> {
  const out: BuiltInSet[] = [];
  for (const id of BUILT_IN_SET_IDS) {
    const set = await loadBuiltInSet(id);
    expect(set, id).not.toBeNull();
    out.push(set as BuiltInSet);
  }
  return out;
}

async function allQuestions(): Promise<{ set: BuiltInSet; q: BuiltInQuestion }[]> {
  return (await loadAll()).flatMap((set) => set.questions.map((q) => ({ set, q })));
}

/** Whether a single-answer question's right option alone has the length `edge` picks (the longest or the shortest). */
function rightStandsOut(q: BuiltInQuestion, edge: (lengths: number[]) => number): boolean {
  const lengths = q.options.map((o) => o.length);
  const at = edge(lengths);
  return lengths[q.answer[0]] === at && lengths.filter((n) => n === at).length === 1;
}

const longestOf = (lengths: number[]) => Math.max(...lengths);
const shortestOf = (lengths: number[]) => Math.min(...lengths);

/** Every piece of text a set shows: its title and about, and each question's words. */
function textsOf(set: BuiltInSet): string[] {
  return [
    set.title,
    set.about,
    ...set.questions.flatMap((q) => [q.prompt, ...q.options, q.explain ?? "", q.topic]),
  ];
}

describe("the index", () => {
  it("lists the five sets P3.5 names, each once, 62 questions in all", () => {
    expect(BUILT_IN_SETS.map((s) => s.id)).toEqual([...BUILT_IN_SET_IDS]);
    expect(Object.fromEntries(BUILT_IN_SETS.map((s) => [s.id, s.count]))).toEqual(COUNTS);
    expect(BUILT_IN_SETS.reduce((n, s) => n + s.count, 0)).toBe(62);
  });

  it("says exactly what each loaded set holds: its title, count and topics", async () => {
    for (const set of await loadAll()) {
      const info = builtInSetInfo(set.id);
      expect(info, set.id).toBeDefined();
      expect(set.title, set.id).toBe(info?.title);
      expect(set.questions.length, set.id).toBe(info?.count);
      expect(Array.from(new Set(set.questions.map((q) => q.topic))), set.id).toEqual(info?.topics);
    }
  });

  it("loads nothing for an id it doesn't hold", async () => {
    expect(await loadBuiltInSet("nope")).toBeNull();
    expect(await loadBuiltInSet("constructor")).toBeNull();
    expect(await loadBuiltInSet(null)).toBeNull();
    expect(isBuiltInSetId("toString")).toBe(false);
    expect(builtInSetInfo("nope")).toBeUndefined();
  });

  it("imports no set statically, so a picker loads only the set picked", () => {
    const src = readFileSync(path.resolve(__dirname, "../../src/lib/quiz/banks/index.ts"), "utf8");
    const statics = Array.from(src.matchAll(/^(?:import|export)\s[^;]*?from\s+"([^"]+)"/gm));
    for (const m of statics) expect(m[0], m[1]).toMatch(/^(?:import|export) type /);
    const dynamic = Array.from(src.matchAll(/\bimport\(\s*"([^"]+)"\s*\)/g)).map((m) => m[1]);
    expect(dynamic.sort()).toEqual(BUILT_IN_SET_IDS.map((id) => `./${id}`).sort());
  });
});

describe("every built-in question", () => {
  it("is well formed and playable as it stands", async () => {
    for (const { q } of await allQuestions()) {
      expect(questionProblems(q), q.id).toEqual([]);
      expect(isPlayable(q), q.id).toBe(true);
    }
  });

  it("leaves checked, source and ref to the page that copies it", async () => {
    for (const { q } of await allQuestions()) {
      expect(q, q.id).not.toHaveProperty("checked");
      expect(q, q.id).not.toHaveProperty("source");
      expect(q, q.id).not.toHaveProperty("ref");
      expect(q, q.id).not.toHaveProperty("sourceRef");
    }
  });

  it("has a stable id, <set>-<nn>, numbered in order", async () => {
    for (const set of await loadAll()) {
      set.questions.forEach((q, i) => {
        expect(q.id).toBe(`${set.id}-${String(i + 1).padStart(2, "0")}`);
        expect(q.id).toMatch(QUIZ_ID_RE);
      });
    }
  });

  it("asks each question once across every set", async () => {
    const all = await allQuestions();
    expect(new Set(all.map(({ q }) => q.id)).size).toBe(62);
    expect(new Set(all.map(({ q }) => lineKey(q.prompt))).size).toBe(62);
  });

  it("keeps P3.5's caps: at most 4 options, prompts of 200 characters, no polls", async () => {
    for (const { q } of await allQuestions()) {
      expect(q.options.length, q.id).toBeLessThanOrEqual(4);
      expect(q.prompt.length, q.id).toBeLessThanOrEqual(200);
      expect(q.kind, q.id).not.toBe("poll");
    }
  });

  it("says why every answer is right, in one or two plain sentences", async () => {
    for (const { q } of await allQuestions()) {
      expect(q.explain?.trim().length ?? 0, q.id).toBeGreaterThan(20);
      expect((q.explain ?? "").length, q.id).toBeLessThanOrEqual(QUIZ_CAPS.explain);
      expect(q.explain, q.id).toMatch(/[.]$/);
    }
  });

  it("gives every question a short topic in sentence case", async () => {
    for (const { q } of await allQuestions()) {
      expect(q.topic.trim(), q.id).toBe(q.topic);
      expect(q.topic.length, q.id).toBeGreaterThan(0);
      expect(q.topic.length, q.id).toBeLessThanOrEqual(QUIZ_CAPS.tag);
      expect(q.topic[0], q.id).toBe(q.topic[0].toUpperCase());
    }
  });

  it("links every Scrum Guide question to a part of the Guide, and only to real parts", async () => {
    for (const { set, q } of await allQuestions()) {
      if (set.id === "scrum-guide") expect(q.guideRef, q.id).toBeDefined();
      if (q.guideRef !== undefined) expect(isGuideSectionId(q.guideRef), q.id).toBe(true);
    }
  });

  it("links every Scrum patterns question to its pattern, and no other set's", async () => {
    for (const { set, q } of await allQuestions()) {
      if (set.id === "scrum-patterns") {
        expect(isPatternId(q.patternId), q.id).toBe(true);
      } else {
        expect(q.patternId, q.id).toBeUndefined();
      }
    }
  });

  it("spreads the right answers across the options, so position gives nothing away", async () => {
    const singles = (await allQuestions()).filter(({ q }) => q.kind === "single");
    const positions = new Set(singles.map(({ q }) => q.answer[0]));
    expect(positions.size).toBe(4);
  });

  it("keeps the right option from standing out by its length, so always tapping the longest scores no better than chance", async () => {
    const singles = (await allQuestions()).filter(({ q }) => q.kind === "single");
    const longest = singles.filter(({ q }) => rightStandsOut(q, longestOf));
    const shortest = singles.filter(({ q }) => rightStandsOut(q, shortestOf));
    // Chance is about a quarter; a third or less overall leaves room for the odd one.
    expect(longest.length, longest.map(({ q }) => q.id).join(", ")).toBeLessThanOrEqual(
      Math.floor(singles.length / 3)
    );
    // Trimming every right answer would only turn the cue around.
    expect(shortest.length, shortest.map(({ q }) => q.id).join(", ")).toBeLessThanOrEqual(
      Math.floor(singles.length / 3)
    );
    for (const id of BUILT_IN_SET_IDS) {
      const mine = singles.filter(({ set }) => set.id === id);
      const n = longest.filter(({ set }) => set.id === id).length;
      expect(n, id).toBeLessThan(mine.length);
      expect(n, id).toBeLessThanOrEqual(Math.floor(mine.length / 2));
    }
  });

  it("varies the multi-answer keys, so no one set of picks always scores", async () => {
    const multis = (await allQuestions()).filter(({ q }) => q.kind === "multi");
    expect(multis.length).toBeGreaterThan(1);
    const keys = multis.map(({ q }) => q.answer.join(","));
    const most = Math.max(...keys.map((k) => keys.filter((other) => other === k).length));
    expect(most, keys.join(" | ")).toBeLessThanOrEqual(Math.floor(multis.length / 2));
    // Not every multi has all but one option right, and the wrong ones sit in different places.
    expect(new Set(multis.map(({ q }) => q.answer.length)).size).toBeGreaterThan(1);
    const wrong = multis.flatMap(({ q }) =>
      q.options.map((_, i) => i).filter((i) => !q.answer.includes(i))
    );
    expect(new Set(wrong).size).toBeGreaterThan(1);
  });

  it("uses True and False in about equal measure, both in every set with two or more", async () => {
    const tf = (await allQuestions()).filter(({ q }) => q.kind === "truefalse");
    for (const { q } of tf) expect(q.options, q.id).toEqual(["True", "False"]);
    const trues = tf.filter(({ q }) => q.answer[0] === 0).length;
    expect(Math.min(trues, tf.length - trues)).toBeGreaterThanOrEqual(Math.floor(tf.length * 0.4));
    for (const id of BUILT_IN_SET_IDS) {
      const mine = tf.filter(({ set }) => set.id === id);
      if (mine.length < 2) continue;
      expect(new Set(mine.map(({ q }) => q.answer[0])).size, id).toBe(2);
    }
  });

  it("names no certification, exam or vendor", async () => {
    const banned = [
      /\bPSM\b/,
      /\bCSM\b/,
      /\bPSPO\b/,
      /Professional Scrum/i,
      /certif/i,
      /\bexams?\b/i,
      /scrum\.org/i,
      /scrum alliance/i,
      /kahoot/i,
      /\bmentimeter\b/i,
    ];
    for (const set of await loadAll()) {
      for (const text of textsOf(set)) {
        for (const re of banned) expect(text, `${set.id}: ${text}`).not.toMatch(re);
      }
    }
  });

  it("titles and describes every set in plain words", async () => {
    for (const set of await loadAll()) {
      expect(set.title.length, set.id).toBeLessThanOrEqual(QUIZ_CAPS.title);
      expect(set.about.length, set.id).toBeLessThanOrEqual(QUIZ_CAPS.about);
      expect(set.about, set.id).toMatch(/\.$/);
    }
  });

  it("shares no run of 8 words with the 2020 Scrum Guide, in any of its words", async () => {
    const shingles = guideShingles(guidePlainText(GUIDE_2020));
    // The check really reads the Guide: thousands of runs, and one of its own lines is found.
    expect(shingles.size).toBeGreaterThan(2000);
    const line = guidePlainText(GUIDE_2020)
      .split("\n")
      .find((l) => guideWords(l).length >= GUIDE_RUN_WORDS + 2) as string;
    expect(sharesGuideRun(line, shingles)).toBe(true);
    for (const set of await loadAll()) {
      for (const text of textsOf(set)) {
        expect(sharesGuideRun(text, shingles), `${set.id}: ${text}`).toBe(false);
      }
    }
  });
});
