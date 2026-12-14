/**
 * What the owner may save as a story, shared by the portal's forms and its
 * routes so anything the page accepts the server accepts too. Pure.
 *
 * These are the owner's shapes: a stored panel may have no art yet and can be
 * waiting for review. lib/comics/store.ts turns them into the public `Panel`,
 * so neither of those two facts ever reaches a page.
 */

import { BOOK_EPISODE_COUNT, MAX_EP, isBookEp } from "./entry";
import { THEME_LABELS } from "./themes";
import type { ComicCollection, DialogueLine, Panel } from "./types";

export const CREDIT_CORNERS = ["bottom-right", "bottom-left", "top-right", "top-left"] as const;
export type CreditCorner = (typeof CREDIT_CORNERS)[number];
export const DEFAULT_CREDIT_CORNER: CreditCorner = "bottom-right";

/** A panel as the table holds it. Empty paths mean its art isn't uploaded yet. */
export interface StoredPanel extends Panel {
  /** Text came from an import, or nobody has checked it. Survives a reload. */
  needsReview: boolean;
  /** Where the credit is drawn into the art. Only used when art is converted. */
  creditCorner: CreditCorner;
}

export interface OwnerStory {
  ep: number;
  collection: ComicCollection;
  sourceId: string | null;
  title: string;
  lesson: string;
  squadQuestion: string;
  castNames: string[];
  themes: string[];
  panels: StoredPanel[];
  sharePath: string | null;
  /**
   * The 768 x 403 card cut from the same crop as the share image (migration
   * 0043). Set only for a story whose share image is composed from its strip,
   * so it also says the share image isn't panel 1's and mustn't be remade from it.
   */
  coverPath: string | null;
  /** "Try this week", the line under the field note (lesson). Null when there's none. */
  tryAction: string | null;
  bookPage: number | null;
  /** Null is a draft; a future time is scheduled; a past one is released. */
  releaseAt: string | null;
  /** Set for good the first time it goes out, and survives unpublishing. See everReleased. */
  firstReleasedAt: string | null;
  updatedAt: string;
}

/** What a create or an edit may send. Every field is optional on an edit. */
export interface StoryFields {
  sourceId: string | null;
  title: string;
  lesson: string;
  squadQuestion: string;
  castNames: string[];
  themes: string[];
  panels: StoredPanel[];
  sharePath: string | null;
  coverPath: string | null;
  /** Null or "" clears it. At most STORY_LIMITS.tryAction characters. */
  tryAction: string | null;
  bookPage: number | null;
}

export const STORY_LIMITS = {
  sourceId: 40,
  title: 120,
  /** A weekly edition's field note runs 50 to 80 words. */
  lesson: 800,
  squadQuestion: 400,
  /**
   * TRY_ACTION_MAX in try-action.ts, which test/comics/try-action.test.ts
   * holds this to. Not imported: try-action.ts reads through extras.ts, which
   * brings the tools catalog.
   */
  tryAction: 400,
  castNames: 40,
  castName: 60,
  panels: 12,
  alt: 600,
  dialogueLines: 20,
  speaker: 60,
  line: 400,
  signs: 30,
  sign: 200,
  pixels: 10_000,
  bookPage: 2_000,
} as const;

/** Upload URLs only ever hand out these names, so nothing else can be saved. */
export const ART_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpg)$/;

export function isArtPath(value: unknown): value is string {
  return typeof value === "string" && ART_PATH.test(value);
}

/**
 * The most unused art files one delete may name. The route refuses more, so the
 * portal deletes a longer list in chunks of this size.
 */
export const UNUSED_ART_BATCH = 500;

export function collectionForEp(ep: number): ComicCollection {
  return isBookEp(ep) ? "book" : "weekly";
}

export function isValidStoryEp(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_EP;
}

/** Postgres refuses a NUL in text, and nothing typed here needs a control character. */
function clean(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
}

class Refused extends Error {}

function text(value: unknown, limit: number, field: string): string {
  if (typeof value !== "string") throw new Refused(field);
  const cleaned = clean(value);
  if (cleaned.length > limit) throw new Refused(field);
  return cleaned;
}

function list(value: unknown, limit: number, field: string): unknown[] {
  if (!Array.isArray(value) || value.length > limit) throw new Refused(field);
  return value;
}

function textList(value: unknown, count: number, each: number, field: string): string[] {
  return list(value, count, field)
    .map((item) => text(item, each, field))
    .filter(Boolean);
}

function pixels(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Refused(field);
  if (value < 0 || value > STORY_LIMITS.pixels) throw new Refused(field);
  return value;
}

function artPath(value: unknown, field: string): string {
  if (value === "" || isArtPath(value)) return value;
  throw new Refused(field);
}

function dialogue(value: unknown): DialogueLine[] {
  return list(value, STORY_LIMITS.dialogueLines, "panels").flatMap((raw) => {
    const d = (raw ?? {}) as { speaker?: unknown; line?: unknown };
    const line = text(d.line, STORY_LIMITS.line, "panels");
    // A speaker can be blank; the words can't be.
    return line ? [{ speaker: text(d.speaker ?? "", STORY_LIMITS.speaker, "panels"), line }] : [];
  });
}

function storedPanel(raw: unknown): StoredPanel {
  if (!raw || typeof raw !== "object") throw new Refused("panels");
  const p = raw as Record<string, unknown>;
  const pathFull = artPath(p.pathFull ?? "", "panels");
  const pathSmall = artPath(p.pathSmall ?? "", "panels");
  // Half-uploaded art would pass the release check and show a broken image.
  if (Boolean(pathFull) !== Boolean(pathSmall)) throw new Refused("panels");
  const corner = p.creditCorner ?? DEFAULT_CREDIT_CORNER;
  if (!CREDIT_CORNERS.includes(corner as CreditCorner)) throw new Refused("panels");
  return {
    pathFull,
    pathSmall,
    width: pixels(p.width ?? 0, "panels"),
    height: pixels(p.height ?? 0, "panels"),
    alt: text(p.alt ?? "", STORY_LIMITS.alt, "panels"),
    dialogue: dialogue(p.dialogue ?? []),
    signs: textList(p.signs ?? [], STORY_LIMITS.signs, STORY_LIMITS.sign, "panels"),
    needsReview: p.needsReview === true,
    creditCorner: corner as CreditCorner,
  };
}

/**
 * Check a create or edit body of unknown shape. Only the fields present come
 * back, so an edit leaves the rest alone. Unknown keys are dropped, never saved.
 */
export function parseStoryFields(
  body: unknown
): { ok: true; fields: Partial<StoryFields> } | { ok: false; field: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body" };
  const b = body as Record<string, unknown>;
  const fields: Partial<StoryFields> = {};
  try {
    if (b.sourceId !== undefined) {
      fields.sourceId =
        b.sourceId === null ? null : text(b.sourceId, STORY_LIMITS.sourceId, "sourceId") || null;
    }
    if (b.title !== undefined) fields.title = text(b.title, STORY_LIMITS.title, "title");
    if (b.lesson !== undefined) fields.lesson = text(b.lesson, STORY_LIMITS.lesson, "lesson");
    if (b.squadQuestion !== undefined) {
      fields.squadQuestion = text(b.squadQuestion, STORY_LIMITS.squadQuestion, "squadQuestion");
    }
    if (b.castNames !== undefined) {
      fields.castNames = textList(
        b.castNames,
        STORY_LIMITS.castNames,
        STORY_LIMITS.castName,
        "castNames"
      );
    }
    if (b.themes !== undefined) {
      const themes = list(b.themes, Object.keys(THEME_LABELS).length, "themes");
      if (!themes.every((t) => typeof t === "string" && Object.hasOwn(THEME_LABELS, t))) {
        return { ok: false, field: "themes" };
      }
      fields.themes = themes as string[];
    }
    if (b.panels !== undefined) {
      fields.panels = list(b.panels, STORY_LIMITS.panels, "panels").map(storedPanel);
    }
    if (b.sharePath !== undefined) {
      if (b.sharePath !== null && !isArtPath(b.sharePath)) return { ok: false, field: "sharePath" };
      fields.sharePath = b.sharePath;
    }
    if (b.coverPath !== undefined) {
      if (b.coverPath !== null && !isArtPath(b.coverPath)) return { ok: false, field: "coverPath" };
      fields.coverPath = b.coverPath;
    }
    if (b.tryAction !== undefined) {
      // Cleaned as readTryAction cleans it; the column takes no empty line.
      fields.tryAction =
        b.tryAction === null
          ? null
          : text(b.tryAction, STORY_LIMITS.tryAction, "tryAction") || null;
    }
    if (b.bookPage !== undefined) {
      const page = b.bookPage;
      const valid =
        page === null ||
        (typeof page === "number" &&
          Number.isInteger(page) &&
          page >= 1 &&
          page <= STORY_LIMITS.bookPage);
      if (!valid) return { ok: false, field: "bookPage" };
      fields.bookPage = page;
    }
  } catch (err) {
    if (err instanceof Refused) return { ok: false, field: err.message };
    throw err;
  }
  return { ok: true, fields };
}

/** A time the database will store as the same instant, or null. */
export function parseReleaseAt(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export function panelHasArt(panel: Pick<Panel, "pathFull" | "pathSmall">): boolean {
  return Boolean(panel.pathFull && panel.pathSmall);
}

type Releasable = Pick<OwnerStory, "title" | "panels">;

/**
 * Why a story can't be published or scheduled yet; empty when it can. A panel
 * with no description fails people who can't see the art, so it blocks too.
 */
export function publishProblems(story: Releasable): string[] {
  const problems: string[] = [];
  if (!story.title.trim()) problems.push("Add a title.");
  if (story.panels.length === 0) problems.push("Add at least one panel.");
  story.panels.forEach((panel, i) => {
    if (!panelHasArt(panel)) problems.push(`Panel ${i + 1} has no art.`);
    if (!panel.alt.trim()) problems.push(`Panel ${i + 1} has no description.`);
  });
  return problems;
}

/**
 * Panels whose text nobody has checked. Not a bar to publishing, but imported
 * text can carry private production wording and descriptions are always in the
 * page, so going out with any takes an explicit yes.
 */
export function unreviewedPanels(story: Pick<OwnerStory, "panels">): number {
  return story.panels.filter((panel) => panel.needsReview).length;
}

/**
 * A story as the owner's list shows it: what the cards, the queue and the
 * counts need, without the panels' words. The list holds every story, well over
 * a thousand of them, so a form or the review queue reads a story whole by its
 * number when it opens (GET /api/comics/stories/N, or a range with ?full=1).
 */
export interface OwnerStorySummary {
  ep: number;
  sourceId: string | null;
  collection: ComicCollection;
  title: string;
  releaseAt: string | null;
  firstReleasedAt: string | null;
  /** Tells a copy read whole earlier whether it's still the latest. */
  updatedAt: string;
  panelCount: number;
  /** At least one panel, and every one has its art. */
  artComplete: boolean;
  hasShare: boolean;
  /** publishProblems(story).length: missing art and descriptions count. */
  problemCount: number;
  /** unreviewedPanels(story). */
  unreviewedCount: number;
  /** The story's cover card, else the first panel's small image, or null with neither yet. */
  cover: string | null;
  themes: string[];
}

export function toOwnerSummary(story: OwnerStory): OwnerStorySummary {
  return {
    ep: story.ep,
    sourceId: story.sourceId,
    collection: story.collection,
    title: story.title,
    releaseAt: story.releaseAt,
    firstReleasedAt: story.firstReleasedAt,
    updatedAt: story.updatedAt,
    panelCount: story.panels.length,
    artComplete: story.panels.length > 0 && story.panels.every(panelHasArt),
    hasShare: Boolean(story.sharePath),
    problemCount: publishProblems(story).length,
    unreviewedCount: unreviewedPanels(story),
    cover: story.coverPath || story.panels[0]?.pathSmall || null,
    themes: story.themes,
  };
}

/** The most numbers one read of whole stories may span (?full=1&from&to). */
export const MAX_FULL_STORY_SPAN = 100;

/**
 * Numbers grouped into inclusive [from, to] ranges no wider than `span`, for
 * reading whole stories a range at a time. Each range starts and ends on a
 * number asked for.
 */
export function epRanges(
  eps: readonly number[],
  span: number = MAX_FULL_STORY_SPAN
): [number, number][] {
  const sorted = Array.from(new Set(eps)).sort((a, b) => a - b);
  const ranges: [number, number][] = [];
  for (const ep of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && ep - last[0] < span) last[1] = ep;
    else ranges.push([ep, ep]);
  }
  return ranges;
}

export type StoryState = "draft" | "scheduled" | "released";

export function storyState(releaseAt: string | null, now: number = Date.now()): StoryState {
  if (!releaseAt) return "draft";
  return Date.parse(releaseAt) > now ? "scheduled" : "released";
}

/**
 * Whether this story has ever been out. Its number has been linked and shared by
 * then, so it stays put even after unpublishing. Both fields count, because
 * nothing writes first_released_at at the moment a scheduled time passes.
 */
export function everReleased(
  story: Pick<OwnerStory, "releaseAt" | "firstReleasedAt">,
  now: number = Date.now()
): boolean {
  return Boolean(story.firstReleasedAt) || storyState(story.releaseAt, now) === "released";
}

/** The number a new weekly story takes: after everything, so none is reused. */
export function nextWeeklyEp(existing: readonly number[]): number {
  return Math.max(BOOK_EPISODE_COUNT, ...existing) + 1;
}

const isString = (v: unknown): v is string => typeof v === "string";
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isString) : []);

/** A stored panel as the owner sees it, whatever an older row holds. */
export function toStoredPanels(raw: unknown): StoredPanel[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((value) => {
    const p = (value ?? {}) as Record<string, unknown>;
    return {
      pathFull: isString(p.pathFull) ? p.pathFull : "",
      pathSmall: isString(p.pathSmall) ? p.pathSmall : "",
      width: typeof p.width === "number" ? p.width : 0,
      height: typeof p.height === "number" ? p.height : 0,
      alt: isString(p.alt) ? p.alt : "",
      dialogue: Array.isArray(p.dialogue)
        ? p.dialogue.flatMap((d: { speaker?: unknown; line?: unknown } | null) =>
            d && isString(d.line)
              ? [{ speaker: isString(d.speaker) ? d.speaker : "", line: d.line }]
              : []
          )
        : [],
      signs: strings(p.signs),
      needsReview: p.needsReview === true,
      creditCorner: CREDIT_CORNERS.includes(p.creditCorner as CreditCorner)
        ? (p.creditCorner as CreditCorner)
        : DEFAULT_CREDIT_CORNER,
    };
  });
}

export interface StoryRow {
  ep: number;
  collection: ComicCollection;
  source_id: string | null;
  title: string;
  lesson: string;
  squad_question: string;
  cast_names: unknown;
  themes: unknown;
  panels: unknown;
  share_path: string | null;
  /** Migration 0043. */
  cover_path?: string | null;
  /** Migration 0035. */
  try_action?: unknown;
  book_page: number | null;
  release_at: string | null;
  first_released_at: string | null;
  updated_at: string;
}

/** A stored "Try this week", as readTryAction in try-action.ts reads it: whole, or null. */
function storedLine(raw: unknown): string | null {
  if (!isString(raw)) return null;
  const line = clean(raw);
  return line && line.length <= STORY_LIMITS.tryAction ? line : null;
}

export const OWNER_STORY_COLUMNS =
  "ep,collection,source_id,title,lesson,squad_question,cast_names,themes,panels,share_path,cover_path,try_action,book_page,release_at,first_released_at,updated_at";

export function toOwnerStory(row: StoryRow): OwnerStory {
  return {
    ep: row.ep,
    collection: row.collection,
    sourceId: row.source_id,
    title: row.title,
    lesson: row.lesson,
    squadQuestion: row.squad_question,
    castNames: strings(row.cast_names),
    themes: strings(row.themes),
    panels: toStoredPanels(row.panels),
    sharePath: row.share_path,
    coverPath: isArtPath(row.cover_path) ? row.cover_path : null,
    tryAction: storedLine(row.try_action),
    bookPage: row.book_page,
    releaseAt: row.release_at,
    firstReleasedAt: row.first_released_at ?? null,
    updatedAt: row.updated_at,
  };
}

/** The columns for a validated set of fields. Absent fields stay absent. */
export function storyFieldsToRow(fields: Partial<StoryFields>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (fields.sourceId !== undefined) row.source_id = fields.sourceId;
  if (fields.title !== undefined) row.title = fields.title;
  if (fields.lesson !== undefined) row.lesson = fields.lesson;
  if (fields.squadQuestion !== undefined) row.squad_question = fields.squadQuestion;
  if (fields.castNames !== undefined) row.cast_names = fields.castNames;
  if (fields.themes !== undefined) row.themes = fields.themes;
  if (fields.panels !== undefined) row.panels = fields.panels;
  if (fields.sharePath !== undefined) row.share_path = fields.sharePath;
  if (fields.coverPath !== undefined) row.cover_path = fields.coverPath;
  if (fields.tryAction !== undefined) row.try_action = fields.tryAction;
  if (fields.bookPage !== undefined) row.book_page = fields.bookPage;
  return row;
}
