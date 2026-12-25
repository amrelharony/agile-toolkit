/**
 * Workshop runs (P3.8 a2): one run of a format with a group, and what each
 * of its sections collected. The page, Amr's run verbs and the next steps
 * read every stored row through `readWorkshopRun`, and write through the
 * helpers here, so they agree on what a run holds.
 *
 * A run is a sectioned document (lib/sectioned) in its structure's capture
 * format (./capture). Its lines may carry marks: votes (0–999), a strength
 * (1–5), How-Now-Wow's colour and its three vote counts, effort and impact
 * (1–5), and the id of the line they answer (`covers`).
 *
 * Pure and server-safe: no store, no React, no zod.
 */

import { nanoid } from "nanoid";
import {
  cleanSections,
  hasPlaceholder,
  isBlankItem,
  roomLeft,
  sectionGaps,
} from "@/lib/sectioned/model";
import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_TEXT_MAX,
  WORKSHOP_COLOURS,
  WORKSHOP_INVITE_MAX,
  WORKSHOP_ITEM_MAX,
  type HandoffLink,
  type WorkshopColour,
  type WorkshopRun,
  type WorkshopRunItem,
} from "@/lib/stores/workspace-types";
import { plural } from "@/lib/charts/chart-text";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { lsStructure } from "./catalog";
import {
  FORCE_FIELD_ID,
  captureFormat,
  captureSection,
  hasMark,
  type LsCaptureFormat,
  type LsCaptureSectionDef,
  type LsMark,
} from "./capture";
import { isRunDay, newestFirst, oneLine, readRunHead } from "./run-head";

export { oneLine } from "./run-head";

/** Said when a write would make the row too big to save. */
export const RUN_TOO_BIG =
  "This run is too big to save. Shorten or remove some lines. Nothing was saved.";
/** Why an example run's lines aren't sent. */
export const RUN_EXAMPLE_NO_SEND = "Example runs can't be sent.";
/** Why a line still holding a [placeholder] isn't sent. */
export const RUN_PLACEHOLDER_NO_SEND = "Fill in the [brackets] first.";

/** How many people a run can say were there. */
export const RUN_PEOPLE_MIN = 2;
export const RUN_PEOPLE_MAX = 10_000;
/** A line's votes, and How-Now-Wow's colour counts. */
export const RUN_VOTES_MAX = 999;
/** Strength, effort and impact run from 1 to 5. */
export const RUN_SCALE_MAX = 5;
/** A strength from this up is strong (Force Field flags a strong force nothing weakens). */
export const STRONG_FROM = 4;
/** Effort or impact from this up counts as high, where the effort and impact grid divides. */
export const HIGH_FROM = 4;

/** A new run's id, as the CRUD mints them. */
export const newRunId = (): string => `wsrun_${nanoid(8)}`;
/** A new line's id: it is also its option's id in a live vote round. */
export const newRunItemId = (): string => nanoid(10);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A whole number in [min, max], else undefined. */
function whole(v: unknown, min: number, max: number): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
}

const isColour = (v: unknown): v is WorkshopColour =>
  (WORKSHOP_COLOURS as readonly unknown[]).includes(v);

/** A line as its section allows it: its own marks only, each on its scale. */
function cleanItem(def: LsCaptureSectionDef, raw: WorkshopRunItem): WorkshopRunItem {
  const item: WorkshopRunItem = { id: raw.id, text: raw.text };
  if (def.owner && typeof raw.owner === "string" && raw.owner.trim()) item.owner = raw.owner;
  if (raw.sentTo) item.sentTo = raw.sentTo;
  if (hasMark(def, "votes")) {
    const votes = whole(raw.votes, 0, RUN_VOTES_MAX);
    if (votes !== undefined) item.votes = votes;
  }
  if (hasMark(def, "strength")) {
    const strength = whole(raw.strength, 1, RUN_SCALE_MAX);
    if (strength !== undefined) item.strength = strength;
  }
  if (hasMark(def, "colour")) {
    if (isColour(raw.colour)) item.colour = raw.colour;
    const cv = raw.colourVotes as unknown;
    if (
      Array.isArray(cv) &&
      cv.length === 3 &&
      cv.every((n) => whole(n, 0, RUN_VOTES_MAX) !== undefined)
    ) {
      item.colourVotes = [cv[0], cv[1], cv[2]] as [number, number, number];
    }
  }
  if (hasMark(def, "effort-impact")) {
    const effort = whole(raw.effort, 1, RUN_SCALE_MAX);
    const impact = whole(raw.impact, 1, RUN_SCALE_MAX);
    if (effort !== undefined) item.effort = effort;
    if (impact !== undefined) item.impact = impact;
  }
  if (def.covers && typeof raw.covers === "string" && raw.covers) item.covers = raw.covers;
  return item;
}

/**
 * A stored or received run, read for every use, or null when it can't be
 * one (no id, or a structure that keeps no run):
 * - the head (title, date, status, stamps) as the runs list reads it;
 * - the invitation cut to WORKSHOP_INVITE_MAX, and people kept only in 2–10,000;
 * - the sections through the kit's `cleanSections` with the run's format:
 *   unknown sections dropped, a list kept to its `max`, text cut to
 *   WORKSHOP_ITEM_MAX and owners to 200;
 * - then the run's own rules: an owner only where the section has an owner
 *   column, marks only the section's own and only on their scale,
 *   `colourVotes` only as three counts, `covers` only when it points at a
 *   line of the section it answers, each line id once in the whole run (the
 *   first), and the fixed lines (STAR's four qualities) put back when
 *   they're missing, in their order and words.
 */
export function readWorkshopRun(raw: unknown): WorkshopRun | null {
  const head = readRunHead(raw);
  const format = head ? captureFormat(head.structureId) : undefined;
  if (!head || !format || !isRecord(raw)) return null;
  const cleaned = cleanSections<WorkshopRunItem>(raw.sections, format, {
    itemMax: WORKSHOP_ITEM_MAX,
    longMax: WORKSHOP_ITEM_MAX,
  });
  const seen = new Set<string>();
  const sections: Record<string, WorkshopRunItem[]> = {};
  for (const def of format.sections) {
    const items: WorkshopRunItem[] = [];
    for (const raw of cleaned[def.id] ?? []) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      items.push(cleanItem(def, raw));
    }
    if (def.fixed) {
      // Only the fixed lines, in their order and words; a missing one comes back.
      sections[def.id] = def.fixed.map((f) => {
        const kept = items.find((i) => i.id === f.id);
        if (!kept) seen.add(f.id);
        return kept ? { ...kept, text: f.text } : { id: f.id, text: f.text };
      });
    } else if (items.length > 0 || Object.prototype.hasOwnProperty.call(cleaned, def.id)) {
      sections[def.id] = items;
    }
  }
  // A line answers only a line that is there.
  for (const def of format.sections) {
    if (!def.covers) continue;
    const answered = new Set((sections[def.covers] ?? []).map((i) => i.id));
    sections[def.id] = (sections[def.id] ?? []).map((i) => {
      if (!i.covers || answered.has(i.covers)) return i;
      const { covers: _gone, ...rest } = i;
      void _gone;
      return rest;
    });
    if (sections[def.id].length === 0 && !(def.id in cleaned)) delete sections[def.id];
  }
  const run: WorkshopRun = {
    id: head.id,
    structureId: head.structureId,
    title: head.title,
    status: head.status,
    sections,
    createdAt: head.createdAt,
    updatedAt: head.updatedAt,
  };
  if (typeof raw.invite === "string" && raw.invite.trim()) {
    run.invite = cutText(oneLine(raw.invite), WORKSHOP_INVITE_MAX);
  }
  if (head.date) run.date = head.date;
  const people = whole(raw.people, RUN_PEOPLE_MIN, RUN_PEOPLE_MAX);
  if (people !== undefined) run.people = people;
  if (head.doneAt) run.doneAt = head.doneAt;
  return run;
}

/** The stored runs, each read (`readWorkshopRun`), newest first, each id once. */
export function readWorkshopRuns(raw: unknown): WorkshopRun[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: WorkshopRun[] = [];
  for (const row of raw) {
    const run = readWorkshopRun(row);
    if (!run || seen.has(run.id)) continue;
    seen.add(run.id);
    out.push(run);
  }
  return out.sort(newestFirst);
}

/** The fields a new run starts with. */
export interface RunStart {
  title: string;
  invite?: string;
  date?: string;
  people?: number;
}

/**
 * A new open run of `structureId`, stamped `now`: its fixed lines in, the
 * rest empty. Null for a structure that keeps no run.
 */
export function blankRun(
  structureId: string,
  start: RunStart,
  now: string,
  id: string = newRunId()
): WorkshopRun | null {
  const format = captureFormat(structureId);
  const structure = lsStructure(structureId);
  if (!format || !structure) return null;
  const sections: Record<string, WorkshopRunItem[]> = {};
  for (const def of format.sections) {
    if (def.fixed) sections[def.id] = def.fixed.map((f) => ({ id: f.id, text: f.text }));
  }
  const title = cutText(oneLine(start.title), TOOL_TEXT_MAX.short) || structure.name;
  const invite = start.invite ? cutText(oneLine(start.invite), WORKSHOP_INVITE_MAX) : "";
  const people = whole(start.people, RUN_PEOPLE_MIN, RUN_PEOPLE_MAX);
  return {
    id,
    structureId,
    title,
    ...(invite ? { invite } : {}),
    ...(isRunDay(start.date) ? { date: start.date } : {}),
    ...(people !== undefined ? { people } : {}),
    sections,
    status: "open",
    createdAt: now,
    updatedAt: now,
  };
}

/** Whether a run fits one saved row. */
export const runFits = (run: WorkshopRun): boolean => jsonBytes(run) <= ENTITY_ROW_MAX_BYTES;

/**
 * Whether a write from `before` to `after` may go ahead: always when the
 * row doesn't grow, else only while it fits (a row already too big can
 * still shrink).
 */
export function writeFits(before: WorkshopRun | null, after: WorkshopRun): boolean {
  if (runFits(after)) return true;
  return before !== null && jsonBytes(after) <= jsonBytes(before);
}

/** The run's format (it has one: the reader skips a run without). */
export function formatOfRun(run: WorkshopRun): LsCaptureFormat {
  const format = captureFormat(run.structureId);
  if (!format) throw new Error(`No capture format for ${run.structureId}`);
  return format;
}

/** A section's lines. */
export function itemsOf(run: WorkshopRun, sectionId: string): WorkshopRunItem[] {
  return Object.prototype.hasOwnProperty.call(run.sections, sectionId)
    ? run.sections[sectionId]
    : [];
}

/** The run with a section's lines replaced, stamped `now`. */
export function withSectionItems(
  run: WorkshopRun,
  sectionId: string,
  items: WorkshopRunItem[],
  now: string
): WorkshopRun {
  return { ...run, sections: { ...run.sections, [sectionId]: items }, updatedAt: now };
}

/** A line and its section, by id. */
export function findItem(
  run: WorkshopRun,
  itemId: string
): { def: LsCaptureSectionDef; item: WorkshopRunItem } | null {
  const format = captureFormat(run.structureId);
  if (!format) return null;
  for (const def of format.sections) {
    const item = itemsOf(run, def.id).find((i) => i.id === itemId);
    if (item) return { def, item };
  }
  return null;
}

/**
 * The run with one line changed by `fn`, stamped `now` unless `stamp` is
 * false (where a line was sent isn't a change to its words). The same run
 * when the line isn't there.
 */
export function withItemPatch(
  run: WorkshopRun,
  itemId: string,
  fn: (item: WorkshopRunItem) => WorkshopRunItem,
  now: string,
  opts: { stamp?: boolean } = {}
): WorkshopRun {
  const found = findItem(run, itemId);
  if (!found) return run;
  const items = itemsOf(run, found.def.id).map((i) => (i.id === itemId ? fn(i) : i));
  const next = { ...run, sections: { ...run.sections, [found.def.id]: items } };
  return opts.stamp === false ? next : { ...next, updatedAt: now };
}

/** The run marked done (`now`) or open again. */
export function withStatus(
  run: WorkshopRun,
  status: WorkshopRun["status"],
  now: string
): WorkshopRun {
  if (status === "done") return { ...run, status, doneAt: now, updatedAt: now };
  const { doneAt: _was, ...rest } = run;
  void _was;
  return { ...rest, status, updatedAt: now };
}

/** How many lines the run holds, with words. */
export function runItemCount(run: WorkshopRun): number {
  let n = 0;
  for (const items of Object.values(run.sections)) n += items.filter((i) => !isBlankItem(i)).length;
  return n;
}

/* ── Marks ────────────────────────────────────────────────────────── */

/**
 * How-Now-Wow: an idea's colour from its votes, the most-voted colour. A
 * tie goes Now, then Wow, then How (our rule). Null with no votes.
 */
export function colourFromVotes(votes: readonly [number, number, number]): WorkshopColour | null {
  const [now, how, wow] = votes;
  const top = Math.max(now, how, wow);
  if (top <= 0) return null;
  if (now === top) return "now";
  if (wow === top) return "wow";
  return "how";
}

/** "Now", "How", "Wow". */
export const COLOUR_LABEL: Record<WorkshopColour, string> = { now: "Now", how: "How", wow: "Wow" };

/**
 * A line's marks as words, for the Markdown and Amr: "3 votes",
 * "strength 4/5", "Now (5 · 1 · 0)", "effort 2/5 · impact 5/5". Empty
 * when it has none.
 */
export function marksText(def: LsCaptureSectionDef, item: WorkshopRunItem): string {
  const parts: string[] = [];
  if (hasMark(def, "votes") && item.votes !== undefined) {
    parts.push(
      def.votesLabel ? `${def.votesLabel.toLowerCase()} ${item.votes}` : plural(item.votes, "vote")
    );
  }
  if (hasMark(def, "strength") && item.strength !== undefined) {
    parts.push(`strength ${item.strength}/${RUN_SCALE_MAX}`);
  }
  if (hasMark(def, "colour") && (item.colour || item.colourVotes)) {
    const name = item.colour ? COLOUR_LABEL[item.colour] : "No colour";
    parts.push(item.colourVotes ? `${name} (${item.colourVotes.join(" · ")})` : name);
  }
  if (hasMark(def, "effort-impact")) {
    const ei = [
      item.effort !== undefined ? `effort ${item.effort}/${RUN_SCALE_MAX}` : "",
      item.impact !== undefined ? `impact ${item.impact}/${RUN_SCALE_MAX}` : "",
    ].filter(Boolean);
    if (ei.length > 0) parts.push(ei.join(" · "));
  }
  return parts.join(" · ");
}

/** The lines of `def`'s section that answer the line `itemId`. */
export function coveringItems(
  run: WorkshopRun,
  sectionId: string,
  itemId: string
): WorkshopRunItem[] {
  const format = captureFormat(run.structureId);
  const covering = format?.sections.filter((d) => d.covers === sectionId) ?? [];
  return covering.flatMap((d) => itemsOf(run, d.id).filter((i) => i.covers === itemId));
}

/** For lines that went: which lines answered each of them. */
export type AnswersOf = Map<string, readonly string[]>;

/**
 * The run with a section's lines changed by `fn`, for a delete and its Undo.
 * A line that goes takes with it the pick of every line that answers it (a
 * step's "Weakens"): `answers` remembers those, and the change that brings the
 * line back points them at it again, unless they answer another by then.
 */
export function withLinesChanged(
  run: WorkshopRun,
  sectionId: string,
  fn: (items: readonly WorkshopRunItem[]) => WorkshopRunItem[],
  answers: AnswersOf,
  now: string
): WorkshopRun {
  const was = itemsOf(run, sectionId);
  const items = fn(was);
  const had = new Set(was.map((i) => i.id));
  const has = new Set(items.map((i) => i.id));
  for (const { id } of was) {
    if (has.has(id)) continue;
    answers.set(
      id,
      coveringItems(run, sectionId, id).map((i) => i.id)
    );
  }
  let next = withSectionItems(run, sectionId, items, now);
  for (const { id } of items) {
    if (had.has(id)) continue;
    for (const by of answers.get(id) ?? []) {
      next = withItemPatch(next, by, (i) => (i.covers ? i : { ...i, covers: id }), now);
    }
  }
  return next;
}

/* ── Force Field ──────────────────────────────────────────────────── */

export interface ForceBalance {
  /** The strengths pushing for the change, added up. */
  push: number;
  /** The strengths holding it back, added up. */
  hold: number;
  /** Forces with words and no strength yet. */
  unrated: number;
}

/** Force Field's balance: each side's strengths added up, and the forces not rated yet. */
export function forceBalance(run: WorkshopRun): ForceBalance {
  const side = (id: string) => itemsOf(run, id).filter((i) => i.text.trim());
  const sum = (items: WorkshopRunItem[]) => items.reduce((n, i) => n + (i.strength ?? 0), 0);
  const push = side("push");
  const hold = side("hold");
  return {
    push: sum(push),
    hold: sum(hold),
    unrated: [...push, ...hold].filter((i) => i.strength === undefined).length,
  };
}

/** "Pushing 14 · Holding back 19". */
export const balanceText = (b: ForceBalance): string =>
  `Pushing ${b.push} · Holding back ${b.hold}`;

/** Forces holding the change back with a strength of 4 or 5 that no step weakens. */
export function strongUncovered(run: WorkshopRun): WorkshopRunItem[] {
  if (run.structureId !== FORCE_FIELD_ID) return [];
  return itemsOf(run, "hold").filter(
    (i) =>
      i.text.trim() &&
      (i.strength ?? 0) >= STRONG_FROM &&
      coveringItems(run, "hold", i.id).length === 0
  );
}

/* ── The Lightning Decision Jam's effort and impact ───────────────── */

/** The Value vs Effort Matrix's four panes, impact playing value. */
export type EffortImpactPane = "quick_wins" | "big_bets" | "fill_ins" | "time_wasters";

/** Where an idea sits by effort and impact (high from 4); null until both are set. */
export function effortImpactPane(item: WorkshopRunItem): EffortImpactPane | null {
  if (item.effort === undefined || item.impact === undefined) return null;
  const high = item.impact >= HIGH_FROM;
  const hard = item.effort >= HIGH_FROM;
  if (high) return hard ? "big_bets" : "quick_wins";
  return hard ? "time_wasters" : "fill_ins";
}

/* ── What's still open ────────────────────────────────────────────── */

export type RunGapKind =
  | "empty"
  | "placeholder"
  | "no-owner"
  | "unrated"
  | "no-colour"
  | "uncovered";

export interface RunGap {
  kind: RunGapKind;
  sectionId: string;
  itemId?: string;
  /** The gap as a sentence. */
  text: string;
}

/** A line's words for a sentence: one line, cut to `max` with "…". */
export function shortText(text: string, max = 60): string {
  const t = oneLine(text);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/**
 * What a run still lacks, in its format's order, with no AI: the kit's
 * gaps (an empty required section, a line still holding a [placeholder]),
 * then lines in an owner section with nobody on them, forces not rated,
 * STAR qualities not rated, How-Now-Wow ideas with no colour, and strong
 * forces holding the change back that no step weakens.
 */
export function runGaps(run: WorkshopRun): RunGap[] {
  const format = captureFormat(run.structureId);
  if (!format) return [];
  const out: RunGap[] = [];
  const label = (id: string) => captureSection(format, id)?.label ?? id;
  for (const g of sectionGaps(format, run.sections)) {
    if (g.kind === "empty") {
      out.push({
        kind: "empty",
        sectionId: g.sectionId,
        text: `“${label(g.sectionId)}” is empty.`,
      });
    } else {
      const item = itemsOf(run, g.sectionId).find((i) => i.id === g.itemId);
      out.push({
        kind: "placeholder",
        sectionId: g.sectionId,
        ...(g.itemId ? { itemId: g.itemId } : {}),
        text: `“${shortText(item?.text ?? "")}” still has [brackets] to fill in.`,
      });
    }
  }
  for (const def of format.sections) {
    for (const item of itemsOf(run, def.id)) {
      if (!item.text.trim()) continue;
      const words = shortText(item.text);
      if (def.owner && !item.owner?.trim()) {
        out.push({
          kind: "no-owner",
          sectionId: def.id,
          itemId: item.id,
          text: `“${words}” has no owner.`,
        });
      }
      if (hasMark(def, "strength") && item.strength === undefined) {
        out.push({
          kind: "unrated",
          sectionId: def.id,
          itemId: item.id,
          text: def.fixed ? `“${words}” isn't rated yet.` : `“${words}” has no strength yet.`,
        });
      }
      if (hasMark(def, "colour") && !item.colour) {
        out.push({
          kind: "no-colour",
          sectionId: def.id,
          itemId: item.id,
          text: `“${words}” has no colour yet.`,
        });
      }
    }
  }
  for (const item of strongUncovered(run)) {
    out.push({
      kind: "uncovered",
      sectionId: "hold",
      itemId: item.id,
      text: `Nothing we'll do weakens “${shortText(item.text)}” (strength ${item.strength}).`,
    });
  }
  return out;
}

/* ── Sending on ───────────────────────────────────────────────────── */

/** Why a line can't be sent at all, or null: an example run, or [brackets] left. */
export function sendProblem(run: WorkshopRun, item: WorkshopRunItem): string | null {
  if (isExampleId(run.id)) return RUN_EXAMPLE_NO_SEND;
  if (hasPlaceholder(item.text)) return RUN_PLACEHOLDER_NO_SEND;
  return null;
}

/** Whether a line was ever sent on `route` (a link, live or not: the page and the next steps can't tell). */
export const sentOn = (links: readonly HandoffLink[] | undefined, route: string): boolean =>
  (links ?? []).some((l) => l.route === route);

/** How many more lines `sectionId` takes (fixed sections take none). */
export function roomIn(run: WorkshopRun, def: LsCaptureSectionDef): number {
  return def.fixed ? 0 : roomLeft(def, itemsOf(run, def.id));
}

/* ── Writing lines ────────────────────────────────────────────────── */

/** Why lines couldn't go in a section (Amr's add_run_items, the room's Save round). */
export type AddRefusal = "unknown_section" | "full" | "single_filled" | "fixed";

/** A line to add: its words, and its owner where the section has an owner column. */
export interface NewRunLine {
  text: string;
  owner?: string;
}

/**
 * The run with `lines` added at the end of a section (or in place of its
 * lines, with `replace`), stamped `now`: each line cut to one line of
 * WORKSHOP_ITEM_MAX, its owner kept only where the section has an owner
 * column (cut to 200), blank lines and lines the section already holds
 * (case and spaces ignored) left out, and only as many as it has room for.
 * `added` holds the new lines' ids in order; `skipped` counts the lines with
 * words that didn't go in. A section that can't take any says why: one the
 * format doesn't have, a fixed one (STAR's qualities), or one with no room
 * (a single answer already filled says so apart).
 */
export function withAddedLines(
  run: WorkshopRun,
  sectionId: string,
  lines: readonly NewRunLine[],
  now: string,
  opts: { replace?: boolean; makeId?: () => string } = {}
): { run: WorkshopRun; added: string[]; skipped: number; refused?: AddRefusal } {
  const format = captureFormat(run.structureId);
  const def = format ? captureSection(format, sectionId) : undefined;
  const words = lines.filter((l) => oneLine(l.text));
  if (!def) return { run, added: [], skipped: words.length, refused: "unknown_section" };
  if (def.fixed) return { run, added: [], skipped: words.length, refused: "fixed" };
  const makeId = opts.makeId ?? newRunItemId;
  const current = opts.replace ? [] : itemsOf(run, def.id);
  const seen = new Set(current.map((i) => oneLine(i.text).toLowerCase()));
  let room = roomLeft(def, current);
  const fresh: WorkshopRunItem[] = [];
  let skipped = 0;
  for (const line of words) {
    const text = cutText(oneLine(line.text), WORKSHOP_ITEM_MAX);
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (room <= 0) {
      skipped++;
      continue;
    }
    room--;
    const owner = def.owner && line.owner ? cutText(oneLine(line.owner), TOOL_TEXT_MAX.short) : "";
    fresh.push({ id: makeId(), text, ...(owner ? { owner } : {}) });
  }
  if (fresh.length === 0) {
    const refused: AddRefusal | undefined =
      skipped > 0 ? (def.kind === "list" ? "full" : "single_filled") : undefined;
    return { run, added: [], skipped, ...(refused ? { refused } : {}) };
  }
  return {
    run: withSectionItems(run, def.id, [...current, ...fresh], now),
    added: fresh.map((i) => i.id),
    skipped,
  };
}

/** One line's marks to set; a field left out stays as it is, and null takes the mark off. */
export interface RunMarkPatch {
  itemId: string;
  votes?: number | null;
  strength?: number | null;
  colour?: WorkshopColour | null;
  effort?: number | null;
  impact?: number | null;
}

const MARK_FIELDS = ["votes", "strength", "colour", "effort", "impact"] as const;
type MarkField = (typeof MARK_FIELDS)[number];

/** Whether `value` fits the mark `field` (null always does: it takes the mark off). */
function markFits(field: MarkField, value: unknown): boolean {
  if (value === null) return true;
  if (field === "colour") return isColour(value);
  if (field === "votes") return whole(value, 0, RUN_VOTES_MAX) !== undefined;
  return whole(value, 1, RUN_SCALE_MAX) !== undefined;
}

/** The mark a field belongs to in a section's `marks`. */
const MARK_OF: Record<MarkField, LsMark> = {
  votes: "votes",
  strength: "strength",
  colour: "colour",
  effort: "effort-impact",
  impact: "effort-impact",
};

/**
 * The run with marks set on its lines, stamped `now` when anything
 * changed. A patch is skipped (counted in `skipped`) when its line isn't
 * there, when it names no mark, or when any field it names is a mark the
 * line's section doesn't take or a value off that mark's scale. A colour
 * set by hand keeps the room's counts beside it.
 */
export function withMarks(
  run: WorkshopRun,
  patches: readonly RunMarkPatch[],
  now: string
): { run: WorkshopRun; updated: number; skipped: number } {
  let next = run;
  let updated = 0;
  let skipped = 0;
  for (const patch of patches) {
    const found = findItem(next, patch.itemId);
    const fields = MARK_FIELDS.filter((f) => patch[f] !== undefined);
    if (
      !found ||
      fields.length === 0 ||
      fields.some((f) => !hasMark(found.def, MARK_OF[f]) || !markFits(f, patch[f]))
    ) {
      skipped++;
      continue;
    }
    next = withItemPatch(
      next,
      patch.itemId,
      (item) => {
        const out: Record<string, unknown> = { ...item };
        for (const f of fields) {
          if (patch[f] === null) delete out[f];
          else out[f] = patch[f];
        }
        return out as unknown as WorkshopRunItem;
      },
      now
    );
    updated++;
  }
  return { run: next, updated, skipped };
}

/** The Lightning Decision Jam's problems no "How might we" answers yet, most votes first. */
export function problemsToReframe(run: WorkshopRun): WorkshopRunItem[] {
  const answered = new Set(itemsOf(run, "hmw").flatMap((i) => (i.covers ? [i.covers] : [])));
  return itemsOf(run, "problems")
    .map((item, at) => ({ item, at }))
    .filter(({ item }) => Boolean(oneLine(item.text)) && !answered.has(item.id))
    .sort((a, b) => (b.item.votes ?? 0) - (a.item.votes ?? 0) || a.at - b.at)
    .map(({ item }) => item);
}

/**
 * The run with one accepted "How might we" line answering the problem
 * `problemId`, stamped `now`; or why it can't go in: the section is full,
 * the problem is gone, or the line is already there.
 */
export function withReframe(
  run: WorkshopRun,
  problemId: string,
  text: string,
  now: string,
  makeId: () => string = newRunItemId
): { run: WorkshopRun; itemId: string } | { refused: "full" | "gone" | "there" } {
  if (!itemsOf(run, "problems").some((i) => i.id === problemId)) return { refused: "gone" };
  const add = withAddedLines(run, "hmw", [{ text }], now, { makeId });
  const itemId = add.added[0];
  if (!itemId) return { refused: add.refused === undefined ? "there" : "full" };
  return {
    run: withItemPatch(add.run, itemId, (i) => ({ ...i, covers: problemId }), now),
    itemId,
  };
}
