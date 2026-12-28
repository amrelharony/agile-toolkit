/**
 * What a person owns across the workspace, and carrying it over when they
 * are renamed or leave the team.
 *
 * Owners are typed names in every tool, so a rename or a removal on the Team
 * page changed none of their work: a renamed person's board walk came up
 * empty, and a leaver's stories stayed with someone who had gone. One list
 * of places here finds the items, counts them by tool and rewrites the name,
 * so the count the page shows and what it then changes can't disagree.
 *
 * A rename goes through everything here, closed items too: it is the same
 * person. Leaving moves open work only; what someone finished stays theirs.
 * An item that lives on as a copy elsewhere is renamed but not counted, or
 * one action carried through three retros would read as three; only when
 * nothing else is left are the copies counted, as closed.
 *
 * Not here, and the page says so: Canvas cards, past standup updates, and
 * names typed in the lists some tools keep outside the workspace (PI
 * Planning, Premortem, 1:1 notes). Pure.
 */

import type { RetroCard, Workspace } from "@/lib/stores/workspace-types";
import { edgeStatus } from "@/lib/dependencies/edges";
import { isResolved } from "@/lib/impediments/model";
import { isActionDone, targetDoneIn } from "@/lib/retro/actions";
import { currentQuarterIndex, quarterIndex } from "@/lib/roadmap/quarters";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { nameKey } from "./names";

/** Whose items: the ones under this name, and with an `id` the ones that point at it too. */
export interface Person {
  name: string;
  id?: string;
}

/** Whether an item is open; "copied" when the live one is a later copy, or in the tool it went to. */
type State = boolean | "copied";

/** One item with room for an owner. */
interface Spot {
  /** The same item each time the workspace is read. */
  key: string;
  owner: string;
  open: State;
  place: PlaceWords;
}

/** The name to write, "" to clear it, or undefined to leave the item alone. */
type Rewrite = (spot: Spot) => string | undefined;

interface PlaceWords {
  toolId: string;
  one: string;
  many: string;
}

interface Place extends PlaceWords {
  walk: (ws: Workspace, rewrite: Rewrite) => Partial<Workspace>;
}

type Lists = {
  [K in keyof Workspace]-?: NonNullable<Workspace[K]> extends readonly { id: string }[] ? K : never;
}[keyof Workspace];
type Row<K extends Lists> = NonNullable<Workspace[K]> extends readonly (infer R)[] ? R : never;

/** Rewrites the owners in one list; the list itself comes back when nothing changed. */
type Sweep = <T extends { id: string }>(
  list: readonly T[] | undefined,
  open: (item: T) => State,
  at?: {
    field?: "owner" | "assignee";
    /** Where in the document the list sits, when it has more than one. */
    under?: string | number;
    /** What the field holds when nobody has the item; left out, the field goes. */
    none?: "";
  }
) => T[] | undefined;

function sweeper(words: PlaceWords, at: string, rewrite: Rewrite): Sweep {
  return (list, open, { field = "owner", under, none } = {}) => {
    if (!Array.isArray(list)) return undefined;
    let changed = false;
    const next = list.map((item) => {
      if (!item || typeof item.id !== "string" || isExampleId(item.id)) return item;
      const fields = item as Record<string, unknown>;
      const owner = typeof fields[field] === "string" ? (fields[field] as string) : "";
      const to = rewrite({
        key: [at, under, item.id].join("/"),
        owner,
        open: open(item),
        place: words,
      });
      if (to === undefined || to === owner) return item;
      changed = true;
      const row: Record<string, unknown> = { ...item, [field]: to };
      if (to === "" && none === undefined) delete row[field];
      return row as typeof item;
    });
    return changed ? next : (list as (typeof list)[number][]);
  };
}

/** A place whose rows are the items themselves. */
function rows<K extends Lists>(
  collection: K,
  words: PlaceWords,
  open: (row: Row<K>) => boolean
): Place {
  return {
    ...words,
    walk: (ws, rewrite) => {
      const list = ws[collection] as Row<K>[] | undefined;
      const next = sweeper(words, collection, rewrite)(list as never, open as never);
      return next && next !== (list as unknown) ? { [collection]: next } : {};
    },
  };
}

/** A place whose items sit inside documents: `inside` returns the document's changed lists. */
function inside<K extends Lists>(
  collection: K,
  words: PlaceWords,
  lists: (doc: Row<K>, sweep: Sweep, ws: Workspace) => Partial<Row<K>>
): Place {
  return {
    ...words,
    walk: (ws, rewrite) => {
      const docs = ws[collection] as (Row<K> & { id: string })[] | undefined;
      if (!Array.isArray(docs)) return {};
      let changed = false;
      const next = docs.map((doc) => {
        if (!doc || isExampleId(doc.id)) return doc;
        const patch = lists(doc, sweeper(words, `${collection}/${doc.id}`, rewrite), ws);
        const fresh = Object.entries(patch).filter(
          ([k, v]) => v !== undefined && v !== (doc as Record<string, unknown>)[k]
        );
        if (fresh.length === 0) return doc;
        changed = true;
        return { ...doc, ...Object.fromEntries(fresh) };
      });
      return changed ? { [collection]: next } : {};
    },
  };
}

/** Sections of lines ("commitments": [...]), swept together. */
function sections<T extends { id: string }>(
  all: Record<string, T[]> | undefined,
  sweep: Sweep,
  open: (item: T) => State
): Record<string, T[]> | undefined {
  if (!all) return undefined;
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(all).map(([k, list]) => {
      const swept = sweep(list, open, { under: k }) ?? list;
      if (swept !== list) changed = true;
      return [k, swept];
    })
  );
  return changed ? next : all;
}

const words = (toolId: string, one: string, many = `${one}s`): PlaceWords => ({
  toolId,
  one,
  many,
});

/** Ownership with no end: whoever has a runbook or a metric has it until someone else does. */
const ongoing = () => true;

/** Every place, in the order the page lists them: the work the team meets daily first. */
const PLACES: readonly Place[] = [
  rows("stories", words("sprint", "story", "stories"), (s) => s.status !== "done"),
  inside("kanbanBoards", words("kanban", "card"), (b, sweep) => ({
    cards: sweep(b.cards, (c) => c.column !== "done", { field: "assignee" }),
  })),
  rows("impediments", words("impediments", "impediment"), (i) => !isResolved(i)),
  inside("retroBoards", words("retro-actions", "action"), (b, sweep, ws) => {
    const done = targetDoneIn(ws);
    const carried = carriedOn(ws);
    const isAction = new Set(b.cards.filter((c) => c.isActionItem).map((c) => c.id));
    const swept = sweep(
      b.cards.filter((c) => isAction.has(c.id)),
      (c) => (carried.has(c.id) ? "copied" : !isActionDone(c, done)),
      { field: "assignee", none: "" }
    );
    const byId = new Map((swept ?? []).map((c) => [c.id, c]));
    const cards = b.cards.map((c) => byId.get(c.id) ?? c);
    return { cards: cards.some((c, i) => c !== b.cards[i]) ? cards : b.cards };
  }),
  rows("risks", words("risk-register", "risk"), (r) => r.status !== "closed"),
  inside("dependencyMaps", words("dependency-map", "dependency", "dependencies"), (m, sweep) => ({
    edges: sweep(m.edges, (e) => edgeStatus(e) !== "resolved"),
  })),
  rows("okrs", words("okrs", "objective"), (o) => {
    const quarter = quarterIndex(o.quarter);
    return quarter === 0 || quarter >= currentQuarterIndex();
  }),
  inside("epicRoadmaps", words("epic-roadmap", "epic"), (m, sweep) => ({
    epics: sweep(m.epics, (e) => e.progress < 100),
  })),
  rows(
    "improvements",
    words("improve", "improvement"),
    (i) => i.status !== "closed" && i.status !== "dropped"
  ),
  inside("improvements", words("improve", "step"), (i, sweep) => ({
    steps: sweep(
      i.steps,
      (s) =>
        i.status !== "closed" &&
        i.status !== "dropped" &&
        s.status !== "done" &&
        s.status !== "dropped"
    ),
  })),
  inside("meetingNotes", words("notes-to-actions", "item"), (n, sweep) => ({
    items: sweep(n.items, (i) => (i.status === "sent" ? "copied" : i.status === "open")),
  })),
  inside("exampleMaps", words("example-mapping", "question"), (m, sweep) => ({
    questions: sweep(m.questions, (q) => q.status === "open"),
  })),
  inside("postMortemLogs", words("post-mortem", "action"), (log, sweep) => {
    const postmortems = log.postmortems.map((p) => {
      const actions = sweep(p.actions, (a) => a.status !== "done", { under: p.id });
      return actions && actions !== p.actions ? { ...p, actions } : p;
    });
    return {
      postmortems: postmortems.some((p, i) => p !== log.postmortems[i])
        ? postmortems
        : log.postmortems,
    };
  }),
  inside("designSprints", words("design-sprint", "task"), (d, sweep) => {
    if (!d.sprint) return {};
    const { sprint } = d;
    const days = sprint.days.map((day) => {
      const tasks = sweep(day.tasks, (t) => !t.done && !sprint.completedAt, { under: day.day });
      return tasks && tasks !== day.tasks ? { ...day, tasks } : day;
    });
    return days.some((day, i) => day !== sprint.days[i]) ? { sprint: { ...sprint, days } } : {};
  }),
  // A session's owner is its convener, who has run it once the day is past.
  inside("openSpaceEvents", words("open-space", "session"), (e, sweep) => {
    const ahead = e.status === "open" && !(e.date && e.date < todayLocalISO());
    return { sessions: sweep(e.sessions, () => ahead, { under: "sessions" }) };
  }),
  inside("openSpaceEvents", words("open-space", "action"), (e, sweep) => {
    const sessions = e.sessions.map((s) => {
      const actions = sweep(s.actions, (a) => (a.sentTo?.length ? "copied" : true), {
        under: s.id,
      });
      return actions && actions !== s.actions ? { ...s, actions } : s;
    });
    return { sessions: sessions.some((s, i) => s !== e.sessions[i]) ? sessions : e.sessions };
  }),
  inside("reteamings", words("reteaming", "checklist line"), (r, sweep) => ({
    checklist: sweep(r.checklist, (c) => !c.done && r.status !== "dropped"),
  })),
  inside("workshopRuns", words("liberating-structures", "line"), (r, sweep) => ({
    sections: sections(r.sections, sweep, (i) =>
      i.sentTo?.length ? "copied" : r.status === "open"
    ),
  })),
  // A kickoff is a record of who was there and what they said: a rename goes
  // through it, but nobody's part in it is handed on.
  inside("kickoffs", words("kickoff", "line"), (k, sweep) => ({
    sections: sections(k.sections, sweep, () => false),
  })),
  // One collection behind two tools.
  inside("strategyMaps", words("strategy-tree", "part"), (m, sweep) =>
    m.format === "impact-map" ? {} : { nodes: sweep(m.nodes, (n) => n.status !== "dropped") }
  ),
  inside("strategyMaps", words("impact-map", "part"), (m, sweep) =>
    m.format === "impact-map" ? { nodes: sweep(m.nodes, ongoing) } : {}
  ),
  rows("productMetrics", words("product-metrics", "metric"), ongoing),
  inside("adkarDocs", words("adkar", "initiative"), (d, sweep) => ({
    initiatives: sweep(d.initiatives, ongoing),
  })),
  rows("featureFlags", words("feature-flag-tracker", "flag"), (f) => f.status !== "retired"),
  inside("flakyTestBoards", words("flaky-tests", "test"), (b, sweep) => ({
    tests: sweep(b.tests, (t) => t.status !== "fixed"),
  })),
  inside(
    "vulnBurndowns",
    words("vuln-burndown", "vulnerability", "vulnerabilities"),
    (b, sweep) => ({
      vulns: sweep(b.vulns, (v) => v.status === "open" || v.status === "in_progress"),
    })
  ),
  inside("controlMaps", words("control-map", "control"), (m, sweep) => ({
    controls: sweep(m.controls, ongoing),
  })),
  inside("runbookScorers", words("runbook-scorer", "runbook"), (r, sweep) => ({
    runbooks: sweep(r.runbooks, ongoing),
  })),
  rows("vectorCollections", words("vector-store-inventory", "collection"), ongoing),
];

/** Retro actions with a copy on a later board: the copy is the live one. */
function carriedOn(ws: Workspace): Set<string> {
  const out = new Set<string>();
  for (const b of ws.retroBoards ?? []) {
    for (const c of b.cards as readonly RetroCard[]) if (c.carriedFrom) out.add(c.carriedFrom);
  }
  return out;
}

/** Runs `rewrite` over every place; only the collections it changed come back. */
function walk(ws: Workspace, rewrite: Rewrite): Partial<Workspace> {
  let now = ws;
  const patch: Partial<Workspace> = {};
  for (const place of PLACES) {
    // Two places can share a collection (an improvement and its steps), so each reads the last one's.
    const change = place.walk(now, rewrite);
    now = { ...now, ...change };
    Object.assign(patch, change);
  }
  return patch;
}

/** What someone owns, by tool. */
export interface OwnedWork {
  open: number;
  /** Done, dropped, or in a record of something that is over. */
  closed: number;
  /** Only the tools with something of theirs. */
  tools: (PlaceWords & { open: number; closed: number })[];
}

const isTheirs = (owner: string, { id, name }: Person): boolean =>
  owner !== "" && (owner === id || (nameKey(name) !== "" && nameKey(owner) === nameKey(name)));

/** The items under `person`'s name, open and closed, counted by tool. */
export function ownedWork(ws: Workspace, person: Person): OwnedWork {
  const work = countWork(ws, person, false);
  return work.tools.length > 0 ? work : countWork(ws, person, true);
}

function countWork(ws: Workspace, person: Person, copies: boolean): OwnedWork {
  const tools = new Map<PlaceWords, OwnedWork["tools"][number]>();
  walk(ws, ({ owner, open, place }) => {
    if ((open === "copied" && !copies) || !isTheirs(owner, person)) return undefined;
    const row = tools.get(place) ?? { ...place, open: 0, closed: 0 };
    if (open === true) row.open++;
    else row.closed++;
    tools.set(place, row);
    return undefined;
  });
  const list = Array.from(tools.values());
  return {
    open: list.reduce((n, t) => n + t.open, 0),
    closed: list.reduce((n, t) => n + t.closed, 0),
    tools: list,
  };
}

/** Where someone's open work goes when they leave. */
export type Handover = { to: "stay" } | { to: "nobody" } | { to: "person"; name: string };

/** What a rewrite changed, item by item, so Undo puts back exactly that. */
export type OwnerMoves = ReadonlyMap<string, { from: string; to: string }>;

export interface OwnerChange {
  /** The collections that changed, to write in one go. */
  patch: Partial<Workspace>;
  moves: OwnerMoves;
}

function change(ws: Workspace, person: Person, to: (spot: Spot) => string): OwnerChange {
  const moves = new Map<string, { from: string; to: string }>();
  const patch = walk(ws, (spot) => {
    const { key, owner } = spot;
    if (!isTheirs(owner, person)) return undefined;
    const next = to(spot);
    if (next === owner) return undefined;
    moves.set(key, { from: owner, to: next });
    return next;
  });
  return { patch, moves };
}

/** Everything under the name `from`, closed items and copies too, under `to`. */
export function renameOwner(ws: Workspace, from: string, to: string): OwnerChange {
  return change(ws, { name: from }, () => to.trim());
}

/**
 * `person`'s open work, handed over. What stays with them, and all that is
 * closed, is left as it is, but for an item that points at their roster
 * id: it takes their name, or it would point at nobody once they're gone.
 */
export function handOver(
  ws: Workspace,
  person: Person & { id: string },
  handover: Handover
): OwnerChange {
  return change(ws, person, ({ owner, open }) => {
    if (open === true && handover.to === "nobody") return "";
    if (open === true && handover.to === "person") return handover.name.trim();
    return owner === person.id ? person.name : owner;
  });
}

/** The owners as they were before `moves`, except where someone has changed one since. */
export function undoOwners(ws: Workspace, moves: OwnerMoves): Partial<Workspace> {
  return walk(ws, ({ key, owner }) => {
    const move = moves.get(key);
    return move && move.to === owner ? move.from : undefined;
  });
}
