import { describe, expect, it } from "vitest";
import { retroFormats } from "@/lib/constants/retro-formats";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import {
  RECURRING_MIN_RETROS,
  THEME_CARDS_MAX,
  THEME_CARD_TEXT_MAX,
  archivedCards,
  archivedRetroCount,
  keywordRecurring,
  recurringThemes,
  themesFromAi,
  themesInput,
} from "@/lib/retro/recurring-themes";
import { customFormatFrom } from "@/lib/retro/custom-format";
import { buildExample } from "@/app/(tools)/retro-actions/example";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * Recurring themes across past retros (lib/retro/recurring-themes): words
 * three or more retros' cards share, each card in one theme, carried-over
 * copies and example cards left out, "came back after done", and Amr's
 * groups read against the boards the same way.
 */

const NOW = new Date("2026-11-12T10:00:00Z");
const card = (id: string, text: string, over: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  text,
  votes: 0,
  groupedWith: null,
  isActionItem: false,
  assignee: "",
  discussing: false,
  ...over,
});
const past = (id: string, day: string, cards: RetroCard[]): RetroBoard => ({
  id,
  format: retroFormats[0],
  phase: "actions",
  cards,
  userVotes: 0,
  timerSeconds: 300,
  timerRunning: false,
  discussingIndex: 0,
  archivedAt: `${day}T10:00:00.000Z`,
});

describe("the shared words", () => {
  it("make a theme only across three or more retros, most retros first", () => {
    const groups = keywordRecurring([
      { id: "1", retro: "r1", text: "Deploys broke staging" },
      { id: "2", retro: "r2", text: "Staging was slow" },
      { id: "3", retro: "r3", text: "Staging down again" },
      { id: "4", retro: "r1", text: "Lunch was late" },
      { id: "5", retro: "r2", text: "Late lunch again" },
    ]);
    expect(groups).toEqual([
      { name: "staging", cardIds: ["1", "2", "3"], retros: ["r1", "r2", "r3"] },
    ]);
  });

  it("never come from a link or an email address", () => {
    const groups = keywordRecurring([
      { id: "1", retro: "r1", text: "Staging down https://ci.example.com/1" },
      { id: "2", retro: "r2", text: "Staging slow, ask sam@example.com" },
      { id: "3", retro: "r3", text: "Staging again www.example.com/3" },
      { id: "4", retro: "r1", text: "https://git.example.com/4" },
    ]);
    expect(groups.map((g) => [g.name, g.cardIds])).toEqual([["staging", ["1", "2", "3"]]]);
    expect(
      keywordRecurring([
        { id: "1", retro: "r1", text: "https://ci.example.com/1" },
        { id: "2", retro: "r2", text: "https://git.example.com/2" },
        { id: "3", retro: "r3", text: "sam@example.com" },
      ])
    ).toEqual([]);
  });

  it("put each card in one theme, the widest first", () => {
    const groups = keywordRecurring(
      [
        { id: "1", retro: "r1", text: "flaky tests" },
        { id: "2", retro: "r2", text: "flaky tests" },
        { id: "3", retro: "r3", text: "flaky tests" },
        { id: "4", retro: "r4", text: "flaky builds" },
      ],
      { minRetros: 3 }
    );
    expect(groups.map((g) => g.name)).toEqual(["flaky"]);
    expect(groups[0].cardIds).toEqual(["1", "2", "3", "4"]);
  });
});

describe("across the boards", () => {
  it("reads past retros only, without carried copies or example cards on a real board", () => {
    const boards = [
      past("a", "2026-10-01", [card("c1", "One"), card("c2", "Copy", { carriedFrom: "c0" })]),
      past("b", "2026-10-15", [card("example-x", "Example"), card("c3", "Two")]),
      { ...past("retro:current", "2026-11-01", [card("c4", "Current")]), archivedAt: undefined },
    ];
    expect(archivedCards(boards).map((c) => c.card.id)).toEqual(["c1", "c3"]);
    expect(archivedRetroCount(boards)).toBe(2);
  });

  it("finds the example's two themes, and that both came back after done", () => {
    const { boards, doneTargets, doneTargetOn } = buildExample(NOW);
    const themes = recurringThemes(boards, {
      targetDone: (l) => doneTargets.has(l.targetId),
      targetDoneOn: (l) => doneTargetOn[l.targetId],
    });
    expect(themes.map((t) => t.name).sort()).toEqual(["flaky", "staging"]);
    const flaky = themes.find((t) => t.name === "flaky")!;
    expect(flaky.boardIds).toHaveLength(3);
    expect(flaky.cameBack).toMatchObject({ actionText: "Pair on the flaky checkout UI tests" });
    // Staging's action was finished by its impediment nine days ago, and the
    // retro six days later waited for staging again.
    expect(themes.find((t) => t.name === "staging")!.cameBack).toMatchObject({
      actionText: "Get the staging sandbox fixed",
      doneAt: "2026-11-03",
      boardId: boards[2].id,
    });
    // Not told where it was sent, the action reads as open: nothing to come back from.
    expect(recurringThemes(boards).find((t) => t.name === "staging")!.cameBack).toBeNull();
  });

  it("says a theme came back only for a retro archived after the action was done", () => {
    const done = card("act", "Fix the flaky suite", {
      isActionItem: true,
      done: true,
      doneAt: "2026-10-20T12:00:00.000Z",
    });
    const before = [
      past("r1", "2026-10-01", [card("a", "flaky login test")]),
      past("r2", "2026-10-15", [done, card("b", "flaky checkout")]),
      past("r3", "2026-10-18", [card("c", "flaky again")]),
    ];
    expect(recurringThemes(before)[0].cameBack).toBeNull();
    const after = [...before, past("r4", "2026-11-01", [card("d", "flaky, still")])];
    expect(recurringThemes(after)[0].cameBack).toMatchObject({ actionId: "act", boardId: "r4" });
  });

  it("never counts the action's own retro, even when the action was done before it was archived", () => {
    // Retro Actions ticks actions on the current board too, so an action is
    // often done before its own retro is archived.
    const fix = card("a2", "Fix staging data", {
      isActionItem: true,
      done: true,
      doneAt: "2026-09-10T09:00:00.000Z",
    });
    const boards = [
      past("r1", "2026-08-15", [card("x", "staging down")]),
      past("r2", "2026-09-01", [card("y", "staging slow")]),
      past("retro:A", "2026-09-15", [fix, card("z", "staging data stale")]),
    ];
    const staging = recurringThemes(boards).find((t) => t.name === "staging")!;
    expect(staging.boardIds).toHaveLength(3);
    expect(staging.cameBack).toBeNull();
    // A later retro raising it again is the theme coming back.
    const again = [...boards, past("retro:B", "2026-09-29", [card("w", "staging again")])];
    expect(recurringThemes(again).find((t) => t.name === "staging")!.cameBack).toMatchObject({
      actionId: "a2",
      boardId: "retro:B",
    });
  });

  describe("whether it came back", () => {
    const raised = (id: string, day: string, text: string, columnKey = "stop") =>
      past(id, day, [card(`${id}-c`, text, { columnKey })]);
    const act = (id: string, text: string, over: Partial<RetroCard> = {}) =>
      card(id, text, { isActionItem: true, ...over });
    const ticked = (day: string) => ({ done: true, doneAt: `${day}T12:00:00.000Z` });

    it("isn't said for thanks in a good-news column", () => {
      const boards = [
        raised("r1", "2026-10-02", "Flaky tests blocked the merge"),
        past("r2", "2026-10-16", [
          card("again", "Flaky tests again", { columnKey: "stop" }),
          act("pair", "Pair on the flaky tests", ticked("2026-10-20")),
        ]),
        raised("r3", "2026-10-30", "No flaky tests this sprint, well done", "glad"),
      ];
      const flaky = recurringThemes(boards)[0];
      expect(flaky.cameBack).toBeNull();
      // The card still belongs to the theme.
      expect(flaky).toMatchObject({ boardIds: ["r1", "r2", "r3"] });
      expect(flaky.cardIds).toContain("r3-c");
      // The same words as a problem, or as an action wherever it was filed, are a return.
      const problem = [...boards.slice(0, 2), raised("r3", "2026-10-30", "Flaky tests are back")];
      expect(recurringThemes(problem)[0].cameBack).toMatchObject({ actionId: "pair" });
      const filed = [
        ...boards.slice(0, 2),
        past("r3", "2026-10-30", [
          act("fix", "Quarantine the flaky tests", { columnKey: "liked" }),
        ]),
      ];
      expect(recurringThemes(filed)[0].cameBack).toMatchObject({ actionId: "pair", boardId: "r3" });
      // Starfish's More Of asks for what is missing: the problem is back.
      const more = [
        ...boards.slice(0, 2),
        raised("r3", "2026-10-30", "More time to fix the flaky tests", "more-of"),
      ];
      expect(recurringThemes(more)[0].cameBack).toMatchObject({ actionId: "pair", boardId: "r3" });
      const keep = [...boards.slice(0, 2), raised("r3", "2026-10-30", "No flaky tests", "keep")];
      expect(recurringThemes(keep)[0].cameBack).toBeNull();
      // A column whose name doesn't say could hold either: it counts, as before.
      const custom = [
        ...boards.slice(0, 2),
        raised("r3", "2026-10-30", "Flaky tests are back", "column-7"),
      ];
      expect(recurringThemes(custom)[0].cameBack).not.toBeNull();
    });

    it("isn't said for thanks in a team's own column for good news", () => {
      const cameBack = (columns: string[], columnKey: string, over: Partial<RetroCard> = {}) => {
        const format = customFormatFrom({ name: "Ours", columns }, "custom-ours");
        const boards = [
          past("r1", "2026-10-01", [
            card("a", "Flaky pipeline blocked the release", { columnKey: "to-improve" }),
          ]),
          past("r2", "2026-10-15", [
            card("b", "Pipeline is flaky again", { columnKey: "to-improve" }),
            act("fix", "Quarantine the flaky pipeline tests", {
              columnKey: "to-improve",
              ...ticked("2026-10-21"),
            }),
          ]),
          past("r3", "2026-10-29", [
            card("c", "Pipeline was green all sprint, thank you Sam", { columnKey, ...over }),
          ]),
        ].map((b) => ({ ...b, format }));
        const [theme] = recurringThemes(boards);
        expect(theme).toMatchObject({ name: "pipeline", boardIds: ["r1", "r2", "r3"] });
        return theme.cameBack;
      };
      const ours = ["Went well", "To improve", "Ideas"];
      expect(cameBack(ours, "went-well")).toBeNull();
      // The same card where problems go, or as an action, is a return.
      const back = { actionId: "fix", boardId: "r3" };
      expect(cameBack(ours, "to-improve")).toMatchObject(back);
      expect(cameBack(ours, "ideas")).toMatchObject(back);
      expect(cameBack(ours, "went-well", { isActionItem: true })).toMatchObject(back);
      // So is one under a name that only mentions going well.
      const mixed = ["What didn't go well", "Went well / Didn't", "To improve"];
      expect(cameBack(mixed, "what-didn-t-go-well")).toMatchObject(back);
      expect(cameBack(mixed, "went-well-didn-t")).toMatchObject(back);
    });

    const link = { route: "impediment" as const, targetId: "imp", at: "2026-10-16" };
    const staging = (over: Partial<RetroCard>, extra: RetroCard[] = []) => [
      past("r1", "2026-10-02", [card("down", "Staging was down", { columnKey: "stop" })]),
      past("r2", "2026-10-16", [act("fix", "Get the staging sandbox fixed", over)]),
      past("r3", "2026-10-30", [
        card("wait", "Waited two days for staging", { columnKey: "stop" }),
        ...extra,
      ]),
    ];
    const resolved = (day: string) => ({
      targetDone: () => true,
      targetDoneOn: () => day,
    });

    it("is said when the action was finished where it was sent", () => {
      const boards = staging({ sentTo: [link] });
      expect(recurringThemes(boards, resolved("2026-10-22"))[0].cameBack).toMatchObject({
        actionId: "fix",
        doneAt: "2026-10-22",
        boardId: "r3",
      });
      // Resolved on the retro's own day: which came first isn't known.
      expect(recurringThemes(boards, resolved("2026-10-30"))[0].cameBack).toBeNull();
      // Finished, but no day was kept.
      expect(recurringThemes(boards, { targetDone: () => true })[0].cameBack).toBeNull();
      // Still open there.
      expect(recurringThemes(boards)[0].cameBack).toBeNull();
    });

    it("is said when a carried copy got done, from the retro that copy was on", () => {
      const copy = act("copy", "Get the staging sandbox fixed", {
        carriedFrom: "fix",
        ...ticked("2026-11-02"),
      });
      const boards = staging({}, [copy]);
      // The copy's own retro raised it too: that is the theme being dealt with.
      expect(recurringThemes(boards)[0].cameBack).toBeNull();
      const again = [...boards, raised("r4", "2026-11-13", "Staging down on demo day")];
      expect(recurringThemes(again)[0].cameBack).toMatchObject({
        actionId: "fix",
        doneAt: "2026-11-02T12:00:00.000Z",
        boardId: "r4",
      });
    });

    it("stops being said once a later action held", () => {
      const boards = [
        past("r1", "2026-01-09", [
          card("p1", "Deploys broke checkout", { columnKey: "stop" }),
          act("a1", "Freeze deploys on Friday", ticked("2026-01-12")),
        ]),
        raised("r2", "2026-01-23", "Deploys took an hour"),
        past("r3", "2026-02-06", [
          card("p3", "Deploys failed twice", { columnKey: "stop" }),
          act("a3", "Add a smoke test after deploys", ticked("2026-02-12")),
        ]),
      ];
      const quiet = Array.from({ length: 6 }, (_, i) =>
        raised(`q${i}`, `2026-0${3 + i}-06`, ["ants", "bees", "cats", "dogs", "eels", "fish"][i])
      );
      expect(recurringThemes([...boards, ...quiet])[0]).toMatchObject({
        name: "deploys",
        cameBack: null,
      });
      // Before the second action it had come back after the first.
      const open = boards.map((b) => ({
        ...b,
        cards: b.cards.map((c) => (c.id === "a3" ? { ...c, done: false, doneAt: undefined } : c)),
      }));
      expect(recurringThemes(open)[0].cameBack).toMatchObject({ actionId: "a1", boardId: "r2" });
      // And it comes back again if the smoke test didn't hold.
      const back = [...boards, ...quiet, raised("r9", "2026-10-06", "Deploys broke search")];
      expect(recurringThemes(back)[0].cameBack).toMatchObject({ actionId: "a3", boardId: "r9" });
    });
  });

  it("needs three retros", () => {
    expect(RECURRING_MIN_RETROS).toBe(3);
    const two = [
      past("r1", "2026-10-01", [card("a", "staging down")]),
      past("r2", "2026-10-15", [card("b", "staging slow")]),
    ];
    expect(recurringThemes(two)).toEqual([]);
  });
});

describe("what Amr reads, and his answer", () => {
  it("numbers the retros, gives cards short ids, cuts text, keeps the newest 400", () => {
    const many = Array.from({ length: 5 }, (_, r) =>
      past(
        `r${r}`,
        `2026-10-0${r + 1}`,
        Array.from({ length: 100 }, (_, i) => card(`r${r}-${i}`, `${"word ".repeat(40)}${i}`))
      )
    );
    const { input, ids } = themesInput(many);
    expect(input.cards).toHaveLength(THEME_CARDS_MAX);
    expect(input.cards[0]).toMatchObject({ id: "c1", r: 1 });
    expect(input.cards[0].text.length).toBeLessThanOrEqual(THEME_CARD_TEXT_MAX);
    expect(ids.get("c1")).toBe("r1-0");
    expect(input.retros.map((r) => r.n)).toEqual([1, 2, 3, 4]);
    expect(input.retros[0].date).toBe("2026-10-02");
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("dates a retro by the clock in %s", (zone, archivedAt, day) =>
    inZone(zone, () => {
      const board = { ...past("r1", "2026-12-01", [card("a", "staging down")]), archivedAt };
      expect(themesInput([board]).input.retros).toEqual([{ n: 1, date: day }]);
    })
  );

  it("maps Amr's themes back, drops unknown ids, and keeps only three-retro themes", () => {
    const { boards } = buildExample(NOW);
    const { input, ids } = themesInput(boards);
    const byText = (t: string) => input.cards.find((c) => c.text.startsWith(t))!.id;
    const themes = themesFromAi(boards, ids, [
      {
        name: "Unreliable tests",
        cardIds: [
          byText("Flaky UI tests"),
          byText("Flaky tests came back"),
          byText("Flaky tests again"),
          "c999",
        ],
      },
      { name: "Two retros only", cardIds: [byText("Staging was down"), byText("Staging data")] },
    ]);
    expect(themes).toHaveLength(1);
    expect(themes[0]).toMatchObject({ name: "Unreliable tests" });
    expect(themes[0].cardIds).toHaveLength(3);
  });
});
