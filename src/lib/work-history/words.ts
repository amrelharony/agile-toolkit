/** What the history import says about a plan before and after it is saved. Pure. */

import { cutText } from "@/lib/utils/cut-text";
import type { HistoryPlan, PlannedSprint } from "./plan";
import { TRACKER_NAME, type HistoryRead } from "./read";

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** "a", "a and b", "a, b and c". */
export function listText(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** The new sprints a plan makes (those here already, and those with wrong dates, aren't). */
export const newSprints = (plan: Pick<HistoryPlan, "sprints">) =>
  plan.sprints.filter((s) => !s.existingId && !s.error);

/** Changed sizes named one by one; the rest are counted. */
const SIZES_NAMED = 3;
/** A title in a sentence. */
const TITLE_SHOWN = 40;
const shortTitle = (title: string) =>
  title.length > TITLE_SHOWN ? `${cutText(title, TITLE_SHOWN - 1).trimEnd()}…` : title;

/** "2 stories already here change size: A-5 from 3 to 8 points and …". "" when none does. */
function sizesText(plan: HistoryPlan): string {
  const sizes = plan.update.flatMap(({ before, points }) => {
    if (points === undefined || before.points === undefined) return [];
    const name = before.ticketKey || `“${shortTitle(before.title)}”`;
    return [`${name} from ${before.points.toLocaleString("en-GB")} to ${count(points, "point")}`];
  });
  if (sizes.length === 0) return "";
  const more = sizes.length - SIZES_NAMED;
  const named = more > 0 ? [...sizes.slice(0, SIZES_NAMED), count(more, "more", "more")] : sizes;
  return `${count(sizes.length, "story", "stories")} already here ${sizes.length === 1 ? "changes" : "change"} size: ${listText(named)}.`;
}

/** A few sentences: what comes in and what changes. */
export function planSummary(plan: HistoryPlan): string {
  const done = plan.add.filter((i) => i.state === "done").length;
  const active = plan.add.filter((i) => i.state === "active").length;
  const waiting = plan.add.filter((i) => i.state === "waiting").length;
  const adds = [
    done > 0 ? count(done, "finished item") : "",
    active > 0 ? `${active.toLocaleString("en-GB")} in progress` : "",
    waiting > 0 ? `${waiting.toLocaleString("en-GB")} not started` : "",
  ].filter(Boolean);
  const sprints = newSprints(plan).length;
  const updates = (["done", "active", "waiting", "moved", "filled"] as const)
    .map((to) => [to, plan.update.filter((u) => u.to === to).length] as const)
    .filter(([, n]) => n > 0)
    .map(([to, n]) => {
      const [one, many] = {
        done: ["finishes", "finish"],
        active: ["starts", "start"],
        waiting: ["goes back to waiting", "go back to waiting"],
        moved: ["changes sprint", "change sprint"],
        filled: ["gets the size or start day it lacked", "get the size or start day they lacked"],
      }[to];
      return `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
    });
  const out: string[] = [];
  if (adds.length > 0) {
    out.push(`Adds ${listText(adds)}${sprints > 0 ? `, in ${count(sprints, "new sprint")}` : ""}.`);
  } else if (sprints > 0) {
    out.push(`Adds ${count(sprints, "sprint")}.`);
  }
  if (updates.length > 0) out.push(`Of the stories already here, ${listText(updates)}.`);
  const sizes = sizesText(plan);
  if (sizes) out.push(sizes);
  const added = plan.sprints.filter((s) => s.change && !s.change.closes).length;
  const closed = plan.sprints.filter((s) => s.change?.closes).length;
  const changes = [
    closed > 0
      ? `${closed.toLocaleString("en-GB")} ${closed === 1 ? "is over and closes" : "are over and close"}`
      : "",
    added > 0
      ? `${added.toLocaleString("en-GB")} ${added === 1 ? "gets its" : "get their"} points added up again`
      : "",
  ].filter(Boolean);
  if (changes.length > 0) out.push(`Of the sprints already here, ${listText(changes)}.`);
  if (out.length === 0) {
    out.push(
      plan.unchanged > 0
        ? `Nothing new: ${plan.unchanged === 1 ? "the item is" : `all ${count(plan.unchanged, "item")} are`} here already.`
        : "Nothing to bring in."
    );
  } else if (plan.unchanged > 0) {
    out.push(
      `${count(plan.unchanged, "item")} already here ${plan.unchanged === 1 ? "stays" : "stay"} as ${plan.unchanged === 1 ? "it is" : "they are"}.`
    );
  }
  return out.join(" ");
}

/** What a row of the sprint list says about a sprint that is here. "" for a new one. */
export function hereText(s: PlannedSprint): string {
  if (!s.existingId) return "";
  const points = (n: number | null) => (n === null ? "no points" : count(n, "point"));
  const as = s.fileName ? `Here already: the file's ${s.fileName}.` : "Here already.";
  if (s.change?.closes) return `${as} It is over, and closes with ${points(s.change.points)}.`;
  if (s.change) return `${as} Its points go from ${s.change.was ?? 0} to ${s.change.points ?? 0}.`;
  if (s.keeps && s.status === "completed") {
    return `${as} It was closed here with ${points(s.keeps.points)}, and keeps them.`;
  }
  if (s.keeps) return `${as} It stays open until you close it.`;
  return `${as} It stays as it is.`;
}

/** Sprints that would count twice if they are ones that are here: said before they are made. */
export function overlapNote(plan: Pick<HistoryPlan, "sprints">): string {
  const twice = plan.sprints.filter((s) => s.overlaps);
  if (twice.length === 0) return "";
  const [first] = twice;
  return `${first.name} ran on the same days as ${first.overlaps?.name}, which is here already${
    twice.length > 1 ? `, and ${count(twice.length - 1, "more", "more")} like it` : ""
  }. If they are one sprint, say so in the list below, or its points count twice.`;
}

/** What the import can and can't say about cycle time. "" when nothing finishes. */
export function cycleTimeNote(plan: HistoryPlan, read: HistoryRead): string {
  if (plan.finished === 0) return "";
  if (plan.timed === plan.finished)
    return "Each finished item has a start date, so its cycle time is known.";
  const why =
    read.tracker === "jira"
      ? "Jira's export has no day work started"
      : "the file has no day work started";
  const planned = read.plannedStart
    ? ` “${read.plannedStart}” is a plan, so it isn't used as one.`
    : "";
  const again =
    "Import again while work is in progress: each item then keeps the day it started, and gets its cycle time when it's done.";
  // Without these two nothing says when open work began, however often it is imported.
  const missing = [
    read.mapping.category === undefined ? "Status Category" : "",
    read.mapping.changed === undefined ? "Status Category Changed" : "",
  ].filter(Boolean);
  const later =
    read.tracker !== "jira"
      ? ""
      : missing.length === 0
        ? again
        : `Add the ${listText(missing)} ${missing.length === 1 ? "column" : "columns"} to the export to get them. ${again.replace("Import again", "Then import again")}`;
  return plan.timed === 0
    ? `No cycle times: ${why}.${planned} ${later}`.trimEnd()
    : `${count(plan.timed, "finished item")} of ${plan.finished.toLocaleString("en-GB")} ${plan.timed === 1 ? "has" : "have"} a start date and so a cycle time. The rest count as finished only.${planned}`;
}

/** Why rows of the file stay out, one line each. */
export function leftOutLines(plan: HistoryPlan, read: HistoryRead, since: string): string[] {
  const { left } = plan;
  const lines: string[] = [];
  if (left.type > 0) lines.push(`${count(left.type, "item")} of a type that isn't ticked`);
  if (left.dropped > 0) {
    lines.push(
      `${count(left.dropped, "item")} closed without being delivered (won't do, duplicate, cancelled)`
    );
  }
  if (left.old > 0) lines.push(`${count(left.old, "item")} finished before ${since}`);
  if (left.active > 0) lines.push(`${count(left.active, "item")} in progress`);
  if (left.waiting > 0) lines.push(`${count(left.waiting, "item")} not started`);
  if (read.doneWithoutDate > 0) {
    lines.push(`${count(read.doneWithoutDate, "item")} done, with no date to say when`);
  }
  return lines;
}

/** Work from before the day asked for that comes in with the sprint it was part of. "" when there is none. */
export function earlyNote(plan: Pick<HistoryPlan, "early">, since: string): string {
  if (plan.early === 0) return "";
  return `${count(plan.early, "item")} finished before ${since} ${plan.early === 1 ? "comes" : "come"} in too, as ${plan.early === 1 ? "its" : "their"} sprint ended after it: a sprint cut in half would show half its points.`;
}

/** What one import can't hold, said beside what it does. "" when it holds it all. */
export function mostNote(plan: Pick<HistoryPlan, "left" | "add">, read: HistoryRead): string {
  const n = (x: number) => x.toLocaleString("en-GB");
  const lines: string[] = [];
  if (plan.left.overMost > 0) {
    lines.push(
      `One import takes the newest ${n(plan.add.length)}. ${count(plan.left.overMost, "older item")} ${plan.left.overMost === 1 ? "waits" : "wait"}: bring the same file in again for ${plan.left.overMost === 1 ? "it" : "them"}, or choose a shorter time.`
    );
  }
  if (read.overCap > 0) {
    lines.push(
      `Only the first ${n(read.rows)} rows were read. ${count(read.overCap, "row")} after them ${read.overCap === 1 ? "wasn't" : "weren't"}: export a shorter time.`
    );
  }
  return lines.join(" ");
}

/** Why nothing of the file can come in, when that isn't that it is all here. "" when something can. */
export function nothingReadText(read: HistoryRead): string {
  if (read.items.length > 0 || read.rows === 0) return "";
  if (read.errors.length > 0) {
    const [first] = read.errors;
    return `No row can be read. Line ${first.line}: ${first.reason}.`;
  }
  return read.doneWithoutDate > 0
    ? "Every item is done with no date to say when. Pick the column that has the day it was done."
    : "";
}

/** Smaller things about how the file was read, one line each. */
export function readingNotes(read: HistoryRead): string[] {
  const notes: string[] = [];
  if (read.sizeNotNumber > 0) {
    notes.push(
      `${count(read.sizeNotNumber, "item")} ${read.sizeNotNumber === 1 ? "has" : "have"} a size that isn't a number (“${read.sizeExample}”) and ${read.sizeNotNumber === 1 ? "comes" : "come"} in without points.`
    );
  }
  if (read.datedByCategory > 0) {
    notes.push(
      `${count(read.datedByCategory, "item")} had no Resolved date, so the day the status became Done is used.`
    );
  }
  if (read.startAfterDone > 0) {
    notes.push(
      `${count(read.startAfterDone, "item")} started after ${read.startAfterDone === 1 ? "it was" : "they were"} done, by the file: the start is left out.`
    );
  }
  return notes;
}

/** The toast after an import. */
export function savedText(
  plan: HistoryPlan,
  read: HistoryRead
): { label: string; description: string } {
  const items = plan.add.length + plan.update.length;
  const sprints = plan.sprints.filter((s) => s.change).length;
  const from = read.tracker === "other" ? "the table" : TRACKER_NAME[read.tracker];
  return {
    label:
      items > 0
        ? `Brought in ${count(items, "item")} from ${from}`
        : `Updated ${count(sprints, "sprint")} from ${from}`,
    description: planSummary(plan),
  };
}
