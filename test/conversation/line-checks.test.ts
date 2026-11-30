import { describe, expect, it } from "vitest";
import {
  HELP_CUE_IDS,
  LINE_CUE_IDS,
  LINE_CUE_WORDS,
  WATCH_CUE_IDS,
  lineChecks,
  lineCues,
  wordCount,
  type LineCueId,
} from "@/lib/conversation/line-checks";

/**
 * The shared line cues (Coaching Studio's practice, Feedback Studio's
 * composer): ids and the matched words, never a message, on our own lists.
 */

const ids = (text: string) => lineCues(text).map((c) => c.id);
const cue = (text: string, id: LineCueId) => lineCues(text).find((c) => c.id === id);

/** Each cue: a line that trips it (with the words it should report) and one that doesn't. */
const CASES: Record<LineCueId, { hit: string; match: string; miss: string }> = {
  question: {
    hit: "Thanks for that. How did the demo go?",
    match: "How did the demo go?",
    miss: "The demo went well.",
  },
  "their-view": {
    hit: "What do you think about the plan",
    match: "What do you think",
    miss: "I think the plan works",
  },
  specific: {
    hit: "In Tuesday's planning the story slipped",
    match: "Tuesday",
    miss: "In planning the story slipped",
  },
  "own-view": {
    hit: "I noticed the build was red",
    match: "I noticed",
    miss: "The build was red",
  },
  "team-or-work": {
    hit: "It slowed the team down",
    match: "team",
    miss: "It slowed things down",
  },
  "next-step": {
    hit: "Could we pair on it next sprint",
    match: "Could we",
    miss: "Pairing on it helped",
  },
  thanks: {
    hit: "Thank you for covering the call",
    match: "Thank you",
    miss: "You covered the call",
  },
  absolute: {
    hit: "This happens every time we release",
    match: "every time",
    miss: "This happened in the last release",
  },
  telling: {
    hit: "You need to update the board",
    match: "You need to",
    miss: "The board needs an update",
  },
  "you-are": {
    hit: "Honestly you're late again",
    match: "you're late",
    miss: "Honestly the call started late",
  },
  judgement: {
    hit: "That reply was rude",
    match: "rude",
    miss: "That reply was short",
  },
  "but-after-praise": {
    hit: "Great demo, but the slides ran long",
    match: "but",
    miss: "The slides ran long, but the demo landed",
  },
};

describe("lineCues: every cue, with a hit and a miss", () => {
  it("covers every cue id, helps first", () => {
    expect(Object.keys(CASES).sort()).toEqual([...LINE_CUE_IDS].sort());
    expect(LINE_CUE_IDS).toEqual([...HELP_CUE_IDS, ...WATCH_CUE_IDS]);
  });

  it.each(LINE_CUE_IDS.map((id) => [id]))("%s", (id) => {
    const { hit, match, miss } = CASES[id];
    expect(cue(hit, id)).toEqual({ id, match });
    expect(cue(miss, id)).toBeUndefined();
  });
});

describe("lineCues: how cues match", () => {
  it("lists each cue once, at its first match, in text order", () => {
    const cues = lineCues("You should always ask. I'd like us to try. What do you think?");
    expect(cues.map((c) => c.id)).toEqual([
      "telling",
      "absolute",
      "own-view",
      "team-or-work",
      "question",
      "their-view",
    ]);
    // A question cue is the whole question, from its sentence's start.
    expect(cues.find((c) => c.id === "question")?.match).toBe("What do you think?");
    expect(cues.find((c) => c.id === "own-view")?.match).toBe("I'd like");
  });

  it("matches whole words only, so a cue word inside another word never counts", () => {
    expect(ids("Trust the process")).not.toContain("team-or-work"); // "us" in "trust"
    expect(ids("A careful plan")).not.toContain("judgement");
    expect(ids("Nevertheless it shipped")).not.toContain("absolute");
    expect(ids("The steam rose")).not.toContain("team-or-work");
    expect(ids("A thankless job")).not.toContain("thanks");
  });

  it("matches in any case, and either apostrophe", () => {
    expect(cue("LET'S TRY IT", "next-step")?.match).toBe("LET'S");
    expect(cue("let’s try it", "next-step")?.match).toBe("let’s");
    expect(cue("You’re right", "you-are")?.match).toBe("You’re right");
    expect(cue("i felt unheard", "own-view")?.match).toBe("i felt");
  });

  it("you-are needs the word after it", () => {
    expect(cue("you are", "you-are")).toBeUndefined();
    expect(cue("I think you are.", "you-are")).toBeUndefined();
    expect(cue("you are careless with tests", "you-are")?.match).toBe("you are careless");
  });

  it("specific: a number, a day or a time word", () => {
    expect(cue("It took 3 tries", "specific")?.match).toBe("3");
    expect(cue("Standup at 9:30", "specific")?.match).toBe("9:30");
    expect(cue("Yesterday afternoon", "specific")?.match).toBe("Yesterday");
    expect(cue("It came up twice", "specific")?.match).toBe("twice");
    expect(cue("Since the 12th of March", "specific")?.match).toBe("12");
    expect(cue("Over the weekend", "specific")?.match).toBe("weekend");
    expect(ids("You may want to look")).not.toContain("specific");
  });

  it("own-view: first-person words, the longest phrase first", () => {
    expect(cue("Could you send me the notes", "own-view")?.match).toBe("me");
    expect(cue("My worry is the date", "own-view")?.match).toBe("My");
    expect(cue("I'd like to try", "own-view")?.match).toBe("I'd like");
  });

  it("team-or-work: we, us, our, team, work, sprint, users, customers", () => {
    for (const w of ["we", "us", "our", "team", "work", "sprint", "users", "customers"]) {
      expect(cue(`It mattered to ${w} a lot`, "team-or-work")?.match).toBe(w);
    }
  });

  it("absolute: always, never, constantly, every time, nobody", () => {
    for (const w of ["always", "never", "constantly", "every time", "nobody"]) {
      expect(cue(`It ${w} works`, "absolute")?.match).toBe(w);
    }
  });

  it("telling: you should, you need to, you must", () => {
    for (const w of ["you should", "you need to", "you must"]) {
      expect(cue(`Next time ${w} check`, "telling")?.match).toBe(w);
    }
  });

  it("judgement: our one list of words", () => {
    expect([...LINE_CUE_WORDS.judgement]).toEqual([
      "lazy",
      "rude",
      "careless",
      "sloppy",
      "arrogant",
      "unprofessional",
      "selfish",
      "annoying",
      "useless",
      "attitude",
    ]);
    for (const w of LINE_CUE_WORDS.judgement)
      expect(cue(`That was ${w}`, "judgement")?.match).toBe(w);
  });

  it("but-after-praise: a but only once praise came before it", () => {
    expect(cue("Thanks for the review, but next time ask first", "but-after-praise")?.match).toBe(
      "but"
    );
    expect(cue("But the demo was great", "but-after-praise")).toBeUndefined();
    expect(cue("It was fine but slow", "but-after-praise")).toBeUndefined();
    expect(cue("A great job butler", "but-after-praise")).toBeUndefined();
  });

  it("is empty for empty or blank text, and for what isn't text", () => {
    expect(lineCues("")).toEqual([]);
    expect(lineCues("   ")).toEqual([]);
    expect(lineCues(undefined as unknown as string)).toEqual([]);
  });

  it("never returns a message: only an id and the words as typed", () => {
    for (const c of lineCues("Great work, but you are never on time? Thanks!")) {
      expect(Object.keys(c).sort()).toEqual(["id", "match"]);
    }
  });

  it("reads a long line quickly", () => {
    const long = "word ".repeat(5_000);
    const t = performance.now();
    lineCues(`${long}?`);
    lineCues(long);
    expect(performance.now() - t).toBeLessThan(1_000);
  });
});

describe("wordCount", () => {
  it("counts words, a contraction or a hyphenated word as one", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("   ")).toBe(0);
    expect(wordCount("One two  three")).toBe(3);
    expect(wordCount("I'd like a well-known fix, please!")).toBe(6);
    expect(wordCount("It’s nearly done")).toBe(3);
    expect(wordCount("مرحبا بالفريق")).toBe(2);
    expect(wordCount(undefined as unknown as string)).toBe(0);
  });
});

describe("lineChecks: Coaching Studio's grouping", () => {
  it("groups the cues into helps and watch, with the word count", () => {
    const out = lineChecks(
      "Thanks for stepping in. You always rush the demo, but what do you think?"
    );
    expect(out.helps.map((c) => c.id)).toEqual(["thanks", "question", "their-view"]);
    expect(out.watch.map((c) => c.id)).toEqual(["absolute", "but-after-praise"]);
    expect(out.words).toBe(14);
  });

  it("is empty for a plain line with no cues", () => {
    expect(lineChecks("The board moved.")).toEqual({ helps: [], watch: [], words: 3 });
  });
});
