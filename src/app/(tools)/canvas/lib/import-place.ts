/**
 * Where an import lands on a board (components/import-modal), and what one
 * run again does with what it made the last time.
 */

import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardKanbanFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { IMPORT_PART_TOOL, riskSlots } from "@/lib/whiteboard/cross-tool-import";
import { MAX_TAGS_PER_OBJ } from "@/lib/whiteboard/object-validator";
import { noteText } from "@/lib/whiteboard/search";
import { placeTemplate, templateBounds } from "@/lib/whiteboard/templates";
import { mergeEntries, relayoutEntries, stackEntries, withEntries } from "./kanban-layout";
import { livePlacement } from "./live-boards";
import { overlaps } from "./next-sticky";

const isPart = (o: WhiteboardObject) => o.sourceRef?.tool === IMPORT_PART_TOOL;

/** Whether `o`'s centre stands in `box`. */
function inBox(o: WhiteboardObject, box: Rect): boolean {
  const x = o.x + o.w / 2;
  const y = o.y + o.h / 2;
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
}

/** The Jira kanban's own name, which counts what came in. */
const JIRA_LABEL = /^Jira import \(\d+\)$/;

/**
 * `parts` as an import drew them before parts were marked as an import's:
 * still at the one spot they all went to (a kanban is known by its name).
 * None unless all are there with nothing drawn over them: two such imports
 * lie on each other, and the next goes beside them instead.
 */
function unmarkedParts(
  parts: readonly WhiteboardObject[],
  onBoard: readonly WhiteboardObject[]
): (WhiteboardObject | undefined)[] {
  const boxes = onBoard.filter((o) => ["frame", "kanban", "rect"].includes(o.type));
  const was = parts.map((part) =>
    boxes
      .filter((o) => !o.sourceRef && o.type === part.type)
      .filter((o) =>
        o.type === "kanban"
          ? JIRA_LABEL.test(o.label)
          : o.x === part.x && o.y === part.y && o.w === part.w
      )
      .pop()
  );
  const clear = was.every((o) => o && !boxes.some((b) => b.type !== o.type && overlaps(b, o)));
  return clear ? was : [];
}

/** A lane, a cell or a kanban `was` from the last import, with room for what `part` holds now. */
function reusedPart(part: WhiteboardObject, was: WhiteboardObject): WhiteboardObject {
  const next = { ...was, h: Math.max(was.h, part.h), version: was.version + 1 };
  next.updatedAt = part.updatedAt;
  next.sourceRef = part.sourceRef;
  // "Jira import (7)" counts what came in, until someone names it.
  if (next.type === "kanban" && part.type === "kanban" && JIRA_LABEL.test(next.label)) {
    next.label = part.label;
  }
  return next;
}

/**
 * A note or card `was` brought up to `now`. What the import doesn't say
 * stays as people left it: tags, stamps, dots, a lock. So does a note
 * that still says the item's words, in bold or with lines under them.
 */
function broughtUp(was: WhiteboardObject, now: WhiteboardObject): WhiteboardObject {
  const said = Object.entries(now).filter(([, value]) => value !== undefined);
  const next = {
    ...was,
    ...Object.fromEntries(said),
    frameId: now.frameId,
    createdAt: was.createdAt,
    version: was.version + 1,
  } as WhiteboardObject;
  if (was.tags || now.tags) {
    const tags = new Set([...(now.tags ?? []), ...(was.tags ?? [])]);
    next.tags = Array.from(tags).slice(0, MAX_TAGS_PER_OBJ);
  }
  if (was.type === "sticky" && next.type === "sticky") {
    const words = noteText(next.content);
    if (`${noteText(was.content)}\n`.startsWith(`${words}\n`)) next.content = was.content;
  }
  return next;
}

/** Words people wrote: what an import's notes mustn't cover. */
const hasWords = (o: WhiteboardObject) =>
  o.type === "sticky" || o.type === "card" || o.type === "text";

/** What a lane leaves between two notes, and under the last. */
const LANE_GAP = 20;

/**
 * `notes` as laid out in the reused lane or cell `part`, off `others` that
 * stand there (top to bottom): a note someone wrote in it, or one left by a
 * story or a risk that has been deleted. Down the lane past them, or in the
 * cell beside them. One that is where it goes already keeps what's on it.
 */
function clearOf(
  notes: readonly WhiteboardObject[],
  others: readonly WhiteboardObject[],
  part: WhiteboardObject,
  byId: ReadonlyMap<string, WhiteboardObject>
): WhiteboardObject[] {
  const stays = (o: WhiteboardObject) => {
    const was = byId.get(o.id);
    return !!was && (["x", "y", "w", "h"] as const).every((k) => Math.abs(was[k] - o[k]) < 0.5);
  };
  if (part.type === "frame") {
    let down = 0;
    return notes.map((note) => {
      let y = note.y + down;
      if (!stays({ ...note, y })) {
        for (const o of others) if (overlaps(o, { ...note, y })) y = o.y + o.h + LANE_GAP;
      }
      down = y - note.y;
      return { ...note, y };
    });
  }
  if (notes.every(stays)) return [...notes];
  const slots = riskSlots(notes.length + others.length).map((s) => ({
    ...s,
    x: s.x + part.x,
    y: s.y + part.y,
  }));
  const isTaken = (slot: Rect) => others.some((o) => overlaps(o, slot));
  const order = [...slots.filter((s) => !isTaken(s)), ...slots.filter(isTaken).reverse()];
  return notes.map((note, i) => ({ ...note, ...order[i] }));
}

/**
 * `seeded`, as an importer laid it out, where it goes on the board
 * `onBoard`, and the box it covers there. The first time it lands beside
 * everything else, as a template does. Run again, it fills the lanes, the
 * matrix or the kanban the last import made where they stand now, and an
 * OKR tree stays where its first note is, so nothing is stacked twice.
 * Cards in a kanban are stacked as a drop there stacks them.
 */
export function placeImport(
  seeded: readonly WhiteboardObject[],
  onBoard: readonly WhiteboardObject[]
): { objects: WhiteboardObject[]; bounds: Rect | null } {
  const byId = new Map(onBoard.map((o) => [o.id, o]));
  const zBase = onBoard.reduce((top, o) => Math.max(top, o.z), 0);
  // What the last import left, by the seeded object it stands for (of two
  // copies the later one, as the importers pick its notes).
  const nameOf = (part: WhiteboardObject) => `${part.type}:${part.sourceRef?.entityId}`;
  const made = new Map(onBoard.filter(isPart).map((o) => [nameOf(o), o]));
  const parts = seeded.filter(isPart);
  const last = new Map<string, WhiteboardObject>();
  const unmarked = unmarkedParts(parts, onBoard);
  parts.forEach((part, i) => {
    const was = made.get(nameOf(part)) ?? unmarked[i];
    if (was) last.set(part.id, was);
  });
  if (parts.length === 0) {
    const first = seeded.find((o) => byId.has(o.id));
    if (first) last.set(first.id, byId.get(first.id)!);
  }
  const anchors = seeded.filter((o) => last.has(o.id));

  let placed: WhiteboardObject[];
  if (anchors.length === 0) {
    placed = placeTemplate(seeded, livePlacement(onBoard)).objects;
  } else {
    placed = seeded.map((o) => {
      const was = last.get(o.id);
      if (was && isPart(o)) return reusedPart(o, was);
      if (o.type === "connector") return o;
      const near = anchors.find((a) => isPart(a) && inBox(o, a)) ?? anchors[0];
      const to = last.get(near.id)!;
      return { ...o, x: o.x + to.x - near.x, y: o.y + to.y - near.y };
    });
    const ours = new Set(seeded.map((o) => o.id));
    const others = onBoard.filter((o) => hasWords(o) && !ours.has(o.id)).sort((a, b) => a.y - b.y);
    seeded.forEach((part, i) => {
      if (!isPart(part) || part.type === "kanban") return;
      const at = placed[i];
      // Under a lane's foot too, where its notes go once it's full.
      const room = at.type === "frame" ? { ...at, h: Infinity } : at;
      const there = others.filter((o) => inBox(o, room));
      if (there.length === 0) return;
      const mine = seeded.flatMap((o, j) => (!isPart(o) && inBox(o, part) ? [j] : []));
      const notes = clearOf(
        mine.map((j) => placed[j]),
        there,
        at,
        byId
      );
      mine.forEach((j, n) => (placed[j] = notes[n]));
      const foot = Math.max(...notes.map((o) => o.y + o.h + LANE_GAP));
      if (at.type === "frame") placed[i] = { ...at, h: Math.max(at.h, foot - at.y) };
    });
    // Its columns may have been moved, widened or taken away since.
    seeded.forEach((before, i) => {
      const after = placed[i];
      if (before.type !== "kanban" || after.type !== "kanban") return;
      const cards = seeded.filter((o) => o.type === "card");
      placed = withEntries(placed, relayoutEntries(before, after, [after, ...cards]));
    });
  }

  const linked = new Set(
    onBoard.flatMap((o) => (o.type === "connector" ? [`${o.fromId}>${o.toId}`] : []))
  );
  const objects = placed
    .filter((o) => o.type !== "connector" || !linked.has(`${o.fromId}>${o.toId}`))
    .map((o) => {
      if (isPart(o) && byId.has(o.id)) return o;
      const was = byId.get(o.id);
      const raised = { ...o, z: o.z + zBase };
      return was ? broughtUp(was, raised) : raised;
    });
  return { objects: stacked(objects, onBoard), bounds: templateBounds(objects) };
}

/** `objects` with each kanban among them stacked, and the board's own cards in it that moved. */
function stacked(
  objects: WhiteboardObject[],
  onBoard: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const kanbans = objects.filter((o): o is WhiteboardKanbanFrame => o.type === "kanban");
  if (kanbans.length === 0) return objects;
  const mine = new Set(objects.map((o) => o.id));
  const others = onBoard.filter((o) => !mine.has(o.id));
  const entries = mergeEntries(...kanbans.map((k) => stackEntries(k, [...others, ...objects])));
  const moved = new Set(entries.map((e) => e.id));
  return [
    ...withEntries(objects, entries),
    ...withEntries(
      others.filter((o) => moved.has(o.id)),
      entries
    ).map((o) => ({ ...o, version: o.version + 1, updatedAt: kanbans[0].updatedAt })),
  ];
}
