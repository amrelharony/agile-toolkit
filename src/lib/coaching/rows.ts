/**
 * Coaching Studio's rows as they are stored: shape readers that turn a
 * stored, synced or imported row into a usable one, or drop it. Synced rows
 * skip importJSON (registerCollection writes them raw), so every reader of
 * these four collections goes through here: the page, Amr's verbs, the next
 * steps and the 1:1 panel. The page and the verbs then read a session or an
 * agreement against its format (the chain's cleanSession and cleanAgreement).
 *
 * The readers check enums, apply the caps, keep `self` as stored, drop a
 * person session's `about` and `kind` and a self session's `who` and
 * `whoMemberId`, keep `scale` only on OSKAR and `words` only on Clean
 * Language, and drop a self reading whose points don't add up to
 * COACHING_MAX.readingPoints.
 *
 * A contract module of the tools plan's phase 3 base: pure and server-safe.
 * Coaching Studio's chain owns it after the pin and may add exports, never
 * change these.
 */

import {
  AGREEMENT_PARTY_ROLES,
  COACH_MODELS,
  COACHING_AGREEMENT_STATUSES,
  COACHING_MAX,
  COACHING_SESSION_STATUSES,
  HANDOFF_ROUTE_IDS,
  PRACTICE_PUSH,
  PRACTICE_STANCES,
  STANCE_IDS,
  TAKEAWAY_KINDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CoachingAgreement,
  type CoachingAgreementParty,
  type CoachingItem,
  type CoachingSession,
  type CoachModel,
  type HandoffLink,
  type HandoffRouteId,
  type PracticePlan,
  type PracticeTakeaway,
  type StanceId,
  type StanceReading,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";

/** Each model's commitment step: where a session's next steps are (the 1:1 panel and the next steps read it). */
export const ACTION_STEPS = {
  grow: "will",
  oskar: "action",
  clean: "next",
} as const satisfies Record<CoachModel, string>;

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** A string cut to `max`, or undefined when it isn't a non-empty one. */
const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v !== "" ? cutText(v, max) : undefined;

const id = (v: unknown): string | null =>
  typeof v === "string" && v !== "" && v.length <= 64 ? v : null;

/** A YYYY-MM-DD day the calendar has. */
const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

const isInstant = (v: unknown): v is string =>
  typeof v === "string" && !Number.isNaN(Date.parse(v));

/** A row's day, or the day it was made when its own is missing or bad; null when neither reads. */
const dayOf = (raw: Row): string | null => {
  if (isDay(raw.date)) return raw.date;
  return isInstant(raw.createdAt) ? new Date(raw.createdAt).toISOString().slice(0, 10) : null;
};

const whole = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

const stamps = (raw: Row) => ({
  createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
});

const ROUTES = new Set<string>(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
function links(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRow(l) || typeof l.route !== "string" || !ROUTES.has(l.route)) continue;
    if (typeof l.targetId !== "string" || !l.targetId || typeof l.at !== "string" || !l.at) {
      continue;
    }
    byRoute.delete(l.route);
    byRoute.set(l.route, { route: l.route as HandoffRouteId, targetId: l.targetId, at: l.at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

const SECTION_KEY = /^[a-z][a-z0-9-]{0,31}$/;

/**
 * Sections by shape only: keys of a step id's form, lists of items with an
 * id and a text (cut to `textMax`), owner and links kept, `due` only as a
 * day. The format-aware reader (the chain's) applies each step's own cap.
 */
function sections(raw: unknown, textMax: number, withDue: boolean): Record<string, CoachingItem[]> {
  const out: Record<string, CoachingItem[]> = {};
  if (!isRow(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= TOOL_LIST_MAX.sections) break;
    if (!SECTION_KEY.test(key) || !Array.isArray(value)) continue;
    const items: CoachingItem[] = [];
    for (const item of value) {
      if (items.length >= TOOL_LIST_MAX.sectionItems) break;
      if (!isRow(item) || typeof item.text !== "string") continue;
      const itemId = id(item.id);
      if (!itemId) continue;
      const owner = text(item.owner, TOOL_TEXT_MAX.short);
      const sentTo = links(item.sentTo);
      items.push({
        id: itemId,
        text: cutText(item.text, textMax),
        ...(owner ? { owner } : {}),
        ...(sentTo ? { sentTo } : {}),
        ...(withDue && isDay(item.due) ? { due: item.due } : {}),
      });
    }
    out[key] = items;
  }
  return out;
}

/** The rows of a stored collection that `read` can use, in order. */
const readAll = <T>(raw: unknown, read: (row: unknown) => T | null): T[] =>
  Array.isArray(raw) ? raw.map(read).filter((r): r is T => r !== null) : [];

function readSession(raw: unknown): CoachingSession | null {
  if (!isRow(raw)) return null;
  const sessionId = id(raw.id);
  const date = dayOf(raw);
  if (!sessionId || !oneOf(COACH_MODELS, raw.model) || !date) return null;
  const model = raw.model;
  const self = raw.self === true;
  const who = self ? undefined : text(raw.who, COACHING_MAX.who);
  const whoMemberId = self ? undefined : text(raw.whoMemberId, TOOL_TEXT_MAX.short);
  const agreementId = self ? undefined : text(raw.agreementId, TOOL_TEXT_MAX.short);
  const about = self ? text(raw.about, COACHING_MAX.about) : undefined;
  const kind = self ? text(raw.kind, TOOL_TEXT_MAX.short) : undefined;
  const scaleRaw = model === "oskar" && isRow(raw.scale) ? raw.scale : null;
  const scale = scaleRaw
    ? {
        ...(whole(scaleRaw.now, 0, 10) ? { now: scaleRaw.now } : {}),
        ...(whole(scaleRaw.wanted, 0, 10) ? { wanted: scaleRaw.wanted } : {}),
      }
    : null;
  const words =
    model === "clean" && Array.isArray(raw.words)
      ? raw.words
          .filter((w): w is string => typeof w === "string" && w.trim() !== "")
          .map((w) => cutText(w, COACHING_MAX.word))
          .slice(0, COACHING_MAX.words)
      : undefined;
  const status = oneOf(COACHING_SESSION_STATUSES, raw.status) ? raw.status : "open";
  return {
    id: sessionId,
    model,
    title: text(raw.title, COACHING_MAX.title) ?? "",
    self,
    ...(who ? { who } : {}),
    ...(whoMemberId ? { whoMemberId } : {}),
    ...(agreementId ? { agreementId } : {}),
    ...(about ? { about } : {}),
    ...(kind ? { kind } : {}),
    date,
    sections: sections(raw.sections, COACHING_MAX.long, true),
    ...(scale && Object.keys(scale).length > 0 ? { scale } : {}),
    ...(words && words.length > 0 ? { words } : {}),
    status,
    ...(status === "done" && isInstant(raw.doneAt) ? { doneAt: raw.doneAt } : {}),
    ...stamps(raw),
  };
}

function readParties(raw: unknown): CoachingAgreementParty[] {
  const byRole = new Map<string, CoachingAgreementParty>();
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!isRow(p) || !oneOf(AGREEMENT_PARTY_ROLES, p.role) || byRole.has(p.role)) continue;
    const name = text(p.name, COACHING_MAX.who);
    const memberId = text(p.memberId, TOOL_TEXT_MAX.short);
    byRole.set(p.role, {
      role: p.role,
      ...(name ? { name } : {}),
      ...(memberId ? { memberId } : {}),
      ...(isInstant(p.agreedAt) ? { agreedAt: p.agreedAt } : {}),
    });
  }
  // The coach and the coachee are always there; a sponsor makes it three-way.
  return AGREEMENT_PARTY_ROLES.flatMap((role) => {
    const party = byRole.get(role);
    if (party) return [party];
    return role === "sponsor" ? [] : [{ role }];
  }).slice(0, COACHING_MAX.parties);
}

function readAgreement(raw: unknown): CoachingAgreement | null {
  if (!isRow(raw)) return null;
  const agreementId = id(raw.id);
  if (!agreementId) return null;
  const reviews = (Array.isArray(raw.reviews) ? raw.reviews : [])
    .filter((r): r is Row => isRow(r) && isInstant(r.at))
    .map((r) => {
      const note = text(r.note, COACHING_MAX.note);
      return { at: r.at as string, ...(note ? { note } : {}) };
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(-COACHING_MAX.reviews);
  const status = oneOf(COACHING_AGREEMENT_STATUSES, raw.status) ? raw.status : "draft";
  return {
    id: agreementId,
    title: text(raw.title, COACHING_MAX.title) ?? "",
    parties: readParties(raw.parties),
    sections: sections(raw.sections, COACHING_MAX.long, false),
    ...(isDay(raw.reviewOn) ? { reviewOn: raw.reviewOn } : {}),
    reviews,
    status,
    ...(isInstant(raw.agreedAt) ? { agreedAt: raw.agreedAt } : {}),
    ...(isInstant(raw.endedAt) ? { endedAt: raw.endedAt } : {}),
    ...stamps(raw),
  };
}

function readReading(raw: unknown): StanceReading | null {
  if (!isRow(raw)) return null;
  const readingId = id(raw.id);
  const date = dayOf(raw);
  if (!readingId || !date || (raw.source !== "self" && raw.source !== "team")) return null;
  const source = raw.source;
  const points: Partial<Record<StanceId, number>> = {};
  if (isRow(raw.points)) {
    for (const stance of STANCE_IDS) {
      const n = raw.points[stance];
      if (whole(n, 0, source === "self" ? COACHING_MAX.readingPoints : 9999)) points[stance] = n;
    }
  }
  const total = Object.values(points).reduce((sum, n) => sum + (n ?? 0), 0);
  if (source === "self" && total !== COACHING_MAX.readingPoints) return null;
  const note = text(raw.note, COACHING_MAX.note);
  return {
    id: readingId,
    date,
    source,
    points,
    ...(source === "team" && whole(raw.answers, 0, 9999) ? { answers: raw.answers } : {}),
    ...(note ? { note } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  };
}

function readTakeaways(raw: unknown): PracticeTakeaway[] {
  return (Array.isArray(raw) ? raw : [])
    .map((t): PracticeTakeaway | null => {
      if (!isRow(t) || !oneOf(TAKEAWAY_KINDS, t.kind)) return null;
      const takeawayId = id(t.id);
      const body = text(t.text, COACHING_MAX.takeaway);
      return takeawayId && body ? { id: takeawayId, kind: t.kind, text: body } : null;
    })
    .filter((t): t is PracticeTakeaway => t !== null)
    .slice(0, COACHING_MAX.takeaways);
}

function readPlan(raw: unknown): PracticePlan | null {
  if (!isRow(raw)) return null;
  const planId = id(raw.id);
  if (!planId) return null;
  const worry = text(raw.worry, COACHING_MAX.sceneWorry);
  return {
    id: planId,
    scene: text(raw.scene, TOOL_TEXT_MAX.short) ?? "own",
    who: text(raw.who, COACHING_MAX.sceneWho) ?? "",
    about: text(raw.about, COACHING_MAX.sceneAbout) ?? "",
    want: text(raw.want, COACHING_MAX.sceneWant) ?? "",
    ...(worry ? { worry } : {}),
    stance: oneOf(PRACTICE_STANCES, raw.stance) ? raw.stance : "calm",
    push: oneOf(PRACTICE_PUSH, raw.push) ? raw.push : "realistic",
    takeaways: readTakeaways(raw.takeaways),
    practices: whole(raw.practices, 0, Number.MAX_SAFE_INTEGER) ? raw.practices : 0,
    ...(isInstant(raw.lastPractisedAt) ? { lastPractisedAt: raw.lastPractisedAt } : {}),
    ...stamps(raw),
  };
}

/** The coaching sessions that read, in order: a row with no id, no model or no day is dropped. */
export function readCoachingSessions(raw: unknown): CoachingSession[] {
  return readAll(raw, readSession);
}

/** The coaching agreements that read: the coach and the coachee are always there, the oldest reviews go first. */
export function readCoachingAgreements(raw: unknown): CoachingAgreement[] {
  return readAll(raw, readAgreement);
}

/** The stance readings that read: a self reading whose points don't add up to 20 is dropped. */
export function readStanceReadings(raw: unknown): StanceReading[] {
  return readAll(raw, readReading);
}

/** The practice plans that read: what was kept from each talk, never the talk. */
export function readPracticePlans(raw: unknown): PracticePlan[] {
  return readAll(raw, readPlan);
}
