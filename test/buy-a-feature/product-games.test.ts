// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  BOX_SECTION_MAX,
  PRODUCT_BOX_FORMAT,
  PRODUCT_GAMES_CREDIT,
  PRODUCT_GAME_NAMES,
  THEMES_FULL,
  addAnswers,
  addBox,
  addBranch,
  addLeaves,
  addThemes,
  aYearOn,
  answerRemoval,
  clusterPostIds,
  commonPoints,
  dayInWords,
  editLeaf,
  gameItems,
  gameTells,
  gameToMarkdown,
  groupAsTheme,
  isCalendarDay,
  itemCount,
  lookBackDayProblem,
  lookBackQuestion,
  moveLeaf,
  newProductGame,
  readProductGame,
  readProductGames,
  removeAnswer,
  removeBranch,
  removeLeaves,
  removeThemes,
  restoreAnswer,
  restoreLeaf,
  restoreThemes,
  setBox,
  sentRoute,
  setBoxSection,
  stampMove,
  themeLinks,
  themesFromCluster,
  treeLayout,
  unsentLeaves,
  withBranches,
  type LookBackTheme,
} from "@/lib/buy-a-feature/product-games";
import { formatProblems } from "@/lib/sectioned/model";
import { layoutProblems } from "@/lib/boards/model";
import { lookBackClusterInput } from "@/app/(tools)/buy-a-feature/games/look-back-ai";
import { buildProductGameExample } from "@/app/(tools)/buy-a-feature/games/example";
import { LOOK_BACK_AI_SENDS } from "@/lib/site/workshop-disclosure";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { todayLocalISO } from "@/lib/utils/formatters";
import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  type ProductGame,
} from "@/lib/stores/workspace-types";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * The product games beside Buy-a-Feature (feature tree, design the box,
 * future look-back): the one reader every caller uses, the tree's rings and
 * `wasRing`, the boxes and their common points, the look-back's themes and
 * their caps, the grouping's input, and the Markdown.
 */

const NOW = "2026-11-20T09:00:00.000Z";
let n = 0;
const ids = (prefix: string) => () => `${prefix}${++n}`;

const tree = (over: Partial<ProductGame> = {}): ProductGame => ({
  ...newProductGame("tree", { id: "pgame_t1", title: "Checkout app", now: NOW }),
  ...over,
});
const future = (over: Partial<ProductGame> = {}): ProductGame => ({
  ...newProductGame("future", {
    id: "pgame_f1",
    title: "Checkout app",
    date: "2027-11-20",
    now: NOW,
  }),
  ...over,
});
const boxGame = (over: Partial<ProductGame> = {}): ProductGame => ({
  ...newProductGame("box", { id: "pgame_b1", title: "Checkout app", now: NOW }),
  ...over,
});

/** Text that costs 3 bytes a character in UTF-8. */
const wide = (len: number) => "語".repeat(len);

describe("readProductGame: the one reader", () => {
  it("refuses a row without an id or with an unknown kind", () => {
    expect(readProductGame(null)).toBeNull();
    expect(readProductGame({ kind: "tree" })).toBeNull();
    expect(readProductGame({ id: "x", kind: "speedboat" })).toBeNull();
    expect(readProductGame({ id: "x".repeat(65), kind: "tree" })).toBeNull();
  });

  it("keeps only its own kind's fields, names a blank title by the kind, reads the status", () => {
    const g = readProductGame({
      id: "g1",
      kind: "tree",
      title: "  ",
      status: "weird",
      boxes: [{ id: "b", team: "T", sections: {} }],
      answers: [{ id: "a", text: "x" }],
      question: "Why?",
      createdAt: NOW,
    });
    expect(g).toMatchObject({
      kind: "tree",
      title: "Feature tree",
      status: "open",
      branches: [],
      leaves: [],
    });
    expect(g).not.toHaveProperty("boxes");
    expect(g).not.toHaveProperty("answers");
    expect(g).not.toHaveProperty("question");
    expect(
      readProductGame({ id: "g", kind: "box", status: "finished", finishedAt: NOW })
    ).toMatchObject({
      status: "finished",
      finishedAt: NOW,
    });
  });

  it("reads leaves against the tree's board: blank dropped, unknown places to the tray, own fields only", () => {
    const g = readProductGame({
      id: "g",
      kind: "tree",
      branches: [
        { id: "pay", label: "Payments" },
        { id: "pay", label: "Twin" },
        { id: "Bad id", label: "x" },
        { id: "ship", label: "   " },
      ],
      leaves: [
        {
          id: "l1",
          text: "Saved cards",
          col: "near",
          row: "pay",
          order: 5,
          wasRing: "trunk",
          votes: 4000,
          shift: 2,
          junk: 1,
        },
        { id: "l2", text: "  ", col: "near", row: "pay", order: 0 },
        { id: "l3", text: "Drones", col: "moon", row: "pay", order: 0 },
        { id: "l4", text: "Fax", col: "off", row: "gone", order: 0, wasRing: "nowhere" },
      ],
    }) as ProductGame;
    expect(g.branches).toEqual([{ id: "pay", label: "Payments" }]);
    const leaves = g.leaves ?? [];
    expect(leaves.map((l) => l.id)).toEqual(["l1", "l3", "l4"]);
    expect(leaves[0]).toEqual({
      id: "l1",
      text: "Saved cards",
      col: "near",
      row: "pay",
      order: 0,
      wasRing: "trunk",
      votes: 999,
    });
    expect(leaves[1]).toMatchObject({ col: null, row: null });
    expect(leaves[2]).toMatchObject({ col: null, row: null });
    expect(leaves[2]).not.toHaveProperty("wasRing");
  });

  it("reads boxes against the box format: each section's cap, unknown sections dropped, a team when blank", () => {
    const g = readProductGame({
      id: "g",
      kind: "box",
      boxes: [
        {
          id: "b1",
          team: "",
          sections: {
            name: [{ id: "n", text: "N".repeat(120) }],
            front: Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, text: `Point ${i}` })),
            secret: [{ id: "s", text: "x" }],
          },
        },
        { id: "b1", team: "Twin", sections: {} },
      ],
    }) as ProductGame;
    expect(g.boxes).toHaveLength(1);
    const box = (g.boxes ?? [])[0];
    expect(box.team).toBe("Team 1");
    expect(box.sections.name[0].text).toHaveLength(BOX_SECTION_MAX.name);
    expect(box.sections.front).toHaveLength(5);
    expect(box.sections).not.toHaveProperty("secret");
  });

  it("reads answers and themes: one theme an answer, unknown ids dropped, empty themes gone, the caps kept", () => {
    const answers = Array.from({ length: 70 }, (_, i) => ({
      id: `a${i}`,
      text: `Answer ${i}`,
      votes: i,
    }));
    const g = readProductGame({
      id: "g",
      kind: "future",
      date: "2027-02-30",
      question: "  What?  ",
      answers: [...answers, { id: "a0", text: "Twin" }, { id: "blank", text: " " }],
      themes: [
        {
          id: "t1",
          name: "Fast",
          answerIds: ["a1", "a1", "a2", "nope"],
          sentTo: [
            { route: "hypothesis", targetId: "h1", at: NOW },
            { route: "mars", targetId: "x", at: NOW },
          ],
        },
        { id: "t2", name: "Again", answerIds: ["a2"] },
        { id: "t3", name: "", answerIds: ["a3"] },
        ...Array.from({ length: 10 }, (_, i) => ({
          id: `x${i}`,
          name: `T${i}`,
          answerIds: [`a${10 + i}`],
        })),
      ],
    }) as ProductGame;
    expect(g.answers).toHaveLength(TOOL_LIST_MAX.productAnswers);
    expect(g).not.toHaveProperty("date");
    expect(g.question).toBe("What?");
    const themes = (g.themes ?? []) as LookBackTheme[];
    expect(themes).toHaveLength(TOOL_LIST_MAX.productThemes);
    expect(themes[0]).toEqual({
      id: "t1",
      name: "Fast",
      answerIds: ["a1", "a2"],
      sentTo: [{ route: "hypothesis", targetId: "h1", at: NOW }],
    });
    expect(themes.map((t) => t.id)).not.toContain("t2");
    expect(themes[1]).toMatchObject({ id: "t3", name: "Theme 2" });
    expect(themeLinks(themes[0])).toHaveLength(1);
  });

  it("sentRoute finds a send by its target, a send over a dead link included, and never its Undo", () => {
    const dead = { route: "hypothesis" as const, targetId: "h1", at: "2026-11-20T09:00:00.000Z" };
    const fresh = { route: "hypothesis" as const, targetId: "h2", at: "2026-11-21T09:00:00.000Z" };
    const story = { route: "backlog-story" as const, targetId: "st1", at: NOW };
    expect(sentRoute(undefined, [story])).toBe("backlog-story");
    // The target was deleted, and the send replaced its link on the same route.
    expect(sentRoute([dead], [fresh])).toBe("hypothesis");
    expect(sentRoute([dead, story], [story, fresh])).toBe("hypothesis");
    // Undo takes the new link out, or brings the dead one back: no send.
    expect(sentRoute([story], [])).toBeNull();
    expect(sentRoute([fresh], [dead])).toBeNull();
    expect(sentRoute([dead], [dead])).toBeNull();
  });

  it("gameTells tells apart games about the same product: example, day started, then place", () => {
    const day = dayInWords(todayLocalISO(new Date(NOW)));
    const later = "2026-12-01T09:00:00.000Z";
    const laterDay = dayInWords(todayLocalISO(new Date(later)));
    const list = [
      tree({ id: "pgame_a" }),
      buildProductGameExample("tree", NOW),
      tree({ id: "pgame_b", title: " checkout APP ", createdAt: later }),
      tree({ id: "pgame_c", createdAt: later }),
      tree({ id: "pgame_own", title: "Payments" }),
      future({ id: "pgame_f", title: "Payments" }),
    ];
    const tells = gameTells(list);
    expect(Object.fromEntries(tells)).toEqual({
      pgame_a: `started ${day}`,
      "example-pgame-tree": "example",
      pgame_b: `started ${laterDay}, number 3 in the list`,
      pgame_c: `started ${laterDay}, number 4 in the list`,
      // Its product is its own among the trees; a look-back of it is another kind.
      pgame_own: "",
      pgame_f: "",
    });
  });

  it("lists games newest first, each once", () => {
    const list = readProductGames([
      { id: "a", kind: "tree", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "b", kind: "box", createdAt: "2026-03-01T00:00:00.000Z" },
      { id: "a", kind: "future", createdAt: "2026-05-01T00:00:00.000Z" },
      { id: "c", kind: "nope" },
    ]);
    expect(list.map((g) => g.id)).toEqual(["b", "a"]);
    expect(readProductGames("nope")).toEqual([]);
  });

  it("starts each kind open and empty; a look-back gets the template's question", () => {
    expect(newProductGame("tree", { title: " Checkout app ", now: NOW })).toMatchObject({
      kind: "tree",
      title: "Checkout app",
      branches: [],
      leaves: [],
      status: "open",
    });
    expect(newProductGame("box", { title: "X", now: NOW }).id).toMatch(/^pgame_/);
    const f = newProductGame("future", { title: "Checkout app", date: "2027-11-20", now: NOW });
    expect(f.question).toBe(
      "It's 20 November 2027. Checkout app has been out a while. What has it done for you?"
    );
    expect(f).toMatchObject({ date: "2027-11-20", answers: [], themes: [] });
  });
});

describe("the feature tree", () => {
  it("its board passes the kit's checks: six rings, the branches as rows, a tray", () => {
    expect(layoutProblems(treeLayout())).toEqual([]);
    const layout = treeLayout([{ id: "pay", label: "Payments" }]);
    expect(layoutProblems(layout)).toEqual([]);
    expect(layout.columns.map((c) => c.label)).toEqual([
      "Roots",
      "Trunk",
      "Near",
      "Later",
      "Someday",
      "Taken off",
    ]);
    expect(layout.tray?.label).toBe("Not placed yet");
  });

  it("the first branch takes the leaves already placed; a removed branch sends its leaves to the tray", () => {
    let g = addLeaves(tree(), ["Saved cards", "Drones"], { makeId: ids("l"), ring: "near" }).game;
    g = addBranch(g, "Payments", () => "br-pay").game;
    expect((g.leaves ?? []).every((l) => l.row === "br-pay")).toBe(true);
    g = addBranch(g, "Delivery", () => "br-ship").game;
    g = removeBranch(g, "br-pay");
    expect(g.branches).toEqual([{ id: "br-ship", label: "Delivery" }]);
    expect((g.leaves ?? []).every((l) => l.col === null)).toBe(true);
    expect(withBranches(g, [])).toMatchObject({ branches: [] });
  });

  it("refuses a ninth branch, a blank one and a repeated name", () => {
    let g = tree();
    for (let i = 0; i < 8; i++) g = addBranch(g, `Area ${i}`).game;
    expect(addBranch(g, "One more").refused).toBe("A tree holds 8 branches. Remove one first.");
    expect(addBranch(tree(), "  ").refused).toBe("Name the branch.");
    const one = addBranch(tree(), "Payments").game;
    expect(addBranch(one, "  payments ").refused).toBe(
      "There's a branch called “Payments” already."
    );
  });

  it("moving a leaf off a ring keeps the ring it was on; back from the tray it has none", () => {
    let g = addLeaves(tree(), ["Fax receipts"], { makeId: () => "l1", ring: "later" }).game;
    g = moveLeaf(g, "l1", "off").game;
    expect((g.leaves ?? [])[0]).toMatchObject({ col: "off", wasRing: "later" });
    g = moveLeaf(g, "l1", null).game;
    expect((g.leaves ?? [])[0]).toMatchObject({ col: null, wasRing: "off" });
    g = moveLeaf(g, "l1", "near").game;
    expect((g.leaves ?? [])[0]).not.toHaveProperty("wasRing");
    expect(moveLeaf(g, "gone", "near").refused).toBe("That leaf isn't on the tree any more.");
    const branched = addBranch(g, "Payments").game;
    expect(moveLeaf(branched, "l1", "near", "Moon").refused).toBe(
      "There's no branch “Moon” on this tree."
    );
    expect((moveLeaf(branched, "l1", "later", "payments").game.leaves ?? [])[0].col).toBe("later");
  });

  it("refuses a named branch on a tree with no branches, rather than drop it", () => {
    const bare = addLeaves(tree(), ["Fax receipts"], { makeId: () => "l1", ring: "later" }).game;
    expect(bare.branches).toEqual([]);
    expect(moveLeaf(bare, "l1", "near", "Payments").refused).toBe(
      "There's no branch “Payments” on this tree."
    );
    const r = addLeaves(bare, ["Saved cards"], { ring: "near", branch: "Payments" });
    expect(r.refused).toBe("There's no branch “Payments” on this tree.");
    expect(r.added).toEqual([]);
    // Without a branch named, a bare tree still takes the leaf on its trunk.
    expect(addLeaves(bare, ["Saved cards"], { ring: "near" }).added).toHaveLength(1);
    // Not placed yet has no branch to check.
    expect(addLeaves(bare, ["Drones"], { branch: "Payments" }).added).toHaveLength(1);
  });

  it("stampMove leaves an unmoved card as it was", () => {
    const g = addLeaves(tree(), ["A"], { makeId: () => "l1", ring: "near" }).game;
    const leaves = g.leaves ?? [];
    expect(stampMove(leaves, leaves, "l1")).toEqual(leaves);
  });

  it("adds ideas without repeats, carries the room's upvotes, and says when the tree is full", () => {
    const votes = new Map([["saved cards", 7]]);
    const r = addLeaves(tree(), ["Saved cards", "saved  CARDS", " "], { makeId: ids("l"), votes });
    expect(r.added).toHaveLength(1);
    expect(r.skipped).toBe(2);
    expect((r.game.leaves ?? [])[0]).toMatchObject({ col: null, votes: 7 });
    const full = addLeaves(
      tree(),
      Array.from({ length: 120 }, (_, i) => `Idea ${i}`),
      { makeId: ids("f") }
    ).game;
    expect(addLeaves(full, ["One more"]).refused).toBe(
      "A tree holds 120 leaves. Remove some first."
    );
  });

  it("edits, removes and restores a leaf", () => {
    let g = addLeaves(tree(), ["A", "B"], { makeId: ids("e"), ring: "near" }).game;
    const [a, b] = g.leaves ?? [];
    expect(editLeaf(g, a.id, "  ").refused).toBe("Write the idea.");
    expect(editLeaf(g, a.id, "b").refused).toBe("The tree has that idea already.");
    g = editLeaf(g, a.id, "A, better").game;
    const removed = (g.leaves ?? [])[0];
    g = removeLeaves(g, [removed.id]);
    expect((g.leaves ?? []).map((l) => l.id)).toEqual([b.id]);
    expect((g.leaves ?? [])[0].order).toBe(0);
    g = restoreLeaf(g, removed);
    expect((g.leaves ?? []).find((l) => l.id === removed.id)).toMatchObject({
      text: "A, better",
      order: 0,
    });
  });

  it("near ideas wait to be sent until a live story holds them", () => {
    const g = addLeaves(tree(), ["A", "B"], { makeId: ids("s"), ring: "near" }).game;
    const [a] = g.leaves ?? [];
    const sent: ProductGame = {
      ...g,
      leaves: (g.leaves ?? []).map((l) =>
        l.id === a.id ? { ...l, sentTo: [{ route: "backlog-story", targetId: "st1", at: NOW }] } : l
      ),
    };
    expect(unsentLeaves(sent, "near", "backlog-story", new Set(["st1"]))).toHaveLength(1);
    expect(unsentLeaves(sent, "near", "backlog-story", new Set())).toHaveLength(2);
  });
});

describe("design the box", () => {
  it("its format passes the kit's checks, in our own words", () => {
    expect(formatProblems(PRODUCT_BOX_FORMAT)).toEqual([]);
    expect(PRODUCT_BOX_FORMAT.sections.map((d) => [d.id, d.kind, d.max])).toEqual([
      ["name", "single", 1],
      ["tagline", "single", 1],
      ["picture", "single", 1],
      ["front", "list", 5],
      ["back", "list", 8],
    ]);
  });

  it("adds a box a team, at most eight, and refuses a team twice", () => {
    let g = boxGame();
    g = addBox(g, "Blue table", () => "b1").game;
    expect(addBox(g, " blue TABLE ").refused).toBe("“Blue table” has a box already.");
    expect(addBox(g, "").refused).toBe("Name the team.");
    for (let i = 0; i < 7; i++) g = addBox(g, `Team ${i}`).game;
    expect(addBox(g, "Late").refused).toBe("A game holds 8 boxes. Remove one first.");
  });

  it("sets a section within its cap, and Amr's set_box adds or changes a box", () => {
    let g = addBox(boxGame(), "Blue", () => "b1").game;
    expect(
      setBoxSection(
        g,
        "b1",
        "front",
        Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, text: `${i}` }))
      ).refused
    ).toBe("“On the front” holds 5 lines.");
    expect(setBoxSection(g, "nope", "front", []).refused).toBe(
      "That box isn't in the game any more."
    );
    g = setBox(g, { id: "b1", team: "Blue", name: "Tap & Go", tagline: "One tap" }).game;
    const box = (g.boxes ?? [])[0];
    expect(box.sections.name[0].text).toBe("Tap & Go");
    expect(box.sections.tagline[0].text).toBe("One tap");
    const added = setBox(g, { team: "Green", name: "FastLane" }, () => "b2");
    expect(added.boxId).toBe("b2");
    expect(setBox(g, { id: "zzz", team: "X", name: "" }).refused).toBe("not_found");
    g = setBox(g, { id: "b1", team: "Blue", name: "Tap & Go", tagline: "" }).game;
    expect((g.boxes ?? [])[0].sections).not.toHaveProperty("tagline");
  });

  it("finds the points on more than one box, by their words, most boxes first", () => {
    const g = buildProductGameExample("box", NOW);
    expect(commonPoints(g.boxes ?? []).map((p) => [p.text, p.boxes.map((b) => b.team)])).toEqual([
      ["Pay in one tap", ["Blue table", "Green table"]],
      ["Saved cards", ["Blue table", "Orange table"]],
    ]);
  });
});

describe("the future look-back", () => {
  it("asks the template's question, cut to fit", () => {
    expect(lookBackQuestion("Checkout app", "2027-06-01")).toBe(
      "It's 1 June 2027. Checkout app has been out a while. What has it done for you?"
    );
    expect(lookBackQuestion("X".repeat(400), "2027-06-01").length).toBeLessThanOrEqual(280);
    expect(lookBackQuestion("App", "")).toBe("App has been out a while. What has it done for you?");
  });

  it("adds answers without repeats and says when the look-back is full", () => {
    const r = addAnswers(future(), ["Fast", "fast ", ""], {
      makeId: ids("a"),
      votes: new Map([["fast", 3]]),
    });
    expect(r.added).toHaveLength(1);
    expect((r.game.answers ?? [])[0]).toMatchObject({ text: "Fast", votes: 3 });
    const full = addAnswers(
      future(),
      Array.from({ length: 60 }, (_, i) => `A${i}`),
      { makeId: ids("x") }
    ).game;
    expect(addAnswers(full, ["One more"]).refused).toBe(
      "A look-back holds 60 answers. Remove some first."
    );
  });

  it("groups picked answers as a theme, taking them from any theme they were in", () => {
    let g = addAnswers(future(), ["a", "b", "c"], { makeId: ids("q") }).game;
    const [a, b, c] = (g.answers ?? []).map((x) => x.id);
    g = groupAsTheme(g, "First", [a, b], () => "t1").game;
    g = groupAsTheme(g, "Second", [b, c], () => "t2").game;
    expect(g.themes).toEqual([
      { id: "t1", name: "First", answerIds: [a] },
      { id: "t2", name: "Second", answerIds: [b, c] },
    ]);
    g = groupAsTheme(g, "Third", [a], () => "t3").game;
    expect((g.themes ?? []).map((t) => t.id)).toEqual(["t2", "t3"]);
    expect(groupAsTheme(g, "", [a]).refused).toBe("Name the theme.");
    expect(groupAsTheme(g, "X", []).refused).toBe("Pick the answers that go in this theme.");
  });

  it("drafted themes take only answers no theme holds, and stop at eight", () => {
    let g = addAnswers(
      future(),
      Array.from({ length: 12 }, (_, i) => `A${i}`),
      { makeId: ids("d") }
    ).game;
    const all = (g.answers ?? []).map((x) => x.id);
    g = groupAsTheme(g, "Kept", [all[0]], () => "kept").game;
    const r = addThemes(g, [
      { name: "Again", answerIds: [all[0]] },
      ...all.slice(1, 10).map((id, i) => ({ name: `T${i}`, answerIds: [id] })),
    ]);
    expect(r.skipped).toBe(3);
    expect(r.game.themes).toHaveLength(8);
    // Which drafts were left out, and that the cap left some of them out.
    expect(r.skippedAt).toEqual([0, 8, 9]);
    expect(r.full).toBe(true);
    const taken = addThemes(g, [{ name: "Again", answerIds: [all[0]] }]);
    expect(taken).toMatchObject({ added: [], skippedAt: [0], full: false });
    expect(taken.game).toBe(g);
    expect(groupAsTheme(r.game, "Ninth", [all[11]]).refused).toBe(THEMES_FULL);
  });

  it("removing an answer drops a theme it empties; Undo brings both back", () => {
    let g = addAnswers(future(), ["a", "b"], { makeId: ids("r") }).game;
    const [a, b] = (g.answers ?? []).map((x) => x.id);
    g = groupAsTheme(g, "Only a", [a], () => "ta").game;
    const removed = answerRemoval(g, a);
    expect(removed).not.toBeNull();
    const gone = removeAnswer(g, a);
    expect(gone.themes).toEqual([]);
    const back = restoreAnswer(gone, removed!);
    expect((back.answers ?? []).map((x) => x.id)).toEqual([a, b]);
    expect(back.themes).toEqual([{ id: "ta", name: "Only a", answerIds: [a] }]);
  });

  it("removes and restores themes, the answers staying", () => {
    let g = addAnswers(future(), ["a", "b"], { makeId: ids("m") }).game;
    const [a, b] = (g.answers ?? []).map((x) => x.id);
    g = groupAsTheme(g, "T", [a, b], () => "t").game;
    const theme = (g.themes ?? [])[0] as LookBackTheme;
    const without = removeThemes(g, ["t"]);
    expect(without.answers).toHaveLength(2);
    expect(restoreThemes(without, [{ theme, index: 0 }]).themes).toEqual([theme]);
  });

  it("sends the grouping short ids (a post id is at most 12 characters) and maps the answer back", () => {
    let g = addAnswers(future(), ["Fast checkout", "Quick pay", "Shop together"], {
      makeId: ids("c"),
    }).game;
    const [a, b, c] = (g.answers ?? []).map((x) => x.id);
    g = groupAsTheme(g, "Together", [c], () => "tc").game;
    const { input, ids: map, left } = lookBackClusterInput(g);
    expect(input.prompt).toBe(g.question);
    expect(input.posts).toEqual([
      { id: "p1", text: "Fast checkout" },
      { id: "p2", text: "Quick pay" },
    ]);
    expect(left).toBe(0);
    expect(themesFromCluster([{ name: "Speed", postIds: ["p1", "p2", "p9"] }], map)).toEqual([
      { name: "Speed", answerIds: [a, b] },
    ]);
    expect(clusterPostIds([{ id: "x" }]).get("p1")).toBe("x");
  });

  it("the largest grouping fits the AI body budget in 3-byte text, every answer kept", () => {
    const answers = Array.from({ length: 60 }, (_, i) => wide(277) + String(i).padStart(3, "0"));
    const g = addAnswers(future({ question: wide(280) }), answers, { makeId: ids("w") }).game;
    expect(g.answers).toHaveLength(60);
    const { input, left } = lookBackClusterInput(g);
    expect(left).toBe(0);
    expect(input.posts).toHaveLength(60);
    expect(jsonBytes({ task: "audience-wall.cluster", input })).toBeLessThanOrEqual(
      TOOL_AI_BODY_BUDGET
    );
  });

  it("the AI line names what the grouping sends: the question and the answers' text", () => {
    expect(LOOK_BACK_AI_SENDS).toBe(
      "Sends the question and the answers' text to the AI service, without who wrote them. Take out names first."
    );
  });
});

describe("a game as a whole", () => {
  it("the examples read back as they are, each a real row of its kind", () => {
    for (const kind of ["tree", "box", "future"] as const) {
      const g = buildProductGameExample(kind, NOW);
      expect(readProductGame(g)).toEqual(g);
      expect(jsonBytes(g)).toBeLessThan(ENTITY_ROW_MAX_BYTES);
    }
    const t = buildProductGameExample("tree", NOW);
    expect(t.branches).toHaveLength(4);
    expect(t.leaves).toHaveLength(12);
    expect((t.leaves ?? []).filter((l) => l.col === "off")).toHaveLength(1);
    expect(buildProductGameExample("box", NOW).boxes).toHaveLength(3);
    const f = buildProductGameExample("future", NOW);
    expect(f.answers).toHaveLength(10);
    expect(f.themes).toHaveLength(3);
  });

  it("a tree at its caps stays under a row's size in 3-byte text", () => {
    let g = tree();
    for (let i = 0; i < 8; i++) g = addBranch(g, `${wide(36)}${i}`).game;
    g = addLeaves(
      g,
      Array.from({ length: 120 }, (_, i) => `${wide(196)}${i}`),
      { makeId: ids("z") }
    ).game;
    expect(g.leaves).toHaveLength(120);
    expect(jsonBytes(g)).toBeLessThan(ENTITY_ROW_MAX_BYTES);
  });

  it("lists every item and counts them", () => {
    const t = buildProductGameExample("tree", NOW);
    expect(gameItems(t)).toHaveLength(12);
    expect(gameItems(t).find((x) => x.text === "Pay with a saved card")).toMatchObject({
      ring: "near",
      branch: "ex-payments",
      votes: 6,
    });
    const b = buildProductGameExample("box", NOW);
    expect(itemCount(b)).toBe(gameItems(b).length);
    expect(gameItems(b)[0]).toMatchObject({ box: "ex-box-blue", side: "front" });
  });

  it("writes Markdown: the rings with branches, the boxes, the themes, and the credit", () => {
    const t = gameToMarkdown(buildProductGameExample("tree", NOW));
    expect(t).toContain("# Feature tree: Checkout app");
    expect(t).toContain("## Near: next few months\n\n- Pay with a saved card (Payments) · 6 votes");
    expect(t).toContain("- Printed receipts by post (Support) · was Later");
    expect(t).toContain("## Not placed yet\n\n- Live chat with a person · 4 votes");
    const b = gameToMarkdown(buildProductGameExample("box", NOW));
    expect(b).toContain("## Box 1: Blue table");
    expect(b).toContain("### Product name\n\nTap & Go");
    expect(b).toContain(
      "## Points on more than one box\n\n- Pay in one tap (Blue table, Green table)"
    );
    const f = gameToMarkdown(buildProductGameExample("future", NOW));
    expect(f).toContain("### Checkout takes seconds\n\n- I paid in seconds on the bus · 4 votes");
    expect(f).toContain("looking back from 20 November 2027");
    for (const md of [t, b, f]) expect(md.endsWith(PRODUCT_GAMES_CREDIT)).toBe(true);
    expect(PRODUCT_GAMES_CREDIT).not.toMatch(/innovation game/i);
    expect(gameToMarkdown(tree())).toContain("Nothing in it yet.");
  });

  // As the games list dates it when two games share a name.
  it("gives the days it was started and finished on the reader's clock", async () => {
    const played = (at: string) =>
      gameToMarkdown(tree({ status: "finished", createdAt: at, finishedAt: at }));
    await inZone("Africa/Cairo", () => {
      expect(played(CAIRO_NEW_YEAR)).toContain("Started 1 Jan 2027, finished 1 Jan 2027.");
    });
    await inZone("America/New_York", () => {
      expect(played(NEW_YORK_EVENING)).toContain("Started 24 Dec 2026, finished 24 Dec 2026.");
    });
  });

  it("names the games in our own words, never the marked ones", () => {
    expect(Object.values(PRODUCT_GAME_NAMES)).toEqual([
      "Feature tree",
      "Design the box",
      "Future look-back",
    ]);
    expect(JSON.stringify(PRODUCT_GAME_NAMES)).not.toMatch(
      /prune|product box|remember the future/i
    );
  });

  it("reads days in British words, and a year on", () => {
    expect(isCalendarDay("2026-02-29")).toBe(false);
    expect(aYearOn("2028-02-29")).toBe("2029-03-01");
    expect(aYearOn("nope")).toBe("");
    expect(dayInWords("2027-01-05")).toBe("5 January 2027");
  });

  it("a look-back looks back from a real day after today", () => {
    expect(lookBackDayProblem("2027-02-30", "2026-12-06")).toBe(
      "2027-02-30 isn't a day on the calendar. Use YYYY-MM-DD."
    );
    expect(lookBackDayProblem("2026-12-06", "2026-12-06")).toBe("Pick a day after today.");
    expect(lookBackDayProblem("2020-01-01", "2026-12-06")).toBe("Pick a day after today.");
    expect(lookBackDayProblem("2026-12-07", "2026-12-06")).toBeNull();
  });
});
