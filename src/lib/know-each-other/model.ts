/**
 * Know Each Other's people: one `KnowProfile` row per person, holding their
 * user manual, personal map, game facts and Johari windows. Removing a
 * person is one delete.
 *
 * `readKnowProfiles` is the one reader. The page, the next-step rule, every
 * verb and the `?person=` lookup go through it, because the store takes
 * rows as they come (an import, a sync, an old row): it drops what it
 * can't read and never renames anything, so reading twice gives the same
 * row. Manual answers and map items are read by the sectioned kit's
 * `cleanSections`, against a format built from the person's own heads.
 *
 * Also the page's and the verbs' shared rules: who can be added, what each
 * person has filled in, who has left the team, and the writes that answer
 * a prompt or fill a branch. Pure and server-safe: no store, no React.
 */

import {
  ENTITY_ROW_MAX_BYTES,
  KNOW_JOHARI_MIN,
  KNOW_MAX,
  KNOW_WORD_SET_IDS,
  type HandoffLink,
  type KnowFact,
  type KnowHead,
  type KnowPart,
  type KnowPeers,
  type KnowProfile,
  type KnowWindow,
  type KnowWordSetId,
  type SectionItem,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import {
  SECTION_ID_PATTERN,
  SECTION_ITEM_ID_MAX,
  cleanSections,
  type SectionDef,
  type SectionFormat,
} from "@/lib/sectioned/model";
import { cleanName } from "@/lib/realtime/sanitize";
import { nameKey } from "@/lib/team/names";
import { isExampleId } from "@/lib/utils/example-id";
import type { Validation } from "@/lib/utils/form";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { cleanLine } from "./state";
import type { KnowPromptLine } from "./prompts";
import { plural, wordSet } from "./words";

/** A stamp a row lacks reads as this. */
export const KNOW_EPOCH = "1970-01-01T00:00:00.000Z";

/** Why a write can't go: the row would pass the entity cap (it can't at the caps, but a guard costs nothing). */
export const KNOW_TOO_BIG =
  "These entries are too big to save. Shorten or remove some lines. Nothing was saved.";

/** Why a write can't go: the person was removed meanwhile. */
export const KNOW_GONE = "Their entries were removed, so nothing was saved.";

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/** A full ISO time that is a real moment. */
export function isIsoTime(v: unknown): v is string {
  return typeof v === "string" && ISO_RE.test(v) && Number.isFinite(Date.parse(v));
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/* ── Reading ──────────────────────────────────────────────────────── */

/** Heads with an id of the kit's shape and a label (cut to 40) that isn't blank; the first of a repeated id; at most `max`. */
function readHeads(raw: unknown, max: number): KnowHead[] {
  if (!Array.isArray(raw)) return [];
  const out: KnowHead[] = [];
  const ids = new Set<string>();
  for (const h of raw) {
    if (out.length >= max) break;
    if (!isRecord(h)) continue;
    const id = typeof h.id === "string" ? h.id : "";
    const label = cleanLine(h.label, KNOW_MAX.promptLabel);
    if (!SECTION_ID_PATTERN.test(id) || !label || ids.has(id)) continue;
    ids.add(id);
    out.push({ id, label });
  }
  return out;
}

/** A runtime format whose sections are the person's heads, for `cleanSections`. */
function headFormat(heads: readonly KnowHead[], kind: "long" | "list", max: number): SectionFormat {
  return {
    id: "know",
    name: "Know Each Other",
    useWhen: "One person's entries.",
    lead: heads[0]?.id ?? "know",
    sections: heads.map(
      (h): SectionDef => ({ id: h.id, label: h.label, prompt: h.label, kind, max, required: false })
    ),
  };
}

/** The item as the tool keeps it: its id, text and, when present, its owner and links. */
function keepItem(item: SectionItem): SectionItem {
  return {
    id: item.id,
    text: item.text,
    ...(item.owner ? { owner: item.owner } : {}),
    ...(item.sentTo ? { sentTo: item.sentTo } : {}),
  };
}

/** Items under each head, read by the kit, with no item id used twice in the profile. */
function readItems(
  raw: unknown,
  heads: readonly KnowHead[],
  kind: "long" | "list",
  max: number,
  textMax: number,
  seen: Set<string>
): Record<string, SectionItem[]> {
  const read = cleanSections(raw, headFormat(heads, kind, max), {
    itemMax: textMax,
    longMax: textMax,
  });
  const out: Record<string, SectionItem[]> = {};
  for (const h of heads) {
    const items = Object.prototype.hasOwnProperty.call(read, h.id) ? read[h.id] : undefined;
    if (!items) continue;
    out[h.id] = items.filter((i) => !seen.has(i.id) && (seen.add(i.id), true)).map(keepItem);
  }
  return out;
}

/** Facts: one list of up to 3, each at most 120, keeping `playedAt` only when it is an ISO time. */
function readFacts(raw: unknown, seen: Set<string>): KnowFact[] {
  const read = cleanSections<KnowFact>(
    { facts: raw },
    headFormat([{ id: "facts", label: "Facts" }], "list", KNOW_MAX.facts),
    { itemMax: KNOW_MAX.fact, longMax: KNOW_MAX.fact }
  );
  return (read.facts ?? [])
    .filter((f) => !seen.has(f.id) && (seen.add(f.id), true))
    .map((f) => {
      const kept: KnowFact = keepItem(f);
      if (isIsoTime(f.playedAt)) kept.playedAt = f.playedAt;
      return kept;
    });
}

function readPeers(raw: unknown, setId: KnowWordSetId): KnowPeers | undefined {
  if (!isRecord(raw)) return undefined;
  const { counts, people, how, at } = raw;
  if (
    typeof people !== "number" ||
    !Number.isInteger(people) ||
    people < KNOW_JOHARI_MIN ||
    people > KNOW_MAX.people ||
    (how !== "pass" && how !== "paper") ||
    !isIsoTime(at) ||
    !isRecord(counts)
  ) {
    return undefined;
  }
  const words = new Set(wordSet(setId).words.map((w) => w.id));
  const out: Record<string, number> = {};
  for (const [word, n] of Object.entries(counts)) {
    if (!words.has(word)) return undefined;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > people) return undefined;
    out[word] = n;
  }
  return { counts: out, people, how, at };
}

function readWindows(raw: unknown): KnowWindow[] {
  if (!Array.isArray(raw)) return [];
  const out: KnowWindow[] = [];
  for (const w of raw) {
    if (!isRecord(w)) continue;
    const setId = w.setId;
    if (!(KNOW_WORD_SET_IDS as readonly unknown[]).includes(setId)) continue;
    if (out.some((x) => x.setId === setId)) continue;
    const id = setId as KnowWordSetId;
    const words = new Set(wordSet(id).words.map((x) => x.id));
    const self = Array.isArray(w.self)
      ? Array.from(
          new Set(w.self.filter((s): s is string => typeof s === "string" && words.has(s)))
        )
      : [];
    const peers = readPeers(w.peers, id);
    if (self.length === 0 && !peers) continue;
    out.push({
      setId: id,
      ...(self.length > 0 ? { self: self.slice(0, KNOW_MAX.picks) } : {}),
      ...(peers ? { peers } : {}),
    });
  }
  return out;
}

/**
 * One stored row read clean, or null when it has no string id (1 to 64
 * characters) or no name once cleaned (one line, at most 80, no hidden
 * characters). Unknown keys go. Heads keep their ids or go with their
 * items, never renamed: at most 10 manual and 8 map heads. Items are read
 * by the kit (manual answers one per head, at most 280; map items 6 a
 * branch, at most 60; facts 3, at most 120, with `playedAt` only when it is
 * an ISO time), an item id used twice in the profile kept the first time.
 * One window per word set, with own words from that set (at most 4) and the
 * others' totals only when every count is sound. Stamps are kept when ISO;
 * a missing one reads as 1970.
 */
export function readKnowProfile(raw: unknown): KnowProfile | null {
  if (!isRecord(raw)) return null;
  const id = raw.id;
  if (typeof id !== "string" || !id || id.length > SECTION_ITEM_ID_MAX) return null;
  const name = cleanName(raw.name, KNOW_MAX.name);
  if (!name) return null;
  const seen = new Set<string>();
  const out: KnowProfile = { id, name, createdAt: KNOW_EPOCH, updatedAt: KNOW_EPOCH };
  const memberId = raw.memberId;
  if (typeof memberId === "string" && memberId && memberId.length <= 64) out.memberId = memberId;
  if (isRecord(raw.manual)) {
    const heads = readHeads(raw.manual.heads, KNOW_MAX.prompts);
    if (heads.length > 0) {
      out.manual = {
        heads,
        answers: readItems(raw.manual.answers, heads, "long", 1, KNOW_MAX.answer, seen),
      };
    }
  }
  if (isRecord(raw.map)) {
    const heads = readHeads(raw.map.heads, KNOW_MAX.branches);
    if (heads.length > 0) {
      out.map = {
        heads,
        items: readItems(
          raw.map.items,
          heads,
          "list",
          KNOW_MAX.branchItems,
          KNOW_MAX.mapItem,
          seen
        ),
      };
    }
  }
  const facts = readFacts(raw.facts, seen);
  if (facts.length > 0) out.facts = facts;
  const windows = readWindows(raw.windows);
  if (windows.length > 0) out.windows = windows;
  if (isIsoTime(raw.repliedAt)) out.repliedAt = raw.repliedAt;
  if (isIsoTime(raw.createdAt)) out.createdAt = raw.createdAt;
  if (isIsoTime(raw.updatedAt)) out.updatedAt = raw.updatedAt;
  return out;
}

/** Every stored row read clean, in store order: the first of a repeated id, at most 50. */
export function readKnowProfiles(raw: unknown): KnowProfile[] {
  if (!Array.isArray(raw)) return [];
  const out: KnowProfile[] = [];
  const ids = new Set<string>();
  for (const r of raw) {
    if (out.length >= KNOW_MAX.profiles) break;
    const p = readKnowProfile(r);
    if (!p || ids.has(p.id)) continue;
    ids.add(p.id);
    out.push(p);
  }
  return out;
}

/** One person by id, read clean; null when they aren't there. */
export function findKnowProfile(raw: unknown, id: string): KnowProfile | null {
  return readKnowProfiles(raw).find((p) => p.id === id) ?? null;
}

/** Whether a row fits a synced entity row. */
export function fitsKnowRow(p: KnowProfile): boolean {
  return jsonBytes(p) <= ENTITY_ROW_MAX_BYTES;
}

/* ── People ───────────────────────────────────────────────────────── */

/** Real roster members: the Team page's people, examples left out. */
export function realMembers(members: readonly TeamMember[] | undefined): TeamMember[] {
  return (members ?? []).filter((m) => m && typeof m.name === "string" && !isExampleId(m.id));
}

export interface PersonDraft {
  name: string;
}

export interface PersonValues {
  /** The roster's spelling when the name is on it. */
  name: string;
  memberId?: string;
}

/** Why a person can't be added: the page says the sentence, Amr's verb the code. */
export type PersonCheck =
  | { ok: true; values: PersonValues }
  | { ok: false; code: "blank" | "hidden" | "exists" | "full"; text: string };

/**
 * Check a person to add: a name (required, one line, at most 80, no hidden
 * characters) that nobody here has yet (case and spaces ignored; example
 * rows don't count), with room for one more (50 at most). A name on the
 * Team page (examples left out) takes the roster's spelling and its id.
 */
export function checkPerson(
  typedName: string,
  profiles: readonly KnowProfile[],
  members: readonly TeamMember[] | undefined
): PersonCheck {
  const typed = typedName.replace(/\s+/g, " ").trim();
  if (!typed) return { ok: false, code: "blank", text: "Enter a name." };
  const name = cleanName(typed, KNOW_MAX.name);
  if (!name) {
    return { ok: false, code: "hidden", text: "Take out the hidden characters in this name." };
  }
  const member = realMembers(members).find((m) => nameKey(m.name) === nameKey(name));
  const shown = member ? (cleanName(member.name, KNOW_MAX.name) ?? name) : name;
  const there = profiles.find((p) => !isExampleId(p.id) && nameKey(p.name) === nameKey(shown));
  if (there) {
    return { ok: false, code: "exists", text: `${there.name} already has entries here.` };
  }
  if (profiles.length >= KNOW_MAX.profiles) {
    return {
      ok: false,
      code: "full",
      text: `There are ${KNOW_MAX.profiles} people here, the most it holds. Remove someone first.`,
    };
  }
  return { ok: true, values: { name: shown, ...(member ? { memberId: member.id } : {}) } };
}

/** `checkPerson` as the add form's validation. */
export function validatePerson(
  draft: PersonDraft,
  profiles: readonly KnowProfile[],
  members: readonly TeamMember[] | undefined
): Validation<PersonValues, "name"> {
  const r = checkPerson(draft.name, profiles, members);
  return r.ok ? r : { ok: false, errors: { name: r.text } };
}

/** A new person's row, stamped `now`. */
export function newKnowProfile(values: PersonValues, id: string, now: string): KnowProfile {
  return {
    id,
    name: values.name,
    ...(values.memberId ? { memberId: values.memberId } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A person's name in a control's name: "Maya (example)" for an example row,
 * as the pickers show it, so a real Maya added beside the example's (the
 * add check lets her in) never shares a button's name with her.
 */
export function controlName(p: KnowProfile): string {
  return isExampleId(p.id) ? `${p.name} (example)` : p.name;
}

/**
 * Names as lists of people show them (answers side by side, things in
 * common), by row id: an example row reads "Maya (example)" only when a
 * real row has the same name, so an example on its own reads plainly.
 */
export function listedNames(profiles: readonly KnowProfile[]): Map<string, string> {
  const real = new Set(profiles.filter((p) => !isExampleId(p.id)).map((p) => nameKey(p.name)));
  return new Map(
    profiles.map((p) => [
      p.id,
      isExampleId(p.id) && real.has(nameKey(p.name)) ? controlName(p) : p.name,
    ])
  );
}

/** Whether a person is on the Team page: by their member id, or else by name (examples left out). */
export function isOnTeam(p: KnowProfile, members: readonly TeamMember[] | undefined): boolean {
  const real = realMembers(members);
  if (p.memberId && real.some((m) => m.id === p.memberId)) return true;
  return real.some((m) => nameKey(m.name) === nameKey(p.name));
}

/**
 * People who left: a real person whose member id is no longer on a roster
 * that isn't empty, and who isn't on it by name either (someone removed
 * from the Team page and added again gets a new id), so nobody reads both
 * "On the team" and "No longer on the Team page". With nobody on the Team
 * page, nobody has left.
 */
export function peopleWhoLeft(
  profiles: readonly KnowProfile[],
  members: readonly TeamMember[] | undefined
): KnowProfile[] {
  const real = realMembers(members);
  if (real.length === 0) return [];
  const ids = new Set(real.map((m) => m.id));
  return profiles.filter(
    (p) => !isExampleId(p.id) && p.memberId && !ids.has(p.memberId) && !isOnTeam(p, real)
  );
}

/** Roster members (examples left out) with no entries here yet, by member id or name. */
export function notStarted(
  profiles: readonly KnowProfile[],
  members: readonly TeamMember[] | undefined
): TeamMember[] {
  const real = profiles.filter((p) => !isExampleId(p.id));
  return realMembers(members).filter(
    (m) => !real.some((p) => p.memberId === m.id || nameKey(p.name) === nameKey(m.name))
  );
}

/* ── What each person has filled in ───────────────────────────────── */

const hasText = (items: readonly SectionItem[] | undefined) =>
  (items ?? []).some((i) => i.text.trim().length > 0);

/** A head's items in a manual or a map. */
export function headItems(p: KnowProfile, part: "manual" | "map", headId: string): SectionItem[] {
  const record = part === "manual" ? p.manual?.answers : p.map?.items;
  if (!record || !Object.prototype.hasOwnProperty.call(record, headId)) return [];
  return record[headId] ?? [];
}

/** How many of the current prompts the person answered, of how many there are. */
export function manualProgress(
  p: KnowProfile,
  prompts: readonly KnowPromptLine[]
): { answered: number; of: number } {
  const answered = prompts.filter((q) => hasText(headItems(p, "manual", q.id))).length;
  return { answered, of: prompts.length };
}

/** Branches with at least one item, and how many items. */
export function mapProgress(p: KnowProfile): { branches: number; items: number } {
  let branches = 0;
  let items = 0;
  for (const h of p.map?.heads ?? []) {
    const n = headItems(p, "map", h.id).filter((i) => i.text.trim()).length;
    if (n > 0) branches++;
    items += n;
  }
  return { branches, items };
}

/** Game facts, and how many were in a game already. */
export function factProgress(p: KnowProfile): { count: number; played: number } {
  const facts = p.facts ?? [];
  return { count: facts.length, played: facts.filter((f) => f.playedAt).length };
}

/** A part's size, for history: answers with words, map items, facts or windows. */
export function partSize(p: KnowProfile, part: KnowPart): number {
  switch (part) {
    case "manual":
      return Object.values(p.manual?.answers ?? {}).filter((items) => hasText(items)).length;
    case "map":
      return mapProgress(p).items;
    case "facts":
      return (p.facts ?? []).length;
    case "words":
      return (p.windows ?? []).length;
  }
}

/** Which parts hold anything, for history (booleans only). */
export function partsHeld(p: KnowProfile): Record<KnowPart, boolean> {
  return {
    manual: Object.values(p.manual?.answers ?? {}).some((items) => hasText(items)),
    map: mapProgress(p).items > 0,
    facts: (p.facts ?? []).length > 0,
    words: (p.windows ?? []).length > 0,
  };
}

/**
 * What a person has filled in, as one line: "6 of 8 answers · 3 branches ·
 * 2 facts · Johari: With other people". Facts are a count only, never their
 * text. "Nothing filled in yet." when there is nothing.
 */
export function profileLine(p: KnowProfile, prompts: readonly KnowPromptLine[]): string {
  const parts: string[] = [];
  const manual = manualProgress(p, prompts);
  if (manual.answered > 0) parts.push(`${manual.answered} of ${plural(manual.of, "answer")}`);
  const map = mapProgress(p);
  if (map.branches > 0) parts.push(plural(map.branches, "branch", "branches"));
  const facts = factProgress(p);
  if (facts.count > 0) parts.push(plural(facts.count, "fact"));
  const windows = p.windows ?? [];
  if (windows.length > 0) {
    parts.push(`Johari: ${windows.map((w) => wordSet(w.setId).name).join(", ")}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Nothing filled in yet.";
}

/* ── Writing ──────────────────────────────────────────────────────── */

export type KnowWrite = { ok: true; profile: KnowProfile } | { ok: false; problem: string };

const headMax = (part: "manual" | "map") =>
  part === "manual" ? KNOW_MAX.prompts : KNOW_MAX.branches;

/** The most one head holds: a manual prompt's one answer, or a branch's 6 things. */
const itemMax = (part: "manual" | "map") => (part === "manual" ? 1 : KNOW_MAX.branchItems);

/**
 * Why a head's list can't be written: it holds more than its cap. In
 * practice only a delete's Undo gets here, after a newer line took the
 * room (the card never adds past the cap), so the sentence says how to
 * bring the old line back; nothing is cut.
 */
export function headFullText(part: "manual" | "map"): string {
  return part === "manual"
    ? "This prompt already has an answer. Clear it first to bring this one back."
    : `This branch is full (${KNOW_MAX.branchItems}). Delete a line to bring this one back.`;
}

/**
 * The person with one head's items replaced (a manual's one answer, or a
 * map branch's items), the head written when it's new (its label copied, so
 * the row reads alone). More items than the head holds (1 answer, 6 things
 * a branch) are refused, never cut, so no line is lost. A new head needs
 * room: heads with nothing under them make way first; when every head
 * holds something, it's refused.
 */
export function withHeadItems(
  p: KnowProfile,
  part: "manual" | "map",
  head: KnowHead,
  items: readonly SectionItem[],
  now: string
): KnowWrite {
  if (items.length > itemMax(part)) return { ok: false, problem: headFullText(part) };
  const doc = part === "manual" ? p.manual : p.map;
  let heads = doc?.heads ?? [];
  const record = { ...((part === "manual" ? p.manual?.answers : p.map?.items) ?? {}) };
  if (!heads.some((h) => h.id === head.id)) {
    if (heads.length >= headMax(part)) {
      const empty = heads.filter((h) => !hasText(record[h.id]));
      if (empty.length === 0) {
        return {
          ok: false,
          problem:
            part === "manual"
              ? `This manual holds answers to ${KNOW_MAX.prompts} prompts. Clear an answer from an earlier prompt first.`
              : `This map has ${KNOW_MAX.branches} branches. Remove one to start another.`,
        };
      }
      const drop = new Set(empty.slice(0, heads.length - headMax(part) + 1).map((h) => h.id));
      heads = heads.filter((h) => !drop.has(h.id));
      for (const id of Array.from(drop)) delete record[id];
    }
    heads = [...heads, { id: head.id, label: head.label }];
  }
  record[head.id] = items.map((i) => ({ ...i }));
  const next: KnowProfile =
    part === "manual"
      ? { ...p, manual: { heads, answers: record }, updatedAt: now }
      : { ...p, map: { heads, items: record }, updatedAt: now };
  return { ok: true, profile: next };
}

/** The person with a map branch renamed (written as a head if it wasn't one). */
export function withBranchLabel(
  p: KnowProfile,
  head: KnowHead,
  label: string,
  now: string
): KnowWrite {
  const clean = cleanLine(label, KNOW_MAX.promptLabel);
  if (!clean) return { ok: false, problem: "Give the branch a name." };
  const heads = p.map?.heads ?? [];
  if (heads.some((h) => h.id === head.id)) {
    return {
      ok: true,
      profile: {
        ...p,
        map: {
          heads: heads.map((h) => (h.id === head.id ? { ...h, label: clean } : h)),
          items: { ...(p.map?.items ?? {}) },
        },
        updatedAt: now,
      },
    };
  }
  return withHeadItems(p, "map", { id: head.id, label: clean }, [], now);
}

/** The person without a map branch and its items. */
export function withoutBranch(p: KnowProfile, headId: string, now: string): KnowProfile {
  if (!p.map) return p;
  const items = { ...p.map.items };
  delete items[headId];
  const heads = p.map.heads.filter((h) => h.id !== headId);
  const next: KnowProfile = { ...p, updatedAt: now };
  if (heads.length > 0) next.map = { heads, items };
  else delete next.map;
  return next;
}

/**
 * The person with one item's hand-off links changed (a send, or its Undo).
 * Not stamped: where a line was sent isn't a change to the person's words.
 * Null when the item isn't there any more.
 */
export function withItemLinks(
  p: KnowProfile,
  part: "manual" | "map",
  headId: string,
  itemId: string,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): KnowProfile | null {
  const items = headItems(p, part, headId);
  const at = items.findIndex((i) => i.id === itemId);
  if (at < 0) return null;
  const links = update(items[at].sentTo);
  const item: SectionItem = { ...items[at] };
  if (links.length > 0) item.sentTo = links;
  else delete item.sentTo;
  const next = items.map((x, i) => (i === at ? item : x));
  return part === "manual"
    ? {
        ...p,
        manual: { heads: p.manual?.heads ?? [], answers: { ...p.manual?.answers, [headId]: next } },
      }
    : { ...p, map: { heads: p.map?.heads ?? [], items: { ...p.map?.items, [headId]: next } } };
}

/** A word set's window for the person, if they have one. */
export function windowOf(p: KnowProfile, setId: KnowWordSetId): KnowWindow | undefined {
  return (p.windows ?? []).find((w) => w.setId === setId);
}
