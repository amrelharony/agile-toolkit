// @vitest-environment node
/**
 * Quiz's team results (lib/quiz-tool/team-runs, chain b2): a live game's
 * result and a game on one screen as runs that keep counts only (no names,
 * options or picks; polls left out; skipped questions marked), the teams a
 * one-screen game keeps score for and their board, the questions most of
 * the team missed, and the line for a quiz longer than a game. Plus the new
 * notice line under the team names, and that nothing the live tab or the
 * game on one screen loads reaches the AI kit.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { QuizItem } from "@/lib/stores/workspace-types";
import { displayAnswer, gameFromQuestions } from "@/lib/quiz/game";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { QUIZ_POINTS } from "@/lib/quiz/score";
import { practiceInit, practiceReducer, type PracticeState } from "@/lib/quiz/practice";
import type { QuizResultQuestion, QuizRoundResult } from "@/lib/quiz/result";
import { readQuizRun, teamMisses } from "@/lib/quiz-tool/runs";
import {
  LIVE_MIN_QUESTIONS,
  LIVE_TOO_FEW,
  SCREEN_TEAMS,
  TEAMS_SAME_NAME,
  TEAM_NAME_MAX,
  TEAM_POINTS,
  defaultTeamName,
  freeTeamName,
  leftOutLine,
  missedPrompts,
  runFromRoom,
  runFromScreen,
  teamBoard,
  teamNames,
} from "@/lib/quiz-tool/team-runs";
import { QUIZ_SCREEN_TEAMS_LINE } from "@/lib/site/learning-disclosure";
import { runScoreText } from "@/app/(tools)/quiz/markdown";

const AT = "2026-11-30T15:00:00.000Z";
const NOW = "2026-11-30T15:05:00.000Z";

const result = (over: Partial<QuizResultQuestion> & Pick<QuizResultQuestion, "prompt">) =>
  ({
    kind: "single",
    options: ["Ana", "Ben"],
    answer: [0],
    answered: 4,
    right: 2,
    counts: [2, 2],
    ...over,
  }) satisfies QuizResultQuestion;

const room = (questions: QuizResultQuestion[], players = 4): QuizRoundResult => ({
  gameId: "g1",
  tool: "quiz",
  title: "Team quiz",
  closedAt: AT,
  players,
  questions,
});

const base = {
  id: "qrun_live0001",
  source: { quizId: "quiz_a" },
  title: "Team quiz",
  finishedAt: AT,
  day: "2026-11-30",
  at: NOW,
};

describe("runFromRoom", () => {
  it("keeps counts per graded question with its topic, never an option, a pick or a name", () => {
    const run = runFromRoom(
      room([
        result({ prompt: "Who owns the Sprint Backlog?", answered: 4, right: 1 }),
        result({ prompt: "Pick a snack", kind: "poll", answer: [], right: 0 }),
        result({ prompt: "Order these", kind: "order", answered: 3, right: 3 }),
      ]),
      {
        ...base,
        played: [
          { prompt: "Who owns the Sprint Backlog?", meta: { topic: "Roles", guideRef: "sg-dev" } },
          { prompt: "Pick a snack" },
          { prompt: "Order these", meta: { topic: "Events" } },
        ],
      }
    )!;
    expect(run).toEqual({
      id: "qrun_live0001",
      source: { quizId: "quiz_a" },
      title: "Team quiz",
      mode: "live",
      day: "2026-11-30",
      finishedAt: AT,
      players: 4,
      questions: [
        {
          prompt: "Who owns the Sprint Backlog?",
          topic: "Roles",
          guideRef: "sg-dev",
          answered: 4,
          right: 1,
        },
        { prompt: "Order these", topic: "Events", answered: 3, right: 3 },
      ],
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(JSON.stringify(run)).not.toMatch(/Ana|Ben|Pick a snack/);
    // The reader takes it as it is.
    expect(readQuizRun(run)).toEqual(run);
    expect(runScoreText(run)).toBe("4 players, 57% right");
  });

  it("marks a skipped question with no scores, clamps counts and matches topics by prompt", () => {
    const run = runFromRoom(
      room(
        [
          result({ prompt: "b", answered: 2, right: 0, skipped: true }),
          result({ prompt: "a", answered: 5, right: 9 }),
        ],
        500
      ),
      {
        ...base,
        // The room left one out, and played these in another order than listed.
        played: [
          { prompt: "a", meta: { topic: "First" } },
          { prompt: "c", meta: { topic: "Never" } },
          { prompt: "b", meta: { topic: "Second" } },
        ],
      }
    )!;
    expect(run.questions).toEqual([
      { prompt: "b", topic: "Second", answered: 0, right: 0, skipped: true },
      { prompt: "a", topic: "First", answered: 5, right: 5 },
      // Never reached: skipped, after the ones played.
      { prompt: "c", topic: "Never", answered: 0, right: 0, skipped: true },
    ]);
    expect(run.players).toBe(99);
  });

  it("leaves players out when nobody joined, and gives nothing for a game of polls only", () => {
    expect(runFromRoom(room([result({ prompt: "a" })], 0), base)!.players).toBeUndefined();
    const poll = result({ prompt: "p", kind: "poll", answer: [], right: 0 });
    expect(runFromRoom(room([poll]), base)).toBeNull();
    expect(
      runFromRoom(room([poll]), {
        ...base,
        played: [
          { prompt: "p", kind: "poll" },
          { prompt: "q", kind: "poll" },
        ],
      })
    ).toBeNull();
  });

  it("saves a game ended after a poll, its graded questions never reached marked skipped", () => {
    const run = runFromRoom(room([result({ prompt: "p", kind: "poll", answer: [], right: 0 })]), {
      ...base,
      played: [
        { prompt: "p", kind: "poll" },
        { prompt: "Who orders the Product Backlog?", kind: "single", meta: { topic: "Roles" } },
        { prompt: "Rank these", kind: "order" },
        { prompt: "q", kind: "poll" },
      ],
    })!;
    expect(run.questions).toEqual([
      {
        prompt: "Who orders the Product Backlog?",
        topic: "Roles",
        answered: 0,
        right: 0,
        skipped: true,
      },
      { prompt: "Rank these", answered: 0, right: 0, skipped: true },
    ]);
    expect(readQuizRun(run)).toEqual(run);
    // Nothing was put to the team, so nothing to practise from it.
    expect(missedPrompts(run)).toEqual([]);
  });

  it("cuts a result to a game's cap, and a run with the most questions still reads", () => {
    const many = Array.from({ length: QUIZ_CAPS.gameItems + 5 }, (_, i) =>
      result({ prompt: `Question ${i}`.padEnd(QUIZ_CAPS.prompt + 20, "x") })
    );
    const run = runFromRoom(room(many), base)!;
    expect(run.questions).toHaveLength(QUIZ_CAPS.gameItems);
    expect(run.questions[0].prompt.length).toBeLessThanOrEqual(QUIZ_CAPS.prompt);
    expect(readQuizRun(run)?.questions).toHaveLength(QUIZ_CAPS.gameItems);
  });
});

/** Questions for a game on one screen. */
const q = (id: string, over: Partial<QuizItem> = {}): QuizItem => ({
  id,
  kind: "single",
  prompt: `Question ${id}?`,
  options: [`Right ${id}`, `Wrong ${id}`],
  answer: [0],
  source: "typed",
  ...over,
});

/** Play a game: right when `right(id)`, stopping after `stopAfter` questions. */
function played(
  questions: QuizItem[],
  right: (id: string) => boolean,
  stopAfter = Infinity
): PracticeState {
  const game = gameFromQuestions(questions, { id: "screen", title: "Team quiz", seed: 3 })!;
  let s = practiceReducer(practiceInit(game), { type: "start", now: 0 });
  for (let i = 0; i < game.questions.length && i < stopAfter; i++) {
    const g = game.questions[i];
    const shown = displayAnswer(g);
    const pick = right(g.id) ? shown : [shown[0] === 0 ? 1 : 0];
    s = practiceReducer(s, { type: "answer", pick, now: 10 });
    s = practiceReducer(s, { type: "next", now: 20 });
  }
  if (s.phase !== "done") s = practiceReducer(s, { type: "finish" });
  return s;
}

const screenBase = {
  id: "qrun_screen01",
  source: { builtInId: "flow" },
  title: "Flow and forecasting",
  finishedAt: AT,
  day: "2026-11-30",
};

describe("runFromScreen", () => {
  const questions = [q("a"), q("b"), q("c")];

  it("with teams: every team answered each question put to them, the marked ones right", () => {
    const s = played(questions, () => true, 2);
    const marks: Record<string, number> = { a: 3, b: 1 };
    const run = runFromScreen(s, {
      ...screenBase,
      teams: 3,
      rightTeams: (id) => marks[id] ?? 0,
      meta: (id) => (id === "a" ? { topic: "Measures" } : undefined),
    })!;
    expect(run.mode).toBe("screen");
    expect(run.players).toBe(3);
    const byPrompt = Object.fromEntries(run.questions.map((x) => [x.prompt, x]));
    const reached = s.answers.map((a) => a.id);
    for (const id of ["a", "b", "c"]) {
      const row = byPrompt[`Question ${id}?`];
      if (!reached.includes(id))
        expect(row).toMatchObject({ answered: 0, right: 0, skipped: true });
      else expect(row).toMatchObject({ answered: 3, right: Math.min(3, marks[id] ?? 0) });
    }
    expect(readQuizRun(run)).toEqual(run);
    expect(runScoreText(run)).toMatch(/^3 teams, \d+% right$/);
  });

  it("caps a team count it is given at the teams there are", () => {
    const run = runFromScreen(
      played(questions, () => true),
      {
        ...screenBase,
        teams: 2,
        rightTeams: () => 7,
      }
    )!;
    expect(run.questions.every((x) => x.answered === 2 && x.right === 2)).toBe(true);
  });

  it("without teams: the group is one player, right or not, with no players count", () => {
    const run = runFromScreen(
      played(questions, (id) => id !== "b"),
      { ...screenBase, teams: 0 }
    )!;
    expect(run.players).toBeUndefined();
    expect(run.questions.map((x) => [x.prompt, x.answered, x.right])).toEqual(
      expect.arrayContaining([
        ["Question a?", 1, 1],
        ["Question b?", 1, 0],
        ["Question c?", 1, 1],
      ])
    );
  });

  it("gives nothing when nothing was put to the group", () => {
    expect(
      runFromScreen(
        played(questions, () => true, 0),
        { ...screenBase, teams: 2 }
      )
    ).toBeNull();
  });
});

describe("missedPrompts and team misses", () => {
  it("lists questions under half right, skipping unanswered and skipped ones, each once", () => {
    const run = {
      questions: [
        { prompt: "a", answered: 4, right: 1 },
        { prompt: "b", answered: 4, right: 2 },
        { prompt: "c", answered: 0, right: 0 },
        { prompt: "d", answered: 0, right: 0, skipped: true as const },
        { prompt: "e", answered: 2, right: 0 },
        { prompt: "A ", answered: 3, right: 0 },
      ],
    };
    expect(missedPrompts(run)).toEqual(["a", "e"]);
  });

  it("a one-screen run with 3 or more teams feeds the next step's team misses", () => {
    const run = runFromScreen(
      played([q("a"), q("b")], () => true),
      {
        ...screenBase,
        teams: 4,
        rightTeams: (id) => (id === "a" ? 1 : 4),
      }
    )!;
    expect(teamMisses(run).map((x) => x.prompt)).toEqual(["Question a?"]);
  });
});

describe("teams on one screen", () => {
  it("names blank teams by number, cleans and cuts typed names, and keeps at most 8", () => {
    const eight = teamNames(Array.from({ length: 11 }, (_, i) => `Side ${i + 1}`));
    expect(eight.ok && eight.names).toEqual(Array.from({ length: 8 }, (_, i) => `Side ${i + 1}`));
    const ok = teamNames(["  Red   team ", "", "x".repeat(60)]);
    expect(ok).toEqual({ ok: true, names: ["Red team", "Team 2", "x".repeat(TEAM_NAME_MAX)] });
    expect(defaultTeamName(5)).toBe("Team 5");
    expect(SCREEN_TEAMS).toEqual({ min: 2, max: 8 });
  });

  it("refuses two teams typed with the same name, and fewer than two", () => {
    expect(teamNames(["Blue", " blue "])).toEqual({ ok: false, reason: TEAMS_SAME_NAME });
    expect(teamNames(["Team 1", " team 1"])).toEqual({ ok: false, reason: TEAMS_SAME_NAME });
    expect(teamNames(["Solo"])).toEqual({ ok: false, reason: "Add at least 2 teams." });
  });

  it("never reads a blank box as a name another team has", () => {
    // A blank box takes its place's number when that's free, else the lowest free one.
    expect(teamNames(["", "Team 1"])).toEqual({ ok: true, names: ["Team 2", "Team 1"] });
    expect(teamNames(["Team 2", ""])).toEqual({ ok: true, names: ["Team 2", "Team 1"] });
    expect(teamNames(["", "", "team 2"])).toEqual({
      ok: true,
      names: ["Team 1", "Team 3", "team 2"],
    });
  });

  it("gives a new team a default name nobody has, after one was removed", () => {
    expect(freeTeamName(["Team 1", "Team 2"], 3)).toBe("Team 3");
    // Team 1 removed, then a team added: not a second "Team 3".
    expect(freeTeamName(["Team 2", "Team 3"], 3)).toBe("Team 1");
    expect(freeTeamName([" TEAM 1 ", "Owls", "Team 2"], 3)).toBe("Team 3");
    expect(freeTeamName(["Team 1", "Team 3", "Team 2"], 2)).toBe("Team 4");
  });

  it("scores a right question as the runner does, most points first, ties in the order typed", () => {
    // One scale on the screen: the runner's "Right. Plus 1,000 points." and the board.
    expect(TEAM_POINTS).toBe(QUIZ_POINTS.base);
    expect(TEAM_POINTS).toBe(1000);
    const marks = new Map<string, Set<number>>([
      ["a", new Set([1, 2])],
      ["b", new Set([2, 9])],
      ["c", new Set<number>()],
    ]);
    expect(teamBoard(["Red", "Blue", "Green"], marks)).toEqual([
      { team: 2, name: "Green", right: 2, points: 2 * TEAM_POINTS },
      { team: 1, name: "Blue", right: 1, points: TEAM_POINTS },
      { team: 0, name: "Red", right: 0, points: 0 },
    ]);
  });
});

describe("lines", () => {
  it("says when a quiz holds more than a game plays, and the live minimum", () => {
    expect(leftOutLine(QUIZ_CAPS.gameItems)).toBe("");
    expect(leftOutLine(QUIZ_CAPS.gameItems + 1)).toBe(
      "The first 50 questions play; 1 more is left out."
    );
    expect(leftOutLine(QUIZ_CAPS.gameItems + 12)).toBe(
      "The first 50 questions play; 12 more are left out."
    );
    expect(LIVE_MIN_QUESTIONS).toBe(3);
    expect(LIVE_TOO_FEW).toBe("A live quiz needs at least 3 checked questions.");
  });

  it("pins the team names line (for owner approval, D14): whole sentences, no names kept", () => {
    expect(QUIZ_SCREEN_TEAMS_LINE).toBe(
      "Team names stay on this screen while you play. Saved results keep how many teams played and how many got each question right, never their names."
    );
    expect(QUIZ_SCREEN_TEAMS_LINE).toMatch(/^[A-Z][^—–]*\.$/);
  });
});

describe("no AI in the live quiz or the game on one screen", () => {
  it("imports nothing from the AI kit", () => {
    const root = path.resolve(__dirname, "../..");
    for (const file of [
      "src/app/(tools)/quiz/live-tab.tsx",
      "src/app/(tools)/quiz/screen-run.tsx",
      "src/lib/quiz-tool/team-runs.ts",
    ]) {
      const src = readFileSync(path.join(root, file), "utf8");
      expect(src, file).not.toMatch(/@\/lib\/ai\b|@\/components\/ai\b|ai\/tasks/);
    }
  });
});
