import type { WhiteboardObject, WhiteboardObjectKind } from "@/lib/stores/workspace-types";
import { sameStored } from "@/lib/utils/put-back";
import { voteRound } from "@/lib/whiteboard/diff-sync";
import { TIMER_CLOCK_FIELDS } from "./widget-use";

/**
 * Undo that takes back only this person's own change (use-undo-stack).
 *
 * A step holds the board as it was before an edit. Taking it back puts
 * back each object that differs from that copy now, and takes away each
 * one made since, except what a teammate has changed since the step was
 * recorded (their Touch): that stays as it is, their edit kept, and the
 * undo's note says so when the object was one the step changed ("1 kept:
 * Sam changed it"). So does what a connector of theirs joins, though this
 * person made it since. Alone, nothing is a teammate's, and the board
 * comes back as the whole copy did before: only what changed is written,
 * so only that goes out to peers, one version on.
 *
 * Pure: the hook keeps the teammates' changes as they land
 * (lib/whiteboard/remote-changes) and writes the result.
 */

/** Who changed what another tab of this browser saved: a Touch's `by`. */
export const OTHER_TAB = "other-tab";

/** A teammate's change to one object, as it landed here. */
export interface Touch {
  /** When it landed, in the order changes land here (it only grows). */
  seq: number;
  /** The teammate's id, when known. */
  by?: string;
  /** The object's version just before it (-1: it wasn't on the board). */
  beforeVersion: number;
  /**
   * A timer's clock alone (a teammate's Start, Pause, or its end), or a
   * stamp alone (lib/whiteboard/stamps): the undo carries both as they
   * are now, so this keeps nothing back (use-undo-stack's applyBoardStep).
   */
  live: boolean;
}

const META_FIELDS = new Set(["version", "updatedAt", "updatedBy"]);

/** Whether `a` and `b` say the same, leaving out `skip`'s fields. */
function sameFields(a: object, b: object, skip?: ReadonlySet<string>): boolean {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = new Set(Object.keys(ra).concat(Object.keys(rb)));
  let same = true;
  keys.forEach((k) => {
    if (!same || skip?.has(k)) return;
    const va = ra[k];
    const vb = rb[k];
    if (va === vb) return;
    if (va === undefined || vb === undefined) {
      same = false;
      return;
    }
    if (typeof va !== "object" || typeof vb !== "object") {
      same = false;
      return;
    }
    same = sameStored(va, vb);
  });
  return same;
}

const STAMPS_TOO = new Set([...Array.from(META_FIELDS), "stamps"]);

/**
 * Whether a teammate's change to `before` (now `after`) is one an undo
 * carries as it is now: a timer's clock and nothing else, or a stamp.
 */
export function isLiveChange(
  before: WhiteboardObject | undefined,
  after: WhiteboardObject | undefined
): boolean {
  if (before && after && before.stamps !== after.stamps && sameFields(before, after, STAMPS_TOO)) {
    return true;
  }
  if (before?.type !== "timer" || after?.type !== "timer") return false;
  return sameFields(before, after, new Set([...Array.from(META_FIELDS), ...TIMER_CLOCK_FIELDS]));
}

/**
 * A vote the step held (`o`) put back over the one now (`live`): never in
 * a lower round, which peers would ignore (diff-sync). Taking back a new
 * round (or a reveal, which no peer takes back within its round) starts
 * the next one with the step's ballots, which peers take from what they
 * saw (diff-sync's nextRound).
 */
export function restoredVote(o: WhiteboardObject, live: WhiteboardObject | undefined) {
  if (o.type !== "voting" || live?.type !== "voting") return o;
  const was = voteRound(o);
  const now = voteRound(live);
  if (was < now || (live.revealed && !o.revealed)) return { ...o, round: now + 1 };
  return o;
}

export interface StepRestore {
  /** The board after it, in the step's order, then what stays that the step didn't hold. */
  next: WhiteboardObject[];
  /** The objects written back. */
  written: WhiteboardObject[];
  /** The ids taken away: made since the step, by this person. */
  removed: string[];
  /** The step's objects a teammate changed since: left as they are. */
  kept: { id: string; by?: string }[];
}

/**
 * Take a step back: `target` is the board as the step holds it, `current`
 * as it is. `touches(id)` lists a teammate's changes to it since the step
 * was recorded, oldest first. `restore` makes the copy written back (the
 * timer's clock rules, a vote's round, one version on).
 */
export function restoreStep(
  target: readonly WhiteboardObject[],
  current: readonly WhiteboardObject[],
  opts: {
    touches: (id: string) => readonly Touch[];
    restore: (o: WhiteboardObject, live: WhiteboardObject | undefined) => WhiteboardObject;
  }
): StepRestore {
  const currentById = new Map(current.map((o) => [o.id, o]));
  const targetIds = new Set(target.map((o) => o.id));
  const next: WhiteboardObject[] = [];
  const written: WhiteboardObject[] = [];
  const removed: string[] = [];
  const kept: StepRestore["kept"] = [];
  // A teammate's later change keeps the object as it is. It's one of the
  // step's when it differed from the step's copy before their first
  // change: the step (or this person since) had changed it.
  const keptBy = (id: string, held: WhiteboardObject | undefined): boolean => {
    const touches = opts.touches(id);
    if (!touches.some((t) => !t.live)) return false;
    if (touches[0].beforeVersion !== (held ? held.version : -1)) {
      kept.push({ id, by: lastBy(touches) });
    }
    return true;
  };
  for (const o of target) {
    const live = currentById.get(o.id);
    if (live && live.version === o.version && sameFields(o, live)) {
      next.push(live);
      continue;
    }
    if (keptBy(o.id, o)) {
      if (live) next.push(live);
      continue;
    }
    const back = opts.restore(o, live);
    if (live && sameFields(back, live, META_FIELDS)) {
      next.push(live);
      continue;
    }
    next.push(back);
    written.push(back);
  }
  // Made since the step: this person's go, a teammate's stay.
  const made = current.filter((o) => !targetIds.has(o.id));
  const madeById = new Map(made.map((o) => [o.id, o]));
  const stays = new Set(made.filter((o) => keptBy(o.id, undefined)).map((o) => o.id));
  // A connector that stays keeps what it joins: what this person made
  // since stays too, said as kept by whoever drew the connector. Taken
  // away, the connector would be left here without its end, while every
  // peer takes it away with that end (a removal's cascade).
  const joined = next.concat(made.filter((o) => stays.has(o.id)));
  for (let i = 0; i < joined.length; i++) {
    const c = joined[i];
    if (c.type !== "connector") continue;
    for (const end of [c.fromId, c.toId]) {
      const o = madeById.get(end);
      if (!o || stays.has(end)) continue;
      stays.add(end);
      kept.push({ id: end, by: lastBy(opts.touches(c.id)) });
      joined.push(o);
    }
  }
  for (const live of made) {
    if (stays.has(live.id)) next.push(live);
    else removed.push(live.id);
  }
  return { next, written, removed, kept };
}

/** Who made the latest of a teammate's changes that keep an object back. */
function lastBy(touches: readonly Touch[]): string | undefined {
  let by: string | undefined;
  for (const t of touches) if (!t.live) by = t.by;
  return by;
}

const NOUNS: Record<WhiteboardObjectKind, [string, string]> = {
  sticky: ["sticky", "stickies"],
  rect: ["shape", "shapes"],
  ellipse: ["shape", "shapes"],
  diamond: ["shape", "shapes"],
  triangle: ["shape", "shapes"],
  line: ["line", "lines"],
  arrow: ["arrow", "arrows"],
  connector: ["connector", "connectors"],
  text: ["text box", "text boxes"],
  freehand: ["drawing", "drawings"],
  image: ["image", "images"],
  frame: ["frame", "frames"],
  embed: ["embed", "embeds"],
  card: ["card", "cards"],
  kanban: ["kanban", "kanbans"],
  timer: ["timer", "timers"],
  voting: ["vote", "votes"],
  table: ["table", "tables"],
  mindMapNode: ["mind map node", "mind map nodes"],
  diagramShape: ["diagram shape", "diagram shapes"],
};

/** "3 stickies", "a frame", "2 objects": what a step changed, by kind. */
export function countNoun(objects: readonly Pick<WhiteboardObject, "type">[]): string {
  const n = objects.length;
  const kinds = new Set(objects.map((o) => NOUNS[o.type]?.[0] ?? "object"));
  const [one, many] =
    kinds.size === 1 && objects[0]
      ? (NOUNS[objects[0].type] ?? ["object", "objects"])
      : ["object", "objects"];
  if (n === 1) return `${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`;
  return `${n} ${many}`;
}

const PLACE = new Set(["x", "y", "z", "frameId", "groupId"]);
const SIZE = new Set(["w", "h"]);
const TURN = new Set(["rotation"]);
const WORDS = new Set([
  "content",
  "text",
  "label",
  "title",
  "question",
  "description",
  "rows",
  "columns",
  "columnLabels",
  "options",
  "assignee",
  "due",
  "points",
  "status",
  "tags",
]);
const LOCK = new Set(["locked"]);

type ChangeKind = "place" | "size" | "turn" | "words" | "lock" | "use" | "style";

function changeKinds(a: WhiteboardObject, b: WhiteboardObject): Set<ChangeKind> {
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  const out = new Set<ChangeKind>();
  const keys = new Set(Object.keys(ra).concat(Object.keys(rb)));
  keys.forEach((k) => {
    if (STAMPS_TOO.has(k) || k === "createdAt" || k === "createdBy" || k === "createdByName") {
      return;
    }
    if (sameFields({ v: ra[k] }, { v: rb[k] })) return;
    if (PLACE.has(k)) out.add("place");
    else if (SIZE.has(k)) out.add("size");
    else if (TURN.has(k)) out.add("turn");
    else if (WORDS.has(k)) out.add("words");
    else if (LOCK.has(k)) out.add("lock");
    else if (TIMER_CLOCK_FIELDS.includes(k) || k === "votes" || k === "revealed" || k === "round") {
      out.add("use");
    } else out.add("style");
  });
  return out;
}

/**
 * What a step did, from the board before it (`before`) to after it
 * (`after`), for the undo's note: "moved 3 stickies", "deleted a frame",
 * "added 2 stickies", "changed 4 objects". `ids`: the step's objects.
 */
export function describeStep(
  before: readonly WhiteboardObject[],
  after: readonly WhiteboardObject[],
  ids: readonly string[]
): string {
  const was = new Map(before.map((o) => [o.id, o]));
  const now = new Map(after.map((o) => [o.id, o]));
  const added: WhiteboardObject[] = [];
  const deleted: WhiteboardObject[] = [];
  const changed: WhiteboardObject[] = [];
  const kinds = new Set<ChangeKind>();
  for (const id of ids) {
    const a = was.get(id);
    const b = now.get(id);
    if (!a && b) added.push(b);
    else if (a && !b) deleted.push(a);
    else if (a && b) {
      changed.push(b);
      changeKinds(a, b).forEach((k) => kinds.add(k));
    }
  }
  const all = [...added, ...deleted, ...changed];
  if (all.length === 0) return "the last change";
  if (added.length === all.length) return `added ${countNoun(added)}`;
  if (deleted.length === all.length) return `deleted ${countNoun(deleted)}`;
  if (changed.length === all.length) {
    const what = countNoun(changed);
    const only = (...k: ChangeKind[]) => Array.from(kinds).every((x) => k.includes(x));
    if (kinds.size === 0) return `changed ${what}`;
    if (only("place")) return `moved ${what}`;
    if (only("place", "size")) return `resized ${what}`;
    if (only("place", "turn")) return `rotated ${what}`;
    if (only("words")) return `edited ${what}`;
    if (only("style")) return `restyled ${what}`;
    if (only("lock")) {
      const locked = changed.every((o) => o.locked);
      return `${locked ? "locked" : "unlocked"} ${what}`;
    }
  }
  return `changed ${countNoun(all)}`;
}

/**
 * The undo note's word on what a teammate's later change kept: "1 kept: Sam
 * changed it", "2 kept: Sam and Ana changed them", "3 kept: teammates
 * changed them". `nameOf` names a teammate's id (null when it can't).
 */
export function keptNote(
  kept: readonly { by?: string }[],
  nameOf: (id: string) => string | null
): string | null {
  if (kept.length === 0) return null;
  return `${kept.length} kept: ${keptWho(kept, nameOf)} changed ${kept.length === 1 ? "it" : "them"}`;
}

/** Whose later changes kept them: "Sam", "Sam and Ana", "a teammate", "teammates", "another tab". */
export function keptWho(
  kept: readonly { by?: string }[],
  nameOf: (id: string) => string | null
): string {
  const ids = Array.from(new Set(kept.map((k) => k.by ?? "")));
  const named = ids.map((id) => (id === OTHER_TAB ? "another tab" : id ? nameOf(id) : null));
  if (ids.length === 1) return named[0] ?? "a teammate";
  if (ids.length === 2 && named[0] && named[1]) return `${named[0]} and ${named[1]}`;
  return "teammates";
}
