// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  WALL_POSTS_MAX,
  WALL_SESSIONS_MAX,
  mergeSessionPosts,
  normalizeSession,
  normalizeWallData,
  rankedPosts,
  sentKey,
  sessionFromDraft,
  sessionFromResult,
  topTen,
  unmergeSessionPosts,
  validateWallDraft,
  withThemes,
  type WallSession,
} from "@/lib/audience-wall/model";
import {
  cloudTexts,
  duplicateGroups,
  hasWords,
  keywordGroups,
  postWords,
  wordCloud,
  wordCloudView,
} from "@/lib/audience-wall/words";
import { sessionMarkdown, wallsMarkdown } from "@/lib/audience-wall/markdown";
import { wallFilename } from "@/app/(tools)/audience-wall/markdown";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * Audience Wall's pure logic: saved walls rebuilt field by field (anonymous
 * by construction), a live result and a typed draft turned into walls,
 * merges and themes on a saved wall, the word cloud and the keyword and
 * duplicate fallbacks, and the Markdown.
 */

const AT = "2026-11-12T10:00:00.000Z";

function wall(over: Partial<WallSession> = {}): WallSession {
  return {
    id: "wall_one",
    kind: "questions",
    prompt: "What should we ask the CTO?",
    savedAt: AT,
    source: "room",
    posts: [
      { id: "p1", text: "When is the next release?", votes: 4, merged: [] },
      { id: "p2", text: "When do we release next?", votes: 1, merged: [] },
      { id: "p3", text: "Who owns onboarding?", votes: 2, merged: [], answered: true },
    ],
    themes: [],
    sent: [],
    ...over,
  };
}

describe("reading saved walls back", () => {
  it("keeps a clean wall as it is", () => {
    expect(normalizeSession(wall())).toEqual(wall());
  });

  it("drops what can't be a wall, a post, a link or a theme", () => {
    expect(normalizeSession({ ...wall(), prompt: "  " })).toBeNull();
    expect(normalizeSession({ ...wall(), savedAt: "yesterday" })).toBeNull();
    const messy = normalizeSession({
      ...wall(),
      kind: "nonsense",
      author: "Alex",
      posts: [
        { id: "p1", text: "Fine", votes: -3, merged: ["x", 7], memberId: "alice" },
        { id: "p1", text: "Same id", votes: 0, merged: [] },
        { id: "bad id!", text: "Bad id", votes: 0, merged: [] },
        { id: "p2", text: "‮hidden\u0007", votes: 1e9, merged: [], re: "p9" },
      ],
      themes: [
        { name: "Mine", postIds: ["p1", "p9"] },
        { name: "", postIds: ["p2"] },
      ],
      sent: [{ key: "k", title: "T", sentTo: [{ route: "backlog-story" }] }],
    })!;
    expect(messy.kind).toBe("answers");
    expect(messy.posts).toEqual([
      { id: "p1", text: "Fine", votes: 0, merged: ["x"] },
      { id: "p2", text: "hidden", votes: 100_000, merged: [] },
    ]);
    expect(JSON.stringify(messy)).not.toContain("alice");
    expect(JSON.stringify(messy)).not.toContain("Alex");
    expect(messy.themes).toEqual([{ name: "Mine", postIds: ["p1"] }]);
    expect(messy.sent).toEqual([{ key: "k", title: "T", sentTo: [] }]);
  });

  it("keeps each wall once, newest first, at most a hundred", () => {
    const many = Array.from({ length: WALL_SESSIONS_MAX + 5 }, (_, i) =>
      wall({ id: `wall_${i}`, savedAt: new Date(Date.parse(AT) + i * 60_000).toISOString() })
    );
    const data = normalizeWallData({ sessions: [...many, many[0]] });
    expect(data.sessions).toHaveLength(WALL_SESSIONS_MAX);
    expect(data.sessions[0].id).toBe(`wall_${WALL_SESSIONS_MAX + 4}`);
    expect(normalizeWallData(null)).toEqual({ sessions: [] });
  });
});

describe("making a wall", () => {
  it("saves a live result with its own post ids, links kept by place", () => {
    const s = sessionFromResult(
      {
        prompt: "Ideas for onboarding",
        posts: [
          { text: "A buddy", votes: 2, merged: [] },
          { text: "and a checklist", votes: 0, merged: [], re: 0 },
          { text: "Pair on day one", votes: 1, merged: ["Pairing first"], re: 7 },
        ],
      },
      "brainwriting",
      { id: "wall_b", savedAt: AT }
    );
    expect(s.posts).toEqual([
      { id: "p1", text: "A buddy", votes: 2, merged: [] },
      { id: "p2", text: "and a checklist", votes: 0, merged: [], re: "p1" },
      { id: "p3", text: "Pair on day one", votes: 1, merged: ["Pairing first"] },
    ]);
    expect(s).toMatchObject({ kind: "brainwriting", source: "room" });
  });

  it("checks a typed draft: a question, one post per line, within the caps", () => {
    expect(validateWallDraft({ prompt: "", posts: "" })).toEqual({
      prompt: "Write the question you asked.",
      posts: "Add at least one answer, one per line.",
    });
    expect(validateWallDraft({ prompt: "Q", posts: "x".repeat(281) }).posts).toMatch(/280/);
    const tooMany = Array.from({ length: WALL_POSTS_MAX + 1 }, (_, i) => `p${i}`).join("\n");
    expect(validateWallDraft({ prompt: "Q", posts: tooMany }).posts).toMatch(/200/);
    const s = sessionFromDraft(
      { prompt: " Stop or keep? ", posts: "Stop the standup\n\n  Keep demos  " },
      "answers",
      { id: "wall_d", savedAt: AT }
    )!;
    expect(s).toMatchObject({ prompt: "Stop or keep?", source: "manual" });
    expect(s.posts.map((p) => p.text)).toEqual(["Stop the standup", "Keep demos"]);
    expect(sessionFromDraft({ prompt: "", posts: "x" }, "answers", { id: "w", savedAt: AT })).toBe(
      null
    );
  });
});

describe("a saved wall's views and changes", () => {
  it("ranks by upvotes with answered questions last, or by average score for 25/10", () => {
    expect(rankedPosts(wall()).map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    const crowd = wall({
      kind: "crowd",
      posts: [
        { id: "p1", text: "A", votes: 0, merged: [], score: 9, scorers: 3 },
        { id: "p2", text: "B", votes: 0, merged: [], score: 5, scorers: 1 },
        { id: "p3", text: "C", votes: 0, merged: [], score: 0, scorers: 0 },
      ],
    });
    expect(rankedPosts(crowd).map((p) => p.id)).toEqual(["p2", "p1", "p3"]);
    expect(topTen(crowd).map((p) => p.id)).toEqual(["p2", "p1"]);
  });

  it("merges a duplicate into another: texts, votes, links and themes follow", () => {
    const s = wall({
      posts: [
        ...wall().posts,
        { id: "p4", text: "and when after that?", votes: 0, merged: [], re: "p2" },
      ],
      themes: [{ name: "Releases", postIds: ["p2", "p1"] }],
    });
    const merged = mergeSessionPosts(s, "p2", "p1");
    expect(merged.posts.map((p) => p.id)).toEqual(["p1", "p3", "p4"]);
    expect(merged.posts[0]).toMatchObject({ votes: 5, merged: ["When do we release next?"] });
    expect(merged.posts[2].re).toBe("p1");
    expect(merged.themes).toEqual([{ name: "Releases", postIds: ["p1"] }]);
    expect(mergeSessionPosts(s, "p1", "p1")).toBe(s);
    expect(mergeSessionPosts(s, "p9", "p1")).toBe(s);
  });

  it("puts each post in one theme at most", () => {
    const s = withThemes(wall(), [
      { name: "Releases", postIds: ["p1", "p2"] },
      { name: "Again", postIds: ["p2"] },
    ]);
    expect(s.themes).toEqual([{ name: "Releases", postIds: ["p1", "p2"] }]);
  });

  it("makes a stable key of a title, in any script, one per item", () => {
    expect(sentKey("Fix the flaky build!")).toMatch(/^fix-the-flaky-build-[0-9a-z]{7}$/);
    expect(sentKey("Fix the flaky build!")).toBe(sentKey("Fix the flaky build!"));
    // Two Arabic items and a Cyrillic one: three keys, none of them a lossy "item".
    const keys = [
      sentKey("تسهيل العثور على كود الخصم"),
      sentKey("توضيح رسائل خطأ البطاقة"),
      sentKey("Ускорить проверку"),
    ];
    expect(new Set(keys).size).toBe(3);
    expect(keys[0].startsWith("تسهيل-العثور")).toBe(true);
    // Case and punctuation alone make the same item, on purpose: sent once.
    expect(sentKey("Fix CI")).toBe(sentKey("fix CI!"));
    expect(sentKey("Fix CI")).not.toBe(sentKey("Fix CD"));
    // No letter at all: still one key per title, and every key fits the stored cap.
    expect(sentKey("¿?")).not.toBe(sentKey("!!"));
    expect(sentKey("ж".repeat(200)).length).toBeLessThanOrEqual(80);
  });

  it("undoes one merge only: later merges, themes and sent items stay", () => {
    const s = wall({
      posts: [
        { id: "p1", text: "When is the next release?", votes: 4, merged: [] },
        { id: "p2", text: "When do we release next?", votes: 1, merged: ["Release date?"] },
        { id: "p3", text: "Who owns onboarding?", votes: 2, merged: [], answered: true },
        { id: "p4", text: "Who runs onboarding?", votes: 3, merged: [] },
        { id: "p5", text: "and the date after that?", votes: 0, merged: [], re: "p2" },
      ],
      themes: [{ id: "t_rel", name: "Releases", postIds: ["p2"] }],
    });
    const before1 = s;
    const one = mergeSessionPosts(s, "p2", "p1");
    const before2 = one;
    const two = mergeSessionPosts(one, "p4", "p3");
    // Something else changed after both: an item went to the backlog.
    const later: WallSession = {
      ...two,
      sent: [{ key: "k", title: "Pick a release date", sentTo: [] }],
    };
    const undone = unmergeSessionPosts(later, before1, "p1", ["p2"]);
    expect(undone.posts.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p5"]);
    expect(undone.posts[0]).toMatchObject({ votes: 4, merged: [] });
    expect(undone.posts[0].answered).toBeUndefined();
    expect(undone.posts[1]).toMatchObject({ votes: 1, merged: ["Release date?"] });
    expect(undone.posts[3].re).toBe("p2");
    expect(undone.themes).toEqual([{ id: "t_rel", name: "Releases", postIds: ["p2"] }]);
    // The second merge and the sent item are still there.
    expect(undone.posts[2]).toMatchObject({ votes: 5, merged: ["Who runs onboarding?"] });
    expect(undone.sent).toHaveLength(1);
    // Then the second one's Undo: the first stays undone.
    const both = unmergeSessionPosts(undone, before2, "p3", ["p4"]);
    expect(both.posts.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    expect(both.posts[2]).toMatchObject({ votes: 2, merged: [], answered: true });
    expect(both.posts[3]).toMatchObject({ votes: 3, merged: [] });
    // Nothing to put back, or the kept post merged on since: unchanged.
    expect(unmergeSessionPosts(both, before2, "p3", ["p4"])).toBe(both);
    const gone = mergeSessionPosts(two, "p1", "p3");
    expect(unmergeSessionPosts(gone, before1, "p1", ["p2"])).toBe(gone);
  });

  it("keeps a theme's id, once each, so Undo can take back that theme alone", () => {
    const s = withThemes(wall(), [
      { id: "t_a", name: "Releases", postIds: ["p1"] },
      { id: "t_a", name: "Releases", postIds: ["p2"] },
      { id: "bad id!", name: "Owners", postIds: ["p3"] },
    ]);
    expect(s.themes).toEqual([
      { id: "t_a", name: "Releases", postIds: ["p1"] },
      { name: "Releases", postIds: ["p2"] },
      { name: "Owners", postIds: ["p3"] },
    ]);
  });
});

describe("words without AI", () => {
  const posts = [
    { id: "a", text: "Code reviews take too long" },
    { id: "b", text: "Waiting on reviews again" },
    { id: "c", text: "I think the tests are flaky" },
    { id: "d", text: "Flaky tests block the deploy" },
    { id: "e", text: "More pairing please" },
  ];

  it("drops the wall's filler words", () => {
    expect(postWords("I think maybe the tests would pass")).toEqual(["tests", "pass"]);
  });

  it("counts each word once per post for the cloud, biggest first", () => {
    const cloud = wordCloud(posts.map((p) => p.text));
    expect(cloud.slice(0, 3).map((w) => [w.word, w.count])).toEqual([
      ["flaky", 2],
      ["reviews", 2],
      ["tests", 2],
    ]);
    expect(cloud.every((w) => w.count > 1)).toBe(true);
    expect(cloud[0].weight).toBe(3);
    // Nothing repeats: every word shows ("one" and "answer" are filler).
    expect(wordCloud(["One lonely reply about deploys"]).map((w) => w.word)).toEqual([
      "deploys",
      "lonely",
      "reply",
    ]);
    expect(wordCloud([])).toEqual([]);
  });

  it("says how many words the cloud leaves out: used in one post only, or past its cap (T122)", () => {
    // The lone "Quality" isn't in the cloud while "delay" repeats, but it is counted.
    const lines = ["Delay", "Delay", "delay", "Quality"];
    expect(wordCloudView(lines)).toEqual({
      words: [{ word: "delay", count: 3, weight: 3 }],
      once: 1,
      past: 0,
    });
    // Nothing repeats: every word shows, none left out.
    expect(wordCloudView(["Delay", "Quality"])).toMatchObject({ once: 0, past: 0 });
    expect(wordCloudView(["Delay", "Quality"]).words).toHaveLength(2);
    // Past the cap: the least used are left out, and counted apart.
    const capped = wordCloudView(["red blue green", "red blue green", "red blue", "solo"], {
      max: 2,
    });
    expect(capped.words.map((w) => [w.word, w.count])).toEqual([
      ["blue", 3],
      ["red", 3],
    ]);
    expect(capped).toMatchObject({ once: 1, past: 1 });
  });

  it("counts a filler word that is somebody's whole answer, in every post that uses it", () => {
    const texts = ["good", "Good!", "very good", "good pace", "bad", "No", "no", "the", "slow"];
    const view = (list: string[]) =>
      wordCloudView(list, { answers: true }).words.map((w) => [w.word, w.count]);
    expect(view(texts)).toEqual([
      ["good", 4],
      ["no", 2],
    ]);
    expect(view(["bad", "slow"])).toEqual([
      ["bad", 1],
      ["slow", 1],
    ]);
    // A grammar word counts only where it is the whole answer.
    expect(view(["No", "no", "no tests", "no time for docs"])).toEqual([["no", 2]]);
    // Nobody answers with it alone: filler stays out, and so do grammar words in a sentence.
    expect(view(["A good pace", "The good pace", "how is it"])).toEqual([["pace", 2]]);
    // Notes aren't answers: the plain cloud drops filler as before.
    expect(wordCloud(texts).map((w) => w.word)).toEqual(["pace", "slow"]);
  });

  it("leaves links and email addresses out of the cloud, the groups and the duplicates", () => {
    const linked = [
      { id: "a", text: "Slides https://files.example.com/x/one.pdf" },
      { id: "b", text: "Ask ann@example.com about pairing" },
      { id: "c", text: "Recording https://files.example.com/x/two.pdf" },
    ];
    expect(wordCloud(linked.map((p) => p.text)).map((w) => w.word)).toEqual([
      "ask",
      "pairing",
      "recording",
      "slides",
    ]);
    expect(keywordGroups(linked)).toEqual([]);
    // A post that is only a link still counts as one: three of five isn't nearly all of them.
    const builds = ["Slow builds", "Builds again", "Builds!", "https://a.example/x", "b@c.example"];
    expect(
      keywordGroups([...builds, "Too many meetings"].map((text, i) => ({ id: `p${i}`, text }))).map(
        (g) => [g.name, g.postIds.length]
      )
    ).toEqual([["Builds", 3]]);
    expect(duplicateGroups(linked)).toEqual([]);
  });

  it("counts each text merged into a post as its own post, so a merge keeps the mentions (T122)", () => {
    let s = sessionFromDraft(
      { prompt: "Concerns?", posts: "Delay\nDelay\ndelay\nQuality" },
      "answers",
      { id: "w1", savedAt: AT }
    )!;
    const [p1, p2, p3] = s.posts.map((p) => p.id);
    s = mergeSessionPosts(s, p2, p1);
    s = mergeSessionPosts(s, p3, p1);
    expect(s.posts).toHaveLength(2);
    expect(cloudTexts(s.posts)).toEqual(["Delay", "Delay", "delay", "Quality"]);
    expect(wordCloud(cloudTexts(s.posts))).toEqual([{ word: "delay", count: 3, weight: 3 }]);
    expect(cloudTexts([{ text: "No merges" }])).toEqual(["No merges"]);
  });

  describe("counts the answers a wall asks for", () => {
    const many = (n: number, text: string) => Array.from({ length: n }, () => text);
    const cloud = (...texts: string[]) =>
      wordCloudView(texts, { answers: true }).words.map((w) => `${w.word} ${w.count}`);

    it("a one-word answer whatever the word: the starter question used to show only “slow”", () => {
      expect(cloud(...many(5, "Good"), ...many(3, "OK"), "Slow", "slow.", "Messy")).toEqual([
        "good 5",
        "ok 3",
        "slow 2",
      ]);
      expect(cloud(...many(6, "Yes"), ...many(3, "No!"))).toEqual(["yes 6", "no 3"]);
      expect(cloud("7", "7", "8", "Can’t", "can't")).toEqual(["7 2", "can't 2"]);
      // Spellings of one word still count together, in any script.
      expect(cloud("Review", "reviews", "Reviews")).toEqual(["reviews 3"]);
      expect(cloud("جيد", "جيد", "بطيء")).toEqual(["جيد 2"]);
    });

    it("a two-word answer as a phrase only when it repeats and a word of it would be lost", () => {
      expect(cloud(...many(3, "Less WIP"), "Focus")).toEqual(["less wip 3"]);
      expect(cloud("Not good", "not good", "Good")).toEqual(["not good 2"]);
      expect(cloud("Good", "Good", "Not good", "Very good")).toEqual(["good 3"]);
      // Another answer has the word too: the word is what the room has in common.
      expect(cloud(...many(3, "Our WIP"), "WIP limits")).toEqual(["wip 4"]);
      expect(
        cloud(
          ...many(2, "Communication"),
          ...many(2, "Better communication"),
          ...many(2, "More communication"),
          ...many(3, "Testing")
        )
      ).toEqual(["communication 6", "testing 3"]);
      expect(
        cloud(...many(2, "More tests"), "Flaky tests", "Slow tests", ...many(3, "Deploys"))
      ).toEqual(["tests 4", "deploys 3"]);
      // Said once each, they share a word, which is what the room has in common.
      expect(cloud("Flaky tests", "Slow tests", "More tests")).toEqual(["tests 3"]);
      // Both words count, so repeating the pair doesn't hide them.
      expect(cloud("Flaky tests", "Flaky tests", "Slow tests")).toEqual(["tests 3", "flaky 2"]);
    });

    it("never counts “not ready” as “ready”, however many others are", () => {
      // One "ready" turned five "not ready" into six "ready".
      expect(cloud(...many(5, "Not ready"), "Ready")).toEqual(["not ready 5"]);
      expect(cloud(...many(4, "Not clear"), ...many(3, "Clear"))).toEqual([
        "not clear 4",
        "clear 3",
      ]);
      expect(cloud(...many(4, "No blockers"), ...many(2, "Blockers"), "No blocker")).toEqual([
        "no blockers 5",
        "blockers 2",
      ]);
      // Said once, or with a word more, it still isn't the other answer.
      expect(cloud("Not ready", ...many(5, "Ready"))).toEqual(["ready 5"]);
      expect(cloud("Not ready yet", "Still not ready", "not ready", "ready", "ready")).toEqual([
        "not ready 3",
        "ready 2",
      ]);
      // More and less of a thing are two wishes.
      expect(cloud(...many(3, "Less meetings"), ...many(2, "More meetings"))).toEqual([
        "less meetings 3",
        "more meetings 2",
      ]);
      expect(cloud(...many(3, "Less WIP"), "WIP limits")).toEqual(["less wip 3"]);
      // A sentence counts by its topics, as before.
      expect(cloud("We are not ready for the release", "Ready", "Ready")).toEqual(["ready 3"]);
    });

    it("keeps the signs that belong to a short answer", () => {
      // They came out as "8 10", "7 5" and "c 4".
      expect(cloud(...many(3, "8/10"), ...many(2, "7.5"), "80%", "80%")).toEqual([
        "8/10 3",
        "7.5 2",
        "80% 2",
      ]);
      expect(cloud("C#", "c#", "C++", "C++", "C", "C")).toEqual(["c 2", "c# 2", "c++ 2"]);
      expect(cloud("CI/CD", "ci/cd", "Node.js", "node.js!")).toEqual(["ci/cd 2", "node.js 2"]);
      // Not the ones between two words, or after one.
      expect(cloud("Good/slow", "Slow...", "Good!!")).toEqual(["good 2", "slow 2"]);
      expect(["8/10", "ok", "👍", " … ", "👍 ok"].map(hasWords)).toEqual([
        true,
        true,
        false,
        false,
        true,
      ]);
    });

    it("longer posts by their telling words, as before", () => {
      expect(cloud("The builds are really slow this week")).toEqual(["builds 1", "slow 1"]);
      expect(cloud("It is what it is", "And so on")).toEqual([]);
      expect(cloud("👍", "", "   ")).toEqual([]);
      expect(cloud("a".repeat(31))).toEqual([]);
    });

    it("leaves a text given as it is to the usual rules (Personas' tags)", () => {
      expect(wordCloud([...many(3, "Good"), ...many(3, "Less WIP")])).toEqual([
        { word: "wip", count: 3, weight: 3 },
      ]);
    });
  });

  it("groups posts that share a word", () => {
    const groups = keywordGroups(posts);
    expect(groups.map((g) => g.name)).toEqual(expect.arrayContaining(["Reviews"]));
    const ids = groups.flatMap((g) => g.postIds);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("finds duplicate questions, keeping the most upvoted", () => {
    expect(
      duplicateGroups([
        { id: "q1", text: "When is the next release?", votes: 1 },
        { id: "q2", text: "when is the NEXT release", votes: 3 },
        { id: "q3", text: "Who owns onboarding?", votes: 0 },
      ])
    ).toEqual([{ keep: "q2", merge: ["q1"] }]);
  });
});

describe("Markdown", () => {
  it("lists the posts with votes, answered and merged texts, never a name", () => {
    const md = sessionMarkdown(
      wall({
        posts: [{ id: "p1", text: "When | how?", votes: 4, merged: ["When*"] }],
        sent: [
          {
            key: "k",
            title: "Publish a release calendar",
            sentTo: [{ route: "backlog-story", targetId: "story_1", at: AT }],
          },
        ],
      })
    );
    expect(md).toContain("## What should we ask the CTO?");
    expect(md).toContain("Questions, 2026-11-12. 1 post, anonymous.");
    expect(md).toContain("- When \\| how? (also: When\\*) — 4 votes");
    expect(md).toContain("### Sent to the backlog");
    expect(md).toContain("- Publish a release calendar");
  });

  it("shows brainwriting threads and the 25/10 top ten", () => {
    const md = sessionMarkdown(
      wall({
        kind: "crowd",
        posts: [
          { id: "p1", text: "Ship weekly", votes: 0, merged: [], score: 9, scorers: 2 },
          { id: "p2", text: "and demo it", votes: 1, merged: [], re: "p1" },
        ],
      })
    );
    expect(md).toContain("### Top ten");
    expect(md).toContain("1. Ship weekly — 4.5 from 2 scores");
    expect(md).toContain("  - Yes, and… and demo it — 1 vote");
    expect(wallsMarkdown([])).toContain("No saved walls yet.");
  });

  // As the saved walls list shows it: after midnight in Cairo is not yesterday.
  it("dates a wall and its file by the reader's own day, not the UTC one", async () => {
    await inZone("Africa/Cairo", () => {
      const late = wall({ savedAt: CAIRO_NEW_YEAR });
      expect(sessionMarkdown(late)).toContain("Questions, 2027-01-01. ");
      expect(wallFilename(late)).toBe("audience-wall-2027-01-01");
    });
    await inZone("America/New_York", () => {
      const evening = wall({ savedAt: NEW_YORK_EVENING });
      expect(sessionMarkdown(evening)).toContain("Questions, 2026-12-24. ");
      expect(wallFilename(evening)).toBe("audience-wall-2026-12-24");
    });
  });
});
