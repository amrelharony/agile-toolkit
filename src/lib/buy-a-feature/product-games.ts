/**
 * The product games beside Buy-a-Feature (the tools plan, phase 3), named
 * in our own words: a feature tree, design the box and a future look-back.
 * One `ProductGame` row per game played (workspace `productGames`, CRUD
 * workspace.product_game); the Buy a feature game keeps its own rows.
 *
 * - Feature tree: the rings are the board's columns and the branches its
 *   rows (lib/boards); a leaf's `col` is its ring, `row` its branch, and a
 *   leaf not placed yet waits in the tray. A leaf that moves off a ring
 *   keeps the ring it was on (`wasRing`), so "Taken off, was Near" reads
 *   true.
 * - Design the box: one box per team, each on PRODUCT_BOX_FORMAT (the
 *   sectioned kit, lib/sectioned).
 * - Future look-back: answers to a question asked from a day in the
 *   future, grouped into themes (an answer sits in one theme at most).
 *
 * `readProductGame` is the one reader: the page, Amr's verbs and the next
 * steps read every row through it, so an old or malformed row never
 * reaches them. Every change here returns a new game and never stamps
 * `updatedAt` (the caller does, as it writes).
 *
 * Pure and server-safe: no store, no React and no "use client" module.
 */

import { customAlphabet, nanoid } from "nanoid";
import {
  BOARD_LANE_ID_RE,
  HANDOFF_ROUTE_IDS,
  PRODUCT_GAME_KINDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TREE_RINGS,
  type HandoffLink,
  type HandoffRouteId,
  type ProductBox,
  type ProductGame,
  type ProductGameItem,
  type ProductGameKind,
  type ProductGameTheme,
  type ProductTreeLeaf,
  type SectionItem,
  type TreeRing,
} from "@/lib/stores/workspace-types";
import {
  TRAY_CELL,
  addCards,
  cleanBoardCards,
  moveCard,
  type BoardCell,
  type BoardLayout,
} from "@/lib/boards/model";
import {
  cleanSections,
  lineKey,
  sectionsMarkdown,
  type SectionDef,
  type SectionFormat,
} from "@/lib/sectioned/model";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

/* ── Names and caps ───────────────────────────────────────────────── */

/** Each game's name, as the page's switcher shows it. */
export const PRODUCT_GAME_NAMES: Readonly<Record<ProductGameKind, string>> = {
  tree: "Feature tree",
  box: "Design the box",
  future: "Future look-back",
};

/** One game of a kind, in a sentence's middle ("New feature tree"). */
export const PRODUCT_GAME_ONE: Readonly<Record<ProductGameKind, string>> = {
  tree: "feature tree",
  box: "box game",
  future: "look-back",
};

/** Where the games come from: plain words, no game names, no licence. */
export const PRODUCT_GAMES_CREDIT =
  "Inspired by the collaborative product games in Luke Hohmann's book. The words here are our own.";

/** A send the example can't make. */
export const PRODUCT_EXAMPLE_NOT_SENT = "Example games can't be sent.";

/** The row's own refusal when a write would pass ENTITY_ROW_MAX_BYTES. */
export const PRODUCT_GAME_TOO_BIG =
  "This game is too big to save. Shorten or remove some lines. Nothing was saved.";

/** A game's title (the product it is about), at most this many characters. */
export const PRODUCT_TITLE_MAX = TOOL_TEXT_MAX.short;
/** A look-back's question. */
export const PRODUCT_QUESTION_MAX = 280;
/** A look-back's answer (a wall post's length, so a collected post always fits). */
export const PRODUCT_ANSWER_MAX = 280;
/** A leaf's text. */
export const LEAF_TEXT_MAX = TOOL_TEXT_MAX.short;
/** A branch's label (a board row's). */
export const BRANCH_LABEL_MAX = 40;
/** A box's team. */
export const BOX_TEAM_MAX = 60;
/** A theme's name. */
export const THEME_NAME_MAX = 60;
/** Votes a leaf or an answer carries from the room. */
export const VOTES_MAX = 999;

/** An id as the CRUD caps one. */
const ID_MAX = 64;

/* ── Small helpers ────────────────────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One line, trimmed: line breaks and runs of spaces become one space. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** One line, cut to `max` without splitting a character, trimmed again after the cut. */
export const cutLine = (text: unknown, max: number): string =>
  typeof text === "string" ? cutText(oneLine(text), max).trimEnd() : "";

/** "1 idea", "3 ideas". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const isId = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= ID_MAX;

const isKind = (v: unknown): v is ProductGameKind =>
  typeof v === "string" && (PRODUCT_GAME_KINDS as readonly string[]).includes(v);

export const isTreeRing = (v: unknown): v is TreeRing =>
  typeof v === "string" && (TREE_RINGS as readonly string[]).includes(v);

const count999 = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, VOTES_MAX) : undefined;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day, YYYY-MM-DD. */
export function isCalendarDay(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DAY.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}

/**
 * Why a look-back can't look back from `date`, or null: it must be a real
 * day after `today` (Amr's start_product_game; the page's form asks the
 * same in its own words).
 */
export function lookBackDayProblem(date: string, today: string): string | null {
  if (!isCalendarDay(date)) return `${date} isn't a day on the calendar. Use YYYY-MM-DD.`;
  if (date <= today) return "Pick a day after today.";
  return null;
}

/** A day a year after `day` (29 February goes to 1 March), or "" for no day. */
export function aYearOn(day: string): string {
  if (!isCalendarDay(day)) return "";
  const m = DAY.exec(day) as RegExpExecArray;
  const d = new Date(Date.UTC(Number(m[1]) + 1, Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10);
}

/** A day in British words: "1 December 2027". */
export function dayInWords(day: string): string {
  if (!isCalendarDay(day)) return "";
  const m = DAY.exec(day) as RegExpExecArray;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }
  );
}

const ROUTES: ReadonlySet<string> = new Set(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
export function cleanLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRecord(l)) continue;
    const { route, targetId, at } = l;
    if (typeof route !== "string" || !ROUTES.has(route)) continue;
    if (typeof targetId !== "string" || !targetId || typeof at !== "string" || !at) continue;
    byRoute.delete(route);
    byRoute.set(route, { route: route as HandoffRouteId, targetId, at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

/**
 * The route a send just added (`before` → `next`), or null. A send is a
 * link `before` didn't hold (by route and target) that is newer than the
 * one on its route it replaced, so a send again after the target was
 * deleted counts, and its Undo, which only takes the link out or brings
 * the dead one back, doesn't.
 */
export function sentRoute(
  before: readonly HandoffLink[] | undefined,
  next: readonly HandoffLink[] | undefined
): HandoffRouteId | null {
  const was = before ?? [];
  const had = new Set(was.map((l) => `${l.route}:${l.targetId}`));
  const sent = (next ?? []).find((l) => {
    if (had.has(`${l.route}:${l.targetId}`)) return false;
    const replaced = was.find((x) => x.route === l.route);
    return !replaced || l.at > replaced.at;
  });
  return sent?.route ?? null;
}

/** Whether `links` hold a link on `route` whose target is one of `ids` (the page's and the next steps' live check). */
export function linkedTo(
  links: readonly HandoffLink[] | undefined,
  route: HandoffRouteId,
  ids: ReadonlySet<string>
): boolean {
  const link = (links ?? []).find((l) => l.route === route);
  return link !== undefined && ids.has(link.targetId);
}

/* ── Ids ──────────────────────────────────────────────────────────── */

const laneSuffix = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 8);

export const newProductGameId = () => `pgame_${nanoid(8)}`;
/** A branch's id: a board lane's (lower case, starting with a letter). */
export const newBranchId = () => `br-${laneSuffix()}`;
export const newLeafId = () => `leaf_${nanoid(8)}`;
export const newBoxId = () => `box_${nanoid(8)}`;
export const newAnswerId = () => `ans_${nanoid(8)}`;
export const newThemeId = () => `theme_${nanoid(8)}`;
export const newPointId = () => nanoid(8);

/* ── Feature tree ─────────────────────────────────────────────────── */

/** A ring's name on the board. */
export const TREE_RING_LABELS: Readonly<Record<TreeRing, string>> = {
  roots: "Roots",
  trunk: "Trunk",
  near: "Near",
  later: "Later",
  someday: "Someday",
  off: "Taken off",
};

/** What each ring holds, in our own words. */
export const TREE_RING_HINTS: Readonly<Record<TreeRing, string>> = {
  roots: "What holds it up",
  trunk: "What it does today",
  near: "Next few months",
  later: "Later this year",
  someday: "One day, maybe",
  off: "Pruned from the tree",
};

/** Where new leaves wait until someone places them. */
export const TREE_TRAY_LABEL = "Not placed yet";

/** A branch of the tree: a row of its board. */
export interface TreeBranch {
  /** BOARD_LANE_ID_RE. */
  id: string;
  /** At most BRANCH_LABEL_MAX characters. */
  label: string;
}

/** The tree's board: the rings as columns, the branches as rows (none: one row), a tray. */
export function treeLayout(branches: readonly TreeBranch[] = []): BoardLayout {
  return {
    id: "feature-tree",
    name: "Feature tree",
    columns: TREE_RINGS.map((ring) => ({
      id: ring,
      label: TREE_RING_LABELS[ring],
      hint: TREE_RING_HINTS[ring],
    })),
    ...(branches.length > 0 ? { rows: branches.map((b) => ({ id: b.id, label: b.label })) } : {}),
    tray: { label: TREE_TRAY_LABEL },
    cardMax: TOOL_LIST_MAX.productLeaves,
  };
}

function readBranches(raw: unknown): TreeBranch[] {
  if (!Array.isArray(raw)) return [];
  const out: TreeBranch[] = [];
  const ids = new Set<string>();
  for (const b of raw) {
    if (out.length >= TOOL_LIST_MAX.productBranches) break;
    if (!isRecord(b)) continue;
    const { id } = b;
    const label = cutLine(b.label, BRANCH_LABEL_MAX);
    if (typeof id !== "string" || !BOARD_LANE_ID_RE.test(id) || ids.has(id) || !label) continue;
    ids.add(id);
    out.push({ id, label });
  }
  return out;
}

/** A leaf with the fields a leaf has, and nothing else. */
function pickLeaf(c: ProductTreeLeaf): ProductTreeLeaf {
  const leaf: ProductTreeLeaf = { id: c.id, text: c.text, col: c.col, order: c.order };
  if ("row" in c) leaf.row = c.row ?? null;
  if (typeof c.note === "string" && c.note.trim()) leaf.note = c.note;
  if (typeof c.owner === "string" && c.owner.trim()) leaf.owner = c.owner;
  if (c.sentTo) leaf.sentTo = c.sentTo;
  if (isTreeRing(c.wasRing)) leaf.wasRing = c.wasRing;
  const votes = count999(c.votes);
  if (votes !== undefined && votes > 0) leaf.votes = votes;
  return leaf;
}

/** Leaves read against the tree's board: blank ones dropped, the board's rules, a leaf's own fields only. */
function readLeaves(raw: unknown, layout: BoardLayout): ProductTreeLeaf[] {
  if (!Array.isArray(raw)) return [];
  const worded = raw.filter(
    (c) => isRecord(c) && typeof c.text === "string" && oneLine(c.text) !== ""
  );
  return cleanBoardCards<ProductTreeLeaf>(worded, layout, {
    max: TOOL_LIST_MAX.productLeaves,
    textMax: LEAF_TEXT_MAX,
    noteMax: TOOL_TEXT_MAX.text,
  }).map(pickLeaf);
}

/** A leaf's ring, or null in the tray. */
export const leafRing = (leaf: Pick<ProductTreeLeaf, "col">): TreeRing | null =>
  isTreeRing(leaf.col) ? leaf.col : null;

/**
 * The tree with these branches: its leaves read against the new board. The
 * first branch takes every leaf already placed (they sat on a board with
 * no rows); a branch that went takes its leaves to the tray.
 */
export function withBranches(game: ProductGame, branches: readonly TreeBranch[]): ProductGame {
  const before = game.branches ?? [];
  const kept = new Set(branches.map((b) => b.id));
  let leaves = game.leaves ?? [];
  if (before.length === 0 && branches.length > 0) {
    leaves = leaves.map((l) =>
      l.col === null ? { ...l, row: null } : { ...l, row: branches[0].id }
    );
  } else {
    // Gone branches send their leaves to the tray (also when no branch is left).
    leaves = leaves.map((l) =>
      l.col !== null && typeof l.row === "string" && !kept.has(l.row)
        ? { ...l, col: null, row: null, order: Number.MAX_SAFE_INTEGER }
        : l
    );
  }
  return {
    ...game,
    branches: branches.map((b) => ({ id: b.id, label: b.label })),
    leaves: readLeaves(leaves, treeLayout(branches)),
  };
}

/** Why a branch label can't be used, or null. */
export function branchProblem(
  label: string,
  branches: readonly TreeBranch[],
  exceptId?: string
): string | null {
  const text = oneLine(label);
  if (!text) return "Name the branch.";
  if (text.length > BRANCH_LABEL_MAX) return `Keep it to ${BRANCH_LABEL_MAX} characters.`;
  const twin = branches.find((b) => b.id !== exceptId && lineKey(b.label) === lineKey(text));
  if (twin) return `There's a branch called “${twin.label}” already.`;
  return null;
}

/** The tree with a new branch, or why not. */
export function addBranch(
  game: ProductGame,
  label: string,
  makeId: () => string = newBranchId
): { game: ProductGame; branchId?: string; refused?: string } {
  const branches = game.branches ?? [];
  if (branches.length >= TOOL_LIST_MAX.productBranches) {
    return {
      game,
      refused: `A tree holds ${TOOL_LIST_MAX.productBranches} branches. Remove one first.`,
    };
  }
  const problem = branchProblem(label, branches);
  if (problem) return { game, refused: problem };
  let id = makeId();
  for (
    let tries = 0;
    tries < 3 && (!BOARD_LANE_ID_RE.test(id) || branches.some((b) => b.id === id));
    tries += 1
  ) {
    id = newBranchId();
  }
  return {
    game: withBranches(game, [...branches, { id, label: oneLine(label) }]),
    branchId: id,
  };
}

/** The tree with a branch renamed, or why not. */
export function renameBranch(
  game: ProductGame,
  id: string,
  label: string
): { game: ProductGame; refused?: string } {
  const branches = game.branches ?? [];
  if (!branches.some((b) => b.id === id))
    return { game, refused: "That branch isn't on the tree any more." };
  const problem = branchProblem(label, branches, id);
  if (problem) return { game, refused: problem };
  return {
    game: withBranches(
      game,
      branches.map((b) => (b.id === id ? { ...b, label: oneLine(label) } : b))
    ),
  };
}

/** The tree without a branch: its leaves go to the tray. */
export function removeBranch(game: ProductGame, id: string): ProductGame {
  const branches = game.branches ?? [];
  if (!branches.some((b) => b.id === id)) return game;
  const leaves = (game.leaves ?? []).map((l) =>
    l.col !== null && l.row === id
      ? { ...l, col: null, row: null, order: Number.MAX_SAFE_INTEGER }
      : l
  );
  return withBranches(
    { ...game, leaves },
    branches.filter((b) => b.id !== id)
  );
}

/**
 * After a card moved on the board (the page's CellBoard or Amr's
 * move_leaf): a leaf that left a ring remembers it (`wasRing`), and a leaf
 * placed from the tray has nowhere it was.
 */
export function stampMove(
  before: readonly ProductTreeLeaf[],
  after: readonly ProductTreeLeaf[],
  movedId: string
): ProductTreeLeaf[] {
  const was = before.find((l) => l.id === movedId);
  return after.map((l) => {
    if (l.id !== movedId || !was || was.col === l.col) return l;
    const next: ProductTreeLeaf = { ...l };
    const from = leafRing(was);
    if (from) next.wasRing = from;
    else delete next.wasRing;
    return next;
  });
}

/**
 * The cell a leaf goes to: a ring on a branch (by id or label), or the
 * tray. A named branch the tree doesn't have is refused, on a tree with no
 * branches too, so a caller never hears it went where it didn't.
 */
export function leafCell(
  game: ProductGame,
  leaf: ProductTreeLeaf | undefined,
  ring: TreeRing | null,
  branch?: string | null
): BoardCell | string {
  if (ring === null) return TRAY_CELL;
  const branches = game.branches ?? [];
  if (branch) {
    const b =
      branches.find((x) => x.id === branch) ??
      branches.find((x) => lineKey(x.label) === lineKey(branch));
    if (!b) return `There's no branch “${oneLine(branch)}” on this tree.`;
    return { col: ring, row: b.id };
  }
  if (branches.length === 0) return { col: ring, row: null };
  const row = leaf && leaf.col !== null && typeof leaf.row === "string" ? leaf.row : branches[0].id;
  return { col: ring, row };
}

/** The tree with a leaf moved (its `wasRing` stamped), or why not. */
export function moveLeaf(
  game: ProductGame,
  leafId: string,
  ring: TreeRing | null,
  branch?: string | null
): { game: ProductGame; refused?: string } {
  const leaves = game.leaves ?? [];
  const leaf = leaves.find((l) => l.id === leafId);
  if (!leaf) return { game, refused: "That leaf isn't on the tree any more." };
  const cell = leafCell(game, leaf, ring, branch);
  if (typeof cell === "string") return { game, refused: cell };
  const layout = treeLayout(game.branches ?? []);
  const move = moveCard(leaves, leafId, cell, layout);
  if (move.refused) return { game, refused: move.refused };
  if (move.cards === leaves) return { game };
  return { game: { ...game, leaves: stampMove(leaves, move.cards, leafId) } };
}

/**
 * The tree with new leaves from typed or collected lines, last in `to`
 * (the tray by default). Blank lines, lines it already holds and repeats
 * are skipped, and so is whatever passes the tree's 120 leaves. `votes`
 * maps a line (by lineKey) to the upvotes it came with from the room.
 */
export function addLeaves(
  game: ProductGame,
  texts: readonly string[],
  opts: {
    makeId?: () => string;
    ring?: TreeRing | null;
    branch?: string | null;
    votes?: ReadonlyMap<string, number>;
  } = {}
): { game: ProductGame; added: string[]; skipped: number; refused?: string } {
  const leaves = game.leaves ?? [];
  const cell = leafCell(game, undefined, opts.ring ?? null, opts.branch);
  if (typeof cell === "string") return { game, added: [], skipped: texts.length, refused: cell };
  const layout = treeLayout(game.branches ?? []);
  const result = addCards<ProductTreeLeaf>(
    leaves,
    texts.map((t) => oneLine(t)),
    opts.makeId ?? newLeafId,
    layout,
    cell
  );
  if (result.added.length === 0) {
    return {
      game,
      added: [],
      skipped: result.skipped,
      ...(result.refused
        ? {
            refused:
              result.refused === "This board is full."
                ? `A tree holds ${TOOL_LIST_MAX.productLeaves} leaves. Remove some first.`
                : result.refused,
          }
        : {}),
    };
  }
  const added = new Set(result.added);
  const cards = opts.votes
    ? result.cards.map((c) => {
        if (!added.has(c.id)) return c;
        const v = count999(opts.votes?.get(lineKey(c.text)));
        return v ? { ...c, votes: v } : c;
      })
    : result.cards;
  return { game: { ...game, leaves: cards }, added: result.added, skipped: result.skipped };
}

/** The tree with a leaf's text changed, or why not. */
export function editLeaf(
  game: ProductGame,
  leafId: string,
  text: string
): { game: ProductGame; refused?: string } {
  const value = cutLine(text, LEAF_TEXT_MAX);
  if (!value) return { game, refused: "Write the idea." };
  const leaves = game.leaves ?? [];
  if (!leaves.some((l) => l.id === leafId))
    return { game, refused: "That leaf isn't on the tree any more." };
  const twin = leaves.find((l) => l.id !== leafId && lineKey(l.text) === lineKey(value));
  if (twin) return { game, refused: "The tree has that idea already." };
  return {
    game: { ...game, leaves: leaves.map((l) => (l.id === leafId ? { ...l, text: value } : l)) },
  };
}

/** The tree without these leaves, every cell's order dense again. */
export function removeLeaves(game: ProductGame, ids: readonly string[]): ProductGame {
  const gone = new Set(ids);
  const leaves = game.leaves ?? [];
  if (!leaves.some((l) => gone.has(l.id))) return game;
  return {
    ...game,
    leaves: readLeaves(
      leaves.filter((l) => !gone.has(l.id)),
      treeLayout(game.branches ?? [])
    ),
  };
}

/** The tree with a removed leaf back where it was (as near as the board allows now), for Undo. */
export function restoreLeaf(game: ProductGame, leaf: ProductTreeLeaf): ProductGame {
  const leaves = game.leaves ?? [];
  if (leaves.some((l) => l.id === leaf.id)) return game;
  return {
    ...game,
    leaves: readLeaves(
      [
        ...leaves.map((l) =>
          sameCell(l, leaf) && l.order >= leaf.order ? { ...l, order: l.order + 1 } : l
        ),
        leaf,
      ],
      treeLayout(game.branches ?? [])
    ),
  };
}

const sameCell = (a: ProductTreeLeaf, b: ProductTreeLeaf) =>
  a.col === b.col && (a.col === null || (a.row ?? null) === (b.row ?? null));

/** Leaves in a ring, in board order (rows, then their order). */
export function leavesIn(game: ProductGame, ring: TreeRing): ProductTreeLeaf[] {
  const rows = (game.branches ?? []).map((b) => b.id);
  const rowAt = (l: ProductTreeLeaf) => {
    const i = typeof l.row === "string" ? rows.indexOf(l.row) : -1;
    return i < 0 ? 0 : i;
  };
  return (game.leaves ?? [])
    .filter((l) => l.col === ring)
    .sort((a, b) => rowAt(a) - rowAt(b) || a.order - b.order);
}

/** A leaf's branch label, or null. */
export function branchOf(
  game: ProductGame,
  leaf: Pick<ProductTreeLeaf, "row" | "col">
): string | null {
  if (leaf.col === null || typeof leaf.row !== "string") return null;
  return (game.branches ?? []).find((b) => b.id === leaf.row)?.label ?? null;
}

/* ── Design the box ───────────────────────────────────────────────── */

/** A box's sections, in our own words (the sectioned kit's format). */
export const PRODUCT_BOX_FORMAT: SectionFormat = {
  id: "product-box",
  name: "Product box",
  useWhen: "Each team designs the box their product would sell in, then pitches it to the room.",
  time: "About 30 minutes, then 2 minutes a pitch",
  lead: "name",
  sections: [
    {
      id: "name",
      label: "Product name",
      prompt: "What the product is called on the box.",
      kind: "single",
      max: 1,
      required: true,
    },
    {
      id: "tagline",
      label: "Tagline",
      prompt: "One line that makes someone pick the box up.",
      kind: "single",
      max: 1,
      required: false,
    },
    {
      id: "picture",
      label: "What's on the front",
      prompt: "The picture on the front: describe it, or sketch it on the paper box.",
      kind: "single",
      max: 1,
      required: false,
    },
    {
      id: "front",
      label: "On the front",
      prompt: "The few big reasons to buy it, readable from across the room.",
      kind: "list",
      max: 5,
      required: false,
    },
    {
      id: "back",
      label: "On the back",
      prompt: "The details: what it does, what it works with, what comes in the box.",
      kind: "list",
      max: 8,
      required: false,
    },
  ],
};

/** The box's sections by id. */
export const BOX_SECTIONS: Readonly<Record<string, SectionDef>> = Object.fromEntries(
  PRODUCT_BOX_FORMAT.sections.map((d) => [d.id, d])
);

/** The points a box holds on each side: the list sections. */
export const BOX_SIDES = ["front", "back"] as const;
export type BoxSide = (typeof BOX_SIDES)[number];

/** Each section's cap on one line's characters (the CRUD's cap is 200). */
export const BOX_SECTION_MAX: Readonly<Record<string, number>> = {
  name: 80,
  tagline: 140,
  picture: 200,
  front: TOOL_TEXT_MAX.short,
  back: TOOL_TEXT_MAX.short,
};

function readBoxSections(raw: unknown): Record<string, SectionItem[]> {
  const sections = cleanSections<SectionItem>(raw, PRODUCT_BOX_FORMAT, {
    itemMax: TOOL_TEXT_MAX.short,
    longMax: TOOL_TEXT_MAX.short,
  });
  const out: Record<string, SectionItem[]> = {};
  for (const def of PRODUCT_BOX_FORMAT.sections) {
    const ids = new Set<string>();
    const items: SectionItem[] = [];
    for (const item of sections[def.id] ?? []) {
      const text = cutLine(item.text, BOX_SECTION_MAX[def.id]);
      if (!text || ids.has(item.id)) continue;
      ids.add(item.id);
      const kept: SectionItem = { id: item.id, text };
      if (item.sentTo) kept.sentTo = item.sentTo;
      items.push(kept);
    }
    if (items.length > 0) out[def.id] = items;
  }
  return out;
}

function readBoxes(raw: unknown): ProductBox[] {
  if (!Array.isArray(raw)) return [];
  const out: ProductBox[] = [];
  const ids = new Set<string>();
  for (const b of raw) {
    if (out.length >= TOOL_LIST_MAX.productBoxes) break;
    if (!isRecord(b) || !isId(b.id) || ids.has(b.id)) continue;
    ids.add(b.id);
    out.push({
      id: b.id,
      team: cutLine(b.team, BOX_TEAM_MAX) || `Team ${out.length + 1}`,
      sections: readBoxSections(b.sections),
    });
  }
  return out;
}

/** A box's product name, or its team's when it has none yet. */
export function boxName(box: ProductBox): string {
  return box.sections.name?.[0]?.text || box.team;
}

/** Why a team name can't be used, or null. */
export function teamProblem(
  team: string,
  boxes: readonly ProductBox[],
  exceptId?: string
): string | null {
  const text = oneLine(team);
  if (!text) return "Name the team.";
  if (text.length > BOX_TEAM_MAX) return `Keep it to ${BOX_TEAM_MAX} characters.`;
  const twin = boxes.find((b) => b.id !== exceptId && lineKey(b.team) === lineKey(text));
  if (twin) return `“${twin.team}” has a box already.`;
  return null;
}

/** The game with a new, empty box for a team, or why not. */
export function addBox(
  game: ProductGame,
  team: string,
  makeId: () => string = newBoxId
): { game: ProductGame; boxId?: string; refused?: string } {
  const boxes = game.boxes ?? [];
  if (boxes.length >= TOOL_LIST_MAX.productBoxes) {
    return { game, refused: `A game holds ${TOOL_LIST_MAX.productBoxes} boxes. Remove one first.` };
  }
  const problem = teamProblem(team, boxes);
  if (problem) return { game, refused: problem };
  const id = makeId();
  return {
    game: { ...game, boxes: [...boxes, { id, team: oneLine(team), sections: {} }] },
    boxId: id,
  };
}

/** The game with a box's team renamed, or why not. */
export function renameTeam(
  game: ProductGame,
  boxId: string,
  team: string
): { game: ProductGame; refused?: string } {
  const boxes = game.boxes ?? [];
  if (!boxes.some((b) => b.id === boxId))
    return { game, refused: "That box isn't in the game any more." };
  const problem = teamProblem(team, boxes, boxId);
  if (problem) return { game, refused: problem };
  return {
    game: {
      ...game,
      boxes: boxes.map((b) => (b.id === boxId ? { ...b, team: oneLine(team) } : b)),
    },
  };
}

/** The game with one section of a box replaced (read against the format), or why not. */
export function setBoxSection(
  game: ProductGame,
  boxId: string,
  sectionId: string,
  items: readonly SectionItem[]
): { game: ProductGame; refused?: string } {
  const boxes = game.boxes ?? [];
  const box = boxes.find((b) => b.id === boxId);
  if (!box) return { game, refused: "That box isn't in the game any more." };
  const def = BOX_SECTIONS[sectionId];
  if (!def) return { game, refused: "That isn't part of a box." };
  const keep = def.kind === "list" ? def.max : 1;
  if (items.length > keep) {
    return { game, refused: `“${def.label}” holds ${plural(keep, "line")}.` };
  }
  const sections = readBoxSections({ ...box.sections, [sectionId]: items });
  return { game: { ...game, boxes: boxes.map((b) => (b.id === boxId ? { ...b, sections } : b)) } };
}

/**
 * Amr's set_box: a new box for a team (no `id`), or a box's team, name,
 * tagline and front picture changed. The points stay as they are.
 */
export function setBox(
  game: ProductGame,
  box: { id?: string; team: string; name: string; tagline?: string; picture?: string },
  makeId: () => string = newBoxId
): { game: ProductGame; boxId?: string; refused?: "full" | "not_found" | string } {
  let next = game;
  let boxId = box.id;
  if (boxId) {
    if (!(game.boxes ?? []).some((b) => b.id === boxId)) return { game, refused: "not_found" };
    const renamed = renameTeam(next, boxId, box.team);
    if (renamed.refused) return { game, refused: renamed.refused };
    next = renamed.game;
  } else {
    if ((game.boxes ?? []).length >= TOOL_LIST_MAX.productBoxes) return { game, refused: "full" };
    const added = addBox(next, box.team, makeId);
    if (added.refused || !added.boxId) return { game, refused: added.refused };
    next = added.game;
    boxId = added.boxId;
  }
  const single = (sectionId: string, text: string | undefined) => {
    if (text === undefined) return;
    const value = cutLine(text, BOX_SECTION_MAX[sectionId]);
    const cur = (next.boxes ?? []).find((b) => b.id === boxId)?.sections[sectionId]?.[0];
    const items = value ? [{ ...(cur ?? { id: newPointId() }), text: value }] : [];
    next = setBoxSection(next, boxId as string, sectionId, items).game;
  };
  single("name", box.name);
  single("tagline", box.tagline);
  single("picture", box.picture);
  return { game: next, boxId };
}

/** The game without a box. */
export function removeBox(game: ProductGame, boxId: string): ProductGame {
  const boxes = game.boxes ?? [];
  if (!boxes.some((b) => b.id === boxId)) return game;
  return { ...game, boxes: boxes.filter((b) => b.id !== boxId) };
}

/** The game with a removed box back at its place, for Undo (unless the game is full again). */
export function restoreBox(game: ProductGame, box: ProductBox, index: number): ProductGame {
  const boxes = game.boxes ?? [];
  if (boxes.some((b) => b.id === box.id) || boxes.length >= TOOL_LIST_MAX.productBoxes) return game;
  const at = Math.min(Math.max(0, index), boxes.length);
  return { ...game, boxes: [...boxes.slice(0, at), box, ...boxes.slice(at)] };
}

/** One point several boxes put on them, by its words (case and spaces ignored). */
export interface CommonPoint {
  text: string;
  boxes: { boxId: string; team: string }[];
}

/**
 * The points on more than one box (front or back), most boxes first, then
 * in the order they first show: what the teams agree people value.
 */
export function commonPoints(boxes: readonly ProductBox[]): CommonPoint[] {
  const byKey = new Map<string, CommonPoint>();
  for (const box of boxes) {
    const seen = new Set<string>();
    for (const side of BOX_SIDES) {
      for (const item of box.sections[side] ?? []) {
        const key = lineKey(item.text);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const point = byKey.get(key);
        if (point) point.boxes.push({ boxId: box.id, team: box.team });
        else
          byKey.set(key, { text: oneLine(item.text), boxes: [{ boxId: box.id, team: box.team }] });
      }
    }
  }
  return Array.from(byKey.values())
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.boxes.length > 1)
    .sort((a, b) => b.p.boxes.length - a.p.boxes.length || a.i - b.i)
    .map(({ p }) => p);
}

/** The question the box poll asks the room. */
export const BOX_POLL_QUESTION = "Which box would you buy?";

/* ── Future look-back ─────────────────────────────────────────────── */

/** The look-back's question from our template, cut to PRODUCT_QUESTION_MAX. */
export function lookBackQuestion(product: string, day: string): string {
  const name = oneLine(product) || "The product";
  const when = dayInWords(day);
  const opening = when ? `It's ${when}. ` : "";
  const rest = " has been out a while. What has it done for you?";
  const room = PRODUCT_QUESTION_MAX - opening.length - rest.length;
  const cut = name.length > room ? `${cutText(name, Math.max(1, room - 1)).trimEnd()}…` : name;
  return `${opening}${cut}${rest}`;
}

function readAnswers(raw: unknown): ProductGameItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProductGameItem[] = [];
  const ids = new Set<string>();
  for (const a of raw) {
    if (out.length >= TOOL_LIST_MAX.productAnswers) break;
    if (!isRecord(a) || !isId(a.id) || ids.has(a.id)) continue;
    const text = cutLine(a.text, PRODUCT_ANSWER_MAX);
    if (!text) continue;
    ids.add(a.id);
    const answer: ProductGameItem = { id: a.id, text };
    if (typeof a.owner === "string" && a.owner.trim())
      answer.owner = cutLine(a.owner, TOOL_TEXT_MAX.short);
    const links = cleanLinks(a.sentTo);
    if (links) answer.sentTo = links;
    const votes = count999(a.votes);
    if (votes) answer.votes = votes;
    out.push(answer);
  }
  return out;
}

/**
 * A look-back's theme. The base's `ProductGameTheme` plus where the theme
 * was sent (`sentTo`), which the page records as every hand-off source
 * does; the type and the CRUD get the field in a lead follow-up.
 */
export type LookBackTheme = ProductGameTheme & { sentTo?: HandoffLink[] };

/** Where a theme was sent. */
export const themeLinks = (t: ProductGameTheme): HandoffLink[] | undefined =>
  (t as LookBackTheme).sentTo;

function readThemes(raw: unknown, answers: readonly ProductGameItem[]): LookBackTheme[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(answers.map((a) => a.id));
  const taken = new Set<string>();
  const ids = new Set<string>();
  const out: LookBackTheme[] = [];
  for (const t of raw) {
    if (out.length >= TOOL_LIST_MAX.productThemes) break;
    if (!isRecord(t) || !isId(t.id) || ids.has(t.id)) continue;
    const answerIds: string[] = [];
    for (const id of Array.isArray(t.answerIds) ? t.answerIds : []) {
      if (answerIds.length >= TOOL_LIST_MAX.productAnswers) break;
      if (typeof id !== "string" || !known.has(id) || taken.has(id)) continue;
      taken.add(id);
      answerIds.push(id);
    }
    if (answerIds.length === 0) continue;
    ids.add(t.id);
    const theme: LookBackTheme = {
      id: t.id,
      name: cutLine(t.name, THEME_NAME_MAX) || `Theme ${out.length + 1}`,
      answerIds,
    };
    const links = cleanLinks(t.sentTo);
    if (links) theme.sentTo = links;
    out.push(theme);
  }
  return out;
}

/** The answers no theme holds, in their order. */
export function unthemed(game: ProductGame): ProductGameItem[] {
  const taken = new Set((game.themes ?? []).flatMap((t) => t.answerIds));
  return (game.answers ?? []).filter((a) => !taken.has(a.id));
}

/**
 * The look-back with new answers from typed or collected lines. Blank
 * lines, answers it already holds and repeats are skipped, and so is
 * whatever passes its 60 answers. `votes` maps a line (by lineKey) to the
 * upvotes it came with from the room.
 */
export function addAnswers(
  game: ProductGame,
  texts: readonly string[],
  opts: { makeId?: () => string; votes?: ReadonlyMap<string, number> } = {}
): { game: ProductGame; added: string[]; skipped: number; refused?: string } {
  const answers = game.answers ?? [];
  const keys = new Set(answers.map((a) => lineKey(a.text)));
  let room = TOOL_LIST_MAX.productAnswers - answers.length;
  const fresh: ProductGameItem[] = [];
  let skipped = 0;
  let full = false;
  for (const raw of texts) {
    const text = cutLine(raw, PRODUCT_ANSWER_MAX);
    const key = lineKey(text);
    if (!text || keys.has(key)) {
      skipped += 1;
      continue;
    }
    if (room <= 0) {
      skipped += 1;
      full = true;
      continue;
    }
    keys.add(key);
    room -= 1;
    const answer: ProductGameItem = { id: (opts.makeId ?? newAnswerId)(), text };
    const votes = count999(opts.votes?.get(key));
    if (votes) answer.votes = votes;
    fresh.push(answer);
  }
  if (fresh.length === 0) {
    return {
      game,
      added: [],
      skipped,
      ...(full
        ? {
            refused: `A look-back holds ${TOOL_LIST_MAX.productAnswers} answers. Remove some first.`,
          }
        : {}),
    };
  }
  return {
    game: { ...game, answers: [...answers, ...fresh] },
    added: fresh.map((a) => a.id),
    skipped,
  };
}

/** The look-back with an answer's text changed, or why not. */
export function editAnswer(
  game: ProductGame,
  id: string,
  text: string
): { game: ProductGame; refused?: string } {
  const value = cutLine(text, PRODUCT_ANSWER_MAX);
  if (!value) return { game, refused: "Write the answer." };
  const answers = game.answers ?? [];
  if (!answers.some((a) => a.id === id))
    return { game, refused: "That answer isn't here any more." };
  if (answers.some((a) => a.id !== id && lineKey(a.text) === lineKey(value))) {
    return { game, refused: "The look-back has that answer already." };
  }
  return {
    game: { ...game, answers: answers.map((a) => (a.id === id ? { ...a, text: value } : a)) },
  };
}

/** The look-back without an answer; a theme it leaves empty goes too. */
export function removeAnswer(game: ProductGame, id: string): ProductGame {
  const answers = game.answers ?? [];
  if (!answers.some((a) => a.id === id)) return game;
  const themes = (game.themes ?? [])
    .map((t) => ({ ...t, answerIds: t.answerIds.filter((x) => x !== id) }))
    .filter((t) => t.answerIds.length > 0);
  return { ...game, answers: answers.filter((a) => a.id !== id), themes };
}

/** What `removeAnswer` took away, for Undo. */
export interface RemovedAnswer {
  answer: ProductGameItem;
  index: number;
  /** The theme it was in, and that theme as it was (it may have gone with it). */
  theme?: { theme: LookBackTheme; index: number };
}

export function answerRemoval(game: ProductGame, id: string): RemovedAnswer | null {
  const answers = game.answers ?? [];
  const index = answers.findIndex((a) => a.id === id);
  if (index < 0) return null;
  const themes = (game.themes ?? []) as LookBackTheme[];
  const ti = themes.findIndex((t) => t.answerIds.includes(id));
  return {
    answer: answers[index],
    index,
    ...(ti >= 0 ? { theme: { theme: themes[ti], index: ti } } : {}),
  };
}

/** The look-back with a removed answer back, in its theme when that theme is still there or can come back. */
export function restoreAnswer(game: ProductGame, removed: RemovedAnswer): ProductGame {
  const answers = game.answers ?? [];
  if (
    answers.some((a) => a.id === removed.answer.id) ||
    answers.length >= TOOL_LIST_MAX.productAnswers
  ) {
    return game;
  }
  const at = Math.min(removed.index, answers.length);
  let themes = (game.themes ?? []) as LookBackTheme[];
  const was = removed.theme;
  if (was) {
    const live = themes.find((t) => t.id === was.theme.id);
    if (live) {
      themes = themes.map((t) =>
        t.id === live.id && !t.answerIds.includes(removed.answer.id)
          ? { ...t, answerIds: [...t.answerIds, removed.answer.id] }
          : t
      );
    } else if (themes.length < TOOL_LIST_MAX.productThemes) {
      const taken = new Set(themes.flatMap((t) => t.answerIds));
      const keep = new Set([...answers.map((a) => a.id), removed.answer.id]);
      const answerIds = was.theme.answerIds.filter((x) => keep.has(x) && !taken.has(x));
      if (answerIds.length > 0) {
        const i = Math.min(was.index, themes.length);
        themes = [...themes.slice(0, i), { ...was.theme, answerIds }, ...themes.slice(i)];
      }
    }
  }
  return {
    ...game,
    answers: [...answers.slice(0, at), removed.answer, ...answers.slice(at)],
    themes,
  };
}

/** Why a theme name can't be used, or null. */
export function themeProblem(name: string): string | null {
  const text = oneLine(name);
  if (!text) return "Name the theme.";
  if (text.length > THEME_NAME_MAX) return `Keep it to ${THEME_NAME_MAX} characters.`;
  return null;
}

/** Said when a look-back's themes are at their cap. */
export const THEMES_FULL = `A look-back holds ${TOOL_LIST_MAX.productThemes} themes. Remove one first.`;

/** Said when every answer a drafted theme names is in a theme already. */
export const THEME_ANSWERS_TAKEN = "Their answers are in a theme already.";

/**
 * The look-back with the picked answers grouped as a new theme. They leave
 * any theme they were in, and a theme left empty goes.
 */
export function groupAsTheme(
  game: ProductGame,
  name: string,
  answerIds: readonly string[],
  makeId: () => string = newThemeId
): { game: ProductGame; themeId?: string; refused?: string } {
  const problem = themeProblem(name);
  if (problem) return { game, refused: problem };
  const known = new Set((game.answers ?? []).map((a) => a.id));
  const picked = Array.from(new Set(answerIds)).filter((id) => known.has(id));
  if (picked.length === 0) return { game, refused: "Pick the answers that go in this theme." };
  const set = new Set(picked);
  const rest = (game.themes ?? [])
    .map((t) => ({ ...t, answerIds: t.answerIds.filter((x) => !set.has(x)) }))
    .filter((t) => t.answerIds.length > 0);
  if (rest.length >= TOOL_LIST_MAX.productThemes) return { game, refused: THEMES_FULL };
  const id = makeId();
  return {
    game: { ...game, themes: [...rest, { id, name: oneLine(name), answerIds: picked }] },
    themeId: id,
  };
}

/**
 * The look-back with drafted themes added (Ask Amr to group, or the
 * no-AI grouping): each takes only the answers no theme holds yet, a draft
 * left with none is skipped, and nothing passes the 8 themes. `skippedAt`
 * holds the indexes of the drafts left out, and `full` says the cap left
 * at least one of them out.
 */
export function addThemes(
  game: ProductGame,
  drafts: readonly { name: string; answerIds: readonly string[] }[],
  makeId: () => string = newThemeId
): { game: ProductGame; added: string[]; skipped: number; skippedAt: number[]; full: boolean } {
  const known = new Set((game.answers ?? []).map((a) => a.id));
  const themes = [...(game.themes ?? [])];
  const taken = new Set(themes.flatMap((t) => t.answerIds));
  const added: string[] = [];
  const skippedAt: number[] = [];
  let full = false;
  drafts.forEach((d, index) => {
    const name = cutLine(d.name, THEME_NAME_MAX);
    const answerIds = Array.from(new Set(d.answerIds)).filter(
      (id) => known.has(id) && !taken.has(id)
    );
    if (!name || answerIds.length === 0) {
      skippedAt.push(index);
      return;
    }
    if (themes.length >= TOOL_LIST_MAX.productThemes) {
      full = true;
      skippedAt.push(index);
      return;
    }
    answerIds.forEach((id) => taken.add(id));
    const id = makeId();
    themes.push({ id, name, answerIds });
    added.push(id);
  });
  return {
    game: added.length > 0 ? { ...game, themes } : game,
    added,
    skipped: skippedAt.length,
    skippedAt,
    full,
  };
}

/** The look-back with a theme renamed, or why not. */
export function renameTheme(
  game: ProductGame,
  id: string,
  name: string
): { game: ProductGame; refused?: string } {
  const problem = themeProblem(name);
  if (problem) return { game, refused: problem };
  const themes = game.themes ?? [];
  if (!themes.some((t) => t.id === id)) return { game, refused: "That theme isn't here any more." };
  return {
    game: { ...game, themes: themes.map((t) => (t.id === id ? { ...t, name: oneLine(name) } : t)) },
  };
}

/** The look-back without these themes (their answers stay, in no theme). */
export function removeThemes(game: ProductGame, ids: readonly string[]): ProductGame {
  const gone = new Set(ids);
  const themes = game.themes ?? [];
  if (!themes.some((t) => gone.has(t.id))) return game;
  return { ...game, themes: themes.filter((t) => !gone.has(t.id)) };
}

/** The look-back with removed themes back, each taking only the answers still free, for Undo. */
export function restoreThemes(
  game: ProductGame,
  removed: readonly { theme: LookBackTheme; index: number }[]
): ProductGame {
  let themes = [...((game.themes ?? []) as LookBackTheme[])];
  const known = new Set((game.answers ?? []).map((a) => a.id));
  for (const { theme, index } of removed) {
    if (themes.some((t) => t.id === theme.id) || themes.length >= TOOL_LIST_MAX.productThemes)
      continue;
    const taken = new Set(themes.flatMap((t) => t.answerIds));
    const answerIds = theme.answerIds.filter((id) => known.has(id) && !taken.has(id));
    if (answerIds.length === 0) continue;
    const at = Math.min(index, themes.length);
    themes = [...themes.slice(0, at), { ...theme, answerIds }, ...themes.slice(at)];
  }
  return { ...game, themes };
}

/** The short ids the grouping sends in place of the answers' own (a post id is at most 12 characters). */
export function clusterPostIds(answers: readonly { id: string }[]): Map<string, string> {
  return new Map(answers.map((a, i) => [`p${i + 1}`, a.id]));
}

/** Drafted themes (named by short ids) as themes of the look-back's answers: unknown ids dropped. */
export function themesFromCluster(
  themes: readonly { name: string; postIds: readonly string[] }[],
  ids: ReadonlyMap<string, string>
): { name: string; answerIds: string[] }[] {
  return themes
    .map((t) => ({
      name: cutLine(t.name, THEME_NAME_MAX),
      answerIds: Array.from(
        new Set(t.postIds.map((p) => ids.get(p)).filter((x): x is string => typeof x === "string"))
      ),
    }))
    .filter((t) => t.name && t.answerIds.length > 0);
}

/* ── A game ───────────────────────────────────────────────────────── */

/** A new game of a kind, open, with nothing in it yet (a look-back gets its question from the template). */
export function newProductGame(
  kind: ProductGameKind,
  opts: { id?: string; title: string; question?: string; date?: string; now: string }
): ProductGame {
  const title = cutLine(opts.title, PRODUCT_TITLE_MAX) || PRODUCT_GAME_NAMES[kind];
  const game: ProductGame = {
    id: opts.id ?? newProductGameId(),
    kind,
    title,
    status: "open",
    createdAt: opts.now,
    updatedAt: opts.now,
  };
  if (kind === "tree") {
    game.branches = [];
    game.leaves = [];
  } else if (kind === "box") {
    game.boxes = [];
  } else {
    const date = isCalendarDay(opts.date) ? opts.date : undefined;
    if (date) game.date = date;
    game.question =
      cutLine(opts.question, PRODUCT_QUESTION_MAX) || lookBackQuestion(title, date ?? "");
    game.answers = [];
    game.themes = [];
  }
  return game;
}

const isoOr = (v: unknown, fallback: string): string =>
  typeof v === "string" && v.trim() ? v : fallback;

/**
 * A stored or received game read for every use: an unknown kind or a
 * missing id gives null; the title is one line (the kind's name when
 * blank); only its own kind's fields are kept, each read against its caps
 * (leaves against the tree's board, boxes against the box format, a
 * theme's answers against the answers there, one theme each); the status
 * is open unless it says finished.
 */
export function readProductGame(raw: unknown): ProductGame | null {
  if (!isRecord(raw)) return null;
  const { id, kind } = raw;
  if (!isId(id) || !isKind(kind)) return null;
  const createdAt = isoOr(raw.createdAt, isoOr(raw.updatedAt, ""));
  const finished = raw.status === "finished";
  const game: ProductGame = {
    id,
    kind,
    title: cutLine(raw.title, PRODUCT_TITLE_MAX) || PRODUCT_GAME_NAMES[kind],
    status: finished ? "finished" : "open",
    createdAt,
    updatedAt: isoOr(raw.updatedAt, createdAt),
  };
  if (finished && typeof raw.finishedAt === "string" && raw.finishedAt) {
    game.finishedAt = raw.finishedAt;
  }
  if (kind === "tree") {
    const branches = readBranches(raw.branches);
    game.branches = branches;
    game.leaves = readLeaves(raw.leaves, treeLayout(branches));
  } else if (kind === "box") {
    game.boxes = readBoxes(raw.boxes);
  } else {
    const question = cutLine(raw.question, PRODUCT_QUESTION_MAX);
    if (question) game.question = question;
    if (isCalendarDay(raw.date)) game.date = raw.date;
    const answers = readAnswers(raw.answers);
    game.answers = answers;
    game.themes = readThemes(raw.themes, answers);
  }
  return game;
}

/** Every readable game, newest first (by when it was started). */
export function readProductGames(raw: unknown): ProductGame[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProductGame[] = [];
  for (const r of raw) {
    const g = readProductGame(r);
    if (!g || seen.has(g.id)) continue;
    seen.add(g.id);
    out.push(g);
  }
  return out
    .map((g, i) => ({ g, i }))
    .sort((a, b) =>
      a.g.createdAt < b.g.createdAt ? 1 : a.g.createdAt > b.g.createdAt ? -1 : a.i - b.i
    )
    .map(({ g }) => g);
}

/** The game finished (or reopened), stamped as the page and Amr do. */
export function withStatus(game: ProductGame, finished: boolean, now: string): ProductGame {
  if (finished) return { ...game, status: "finished", finishedAt: now };
  const next: ProductGame = { ...game, status: "open" };
  delete next.finishedAt;
  return next;
}

/** How many things a game holds: leaves, points on the boxes, or answers. */
export function itemCount(game: ProductGame): number {
  if (game.kind === "tree") return (game.leaves ?? []).length;
  if (game.kind === "box") {
    return (game.boxes ?? []).reduce(
      (n, b) => n + BOX_SIDES.reduce((m, side) => m + (b.sections[side]?.length ?? 0), 0),
      0
    );
  }
  return (game.answers ?? []).length;
}

/** One line about what a game holds, for its list. */
export function gameSummary(game: ProductGame): string {
  if (game.kind === "tree") {
    const leaves = game.leaves ?? [];
    const placed = leaves.filter((l) => l.col !== null && l.col !== "off").length;
    return `${plural(leaves.length, "idea")}, ${placed} on the tree`;
  }
  if (game.kind === "box") return plural((game.boxes ?? []).length, "box", "boxes");
  return `${plural((game.answers ?? []).length, "answer")}, ${plural((game.themes ?? []).length, "theme")}`;
}

/**
 * What tells each game apart in its list from another of the same kind
 * about the same product, by id, for the row's controls: "example" for the
 * example, else the day it was started, with its place in the list when
 * even that repeats. A game whose product is its own in the list gets "".
 */
export function gameTells(games: readonly ProductGame[]): Map<string, string> {
  const named = (g: ProductGame) => `${g.kind}:${lineKey(g.title)}`;
  const tally = (keys: readonly string[]) => {
    const n = new Map<string, number>();
    for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
    return n;
  };
  const byName = tally(games.map(named));
  const first = games.map((g) => {
    if ((byName.get(named(g)) ?? 0) < 2) return null;
    if (isExampleId(g.id)) return "example";
    const day = dayInWords(todayLocalISO(new Date(g.createdAt)));
    return day ? `started ${day}` : "";
  });
  const byTell = tally(games.map((g, i) => `${named(g)}|${first[i]}`));
  return new Map(
    games.map((g, i) => {
      const tell = first[i];
      if (tell === null) return [g.id, ""];
      if (tell && (byTell.get(`${named(g)}|${tell}`) ?? 0) < 2) return [g.id, tell];
      return [g.id, [tell, `number ${i + 1} in the list`].filter(Boolean).join(", ")];
    })
  );
}

/** Why a game's items can't be sent, or null. */
export function sendProblem(game: Pick<ProductGame, "id">): string | null {
  return isExampleId(game.id) ? PRODUCT_EXAMPLE_NOT_SENT : null;
}

/** The tree's leaves on `ring` with no live link on `route` (judged by the ids its targets have now). */
export function unsentLeaves(
  game: ProductGame,
  ring: TreeRing,
  route: HandoffRouteId,
  liveIds: ReadonlySet<string>
): ProductTreeLeaf[] {
  return leavesIn(game, ring).filter((l) => !linkedTo(l.sentTo, route, liveIds));
}

/** One item of a game, as Amr's list shows it. */
export interface ProductGameEntry {
  id: string;
  text: string;
  ring: TreeRing | null;
  branch: string | null;
  box: string | null;
  side: BoxSide | null;
  votes: number;
  sentTo: HandoffLink[];
}

/** Every item a game holds: a tree's leaves, the points on each box, or the look-back's answers. */
export function gameItems(game: ProductGame): ProductGameEntry[] {
  const entry = (
    over: Partial<ProductGameEntry> & Pick<ProductGameEntry, "id" | "text">
  ): ProductGameEntry => ({
    ring: null,
    branch: null,
    box: null,
    side: null,
    votes: 0,
    sentTo: [],
    ...over,
  });
  if (game.kind === "tree") {
    return (game.leaves ?? []).map((l) =>
      entry({
        id: l.id,
        text: l.text,
        ring: leafRing(l),
        branch: l.col !== null && typeof l.row === "string" ? l.row : null,
        votes: l.votes ?? 0,
        sentTo: l.sentTo ?? [],
      })
    );
  }
  if (game.kind === "box") {
    return (game.boxes ?? []).flatMap((b) =>
      BOX_SIDES.flatMap((side) =>
        (b.sections[side] ?? []).map((p) =>
          entry({ id: p.id, text: p.text, box: b.id, side, sentTo: p.sentTo ?? [] })
        )
      )
    );
  }
  return (game.answers ?? []).map((a) =>
    entry({ id: a.id, text: a.text, votes: a.votes ?? 0, sentTo: a.sentTo ?? [] })
  );
}

/* ── Markdown ─────────────────────────────────────────────────────── */

/** "18 Oct 2026" from an ISO time or a day. */
function shortDay(iso: string | undefined): string {
  const day = (iso ?? "").slice(0, 10);
  if (!isCalendarDay(day)) return "";
  const m = DAY.exec(day) as RegExpExecArray;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
  );
}

function treeMarkdown(game: ProductGame): string[] {
  const blocks: string[] = [];
  const branch = (l: ProductTreeLeaf) => {
    const b = branchOf(game, l);
    return b ? ` (${oneLine(b)})` : "";
  };
  const votes = (l: ProductTreeLeaf) => (l.votes ? ` · ${plural(l.votes, "vote")}` : "");
  for (const ring of TREE_RINGS) {
    const leaves = leavesIn(game, ring);
    if (leaves.length === 0) continue;
    blocks.push(
      `## ${TREE_RING_LABELS[ring]}: ${TREE_RING_HINTS[ring].toLowerCase()}`,
      leaves
        .map((l) => {
          const was = ring === "off" && l.wasRing ? ` · was ${TREE_RING_LABELS[l.wasRing]}` : "";
          return `- ${oneLine(l.text)}${branch(l)}${was}${votes(l)}`;
        })
        .join("\n")
    );
  }
  const tray = (game.leaves ?? []).filter((l) => l.col === null);
  if (tray.length > 0) {
    blocks.push(
      `## ${TREE_TRAY_LABEL}`,
      tray
        .sort((a, b) => a.order - b.order)
        .map((l) => `- ${oneLine(l.text)}${votes(l)}`)
        .join("\n")
    );
  }
  return blocks;
}

function boxMarkdown(game: ProductGame): string[] {
  const blocks: string[] = [];
  const boxes = game.boxes ?? [];
  const noCredit: SectionFormat = { ...PRODUCT_BOX_FORMAT, credit: undefined };
  boxes.forEach((box, i) => {
    blocks.push(`## Box ${i + 1}: ${oneLine(box.team)}`);
    const body = sectionsMarkdown(noCredit, box.sections).replace(/^## /gm, "### ");
    if (body) blocks.push(body);
  });
  const common = commonPoints(boxes);
  if (common.length > 0) {
    blocks.push(
      "## Points on more than one box",
      common
        .map((p) => `- ${p.text} (${p.boxes.map((b) => oneLine(b.team)).join(", ")})`)
        .join("\n")
    );
  }
  return blocks;
}

function lookBackMarkdown(game: ProductGame): string[] {
  const blocks: string[] = [];
  if (game.question) blocks.push(`> ${oneLine(game.question)}`);
  const byId = new Map((game.answers ?? []).map((a) => [a.id, a]));
  const line = (a: ProductGameItem) =>
    `- ${oneLine(a.text)}${a.votes ? ` · ${plural(a.votes, "vote")}` : ""}`;
  const themes = game.themes ?? [];
  if (themes.length > 0) {
    blocks.push("## Themes");
    for (const t of themes) {
      const answers = t.answerIds
        .map((id) => byId.get(id))
        .filter((a): a is ProductGameItem => Boolean(a));
      blocks.push(`### ${oneLine(t.name)}`, answers.map(line).join("\n"));
    }
  }
  const rest = unthemed(game);
  if (rest.length > 0) {
    blocks.push(themes.length > 0 ? "## Not in a theme" : "## Answers", rest.map(line).join("\n"));
  }
  return blocks;
}

/**
 * A game as Markdown: its name and product, when it was played (and the
 * look-back's day), then the tree's rings with each leaf's branch in
 * brackets, the boxes with their sections and the points on more than one
 * box, or the look-back's themes with their answers; the credit line last.
 */
export function gameToMarkdown(game: ProductGame): string {
  const head = [`# ${PRODUCT_GAME_NAMES[game.kind]}: ${oneLine(game.title)}`];
  const facts: string[] = [];
  const started = shortDay(game.createdAt);
  if (started) facts.push(`Started ${started}`);
  if (game.kind === "future" && game.date) facts.push(`looking back from ${dayInWords(game.date)}`);
  if (game.status === "finished") {
    const done = shortDay(game.finishedAt);
    facts.push(done ? `finished ${done}` : "finished");
  }
  if (facts.length > 0) head.push(`${facts.join(", ")}.`);
  const body =
    game.kind === "tree"
      ? treeMarkdown(game)
      : game.kind === "box"
        ? boxMarkdown(game)
        : lookBackMarkdown(game);
  return [...head, ...(body.length > 0 ? body : ["Nothing in it yet."]), PRODUCT_GAMES_CREDIT].join(
    "\n\n"
  );
}
