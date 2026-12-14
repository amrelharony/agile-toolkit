/**
 * Reading a weekly batch out of a folder. Pure.
 *
 * Three kinds of folder, all read the same way:
 * - a part scripts/aaw-editions.py writes from the illustrated editions
 *   (editorial/stories.json). Edition AAW-n is production number n, so episode
 *   26 + n. Each carries its field note (lesson), its "Try this week" line, the
 *   strip its panels were cut from with each panel's box in it, and the share
 *   image's crop, from which the share image and the cover are composed.
 * - the one scripts/extract-weekly-pdf.py cuts out of the comic's PDFs (also
 *   editorial/stories.json), with Claude's drafts merged in when there are any.
 * - the older production folder (editorial/<WEEKLY_SCRIPT_FILE>).
 * Any number of stories, from one to MAX_IMPORT_STORIES.
 *
 * The production scripts hold a great deal that must stay private: research
 * references, originality reviews, art reviews, production notes. So this never
 * copies a script and removes what it knows about. It builds each story from a
 * fixed list of fields, and anything else is dropped by construction, including
 * whatever a later edition adds.
 */

import { BOOK_EPISODE_COUNT, MAX_EP } from "./entry";
import { cleanText } from "./extras";
import { readGuessDraft, type GuessDraft } from "./guess";
import { rectsOverlap, type Rect, type Size } from "./image-pipeline";
import {
  DEFAULT_CREDIT_CORNER,
  STORY_LIMITS,
  type CreditCorner,
  type StoredPanel,
} from "./story-input";
import { TRY_ACTION_MAX } from "./try-action";
import type { DialogueLine } from "./types";

/** What aaw-editions.py and extract-weekly-pdf.py write. Looked for first. */
export const PDF_STORIES_FILE = "stories.json";
/** The older production file. Its editorial folder also holds pilots, briefs and a rejected reserve. */
export const WEEKLY_SCRIPT_FILE = "Agile_At_Work_Batch_1_100_Story_Scripts.json";
/** One part of the editions (aaw-editions.py writes at most this many a part). */
export const MAX_IMPORT_STORIES = 400;

/** The only script fields read. */
export const STORY_KEYS = [
  "working_title",
  "lesson",
  "squad_question",
  "cast_names",
  "theme_ids",
  "production_number",
  "episode_id",
  "art_files",
  "panels",
  "guess",
  "try_action",
  "try_tool",
  "reviewed",
  "auto_corner",
  "strip",
  "share_crop",
] as const;
export const PANEL_KEYS = ["panel", "visual", "dialogue", "embedded_text", "alt", "box"] as const;

/** Geometry as the file has it: undefined when it isn't there, null when it can't be read. */
type Picked<T> = T | null | undefined;

export interface ScriptPanel {
  panel: number;
  visual: string;
  dialogue: DialogueLine[];
  embeddedText: string[];
  /** A drafted description. When there is one, it's used instead of the art direction. */
  alt?: string;
  /** Where the panel sits in its strip, in whole strip pixels. */
  box?: Picked<Rect>;
}

export interface ScriptStory {
  title: string;
  lesson: string;
  squadQuestion: string;
  castNames: string[];
  themes: string[];
  productionNumber: number;
  episodeId: string;
  artFiles: string[];
  panels: ScriptPanel[];
  /** Claude's draft of the guess, Try it this week line and tool, or null. */
  draft: GuessDraft | null;
  /**
   * "Try this week", saved with the story, when there's no draft to hold it.
   * Cleaned but any length: planWeeklyImport holds it to TRY_ACTION_MAX.
   */
  tryAction: string | null;
  /** The script checked every panel's words, so none goes to the review queue. */
  reviewed: boolean;
  /** Each credit goes in the corner where the art is calmest. */
  autoCorner: boolean;
  /** The whole strip the panels were cut from. */
  strip?: Picked<Size>;
  /** The share image's source in the strip, in whole strip pixels. */
  shareCrop?: Picked<Rect>;
}

const isString = (v: unknown): v is string => typeof v === "string";
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isString) : []);
const absent = (v: unknown) => v === undefined || v === null;

function wholePixels(value: unknown, least: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= least &&
    value <= STORY_LIMITS.pixels
  );
}

/** {width, height} in whole pixels, at least one each. Anything else in it is dropped. */
function pickSize(raw: unknown): Picked<Size> {
  if (absent(raw)) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const s = raw as Record<string, unknown>;
  return wholePixels(s.width, 1) && wholePixels(s.height, 1)
    ? { width: s.width, height: s.height }
    : null;
}

/** {x, y, width, height} in whole pixels from the top left corner. */
function pickRect(raw: unknown): Picked<Rect> {
  const size = pickSize(raw);
  if (!size) return size;
  const r = raw as Record<string, unknown>;
  return wholePixels(r.x, 0) && wholePixels(r.y, 0) ? { x: r.x, y: r.y, ...size } : null;
}

function pickPanel(raw: unknown): ScriptPanel | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<(typeof PANEL_KEYS)[number], unknown>;
  if (typeof p.panel !== "number" || !isString(p.visual)) return null;
  const alt = cleanText(p.alt, STORY_LIMITS.alt);
  const box = pickRect(p.box);
  return {
    panel: p.panel,
    visual: p.visual,
    ...(alt ? { alt } : {}),
    dialogue: Array.isArray(p.dialogue)
      ? p.dialogue.flatMap((d: { speaker?: unknown; line?: unknown } | null) =>
          d && isString(d.line)
            ? [{ speaker: isString(d.speaker) ? d.speaker : "", line: d.line }]
            : []
        )
      : [],
    embeddedText: strings(p.embedded_text),
    ...(box !== undefined ? { box } : {}),
  };
}

/** One story from one script, or null if a field it needs is missing. */
export function pickStory(raw: unknown): ScriptStory | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<(typeof STORY_KEYS)[number], unknown>;
  if (!isString(s.working_title) || !isString(s.episode_id)) return null;
  if (typeof s.production_number !== "number" || !Number.isInteger(s.production_number))
    return null;
  if (!Array.isArray(s.panels)) return null;
  const panels = s.panels.map(pickPanel);
  if (panels.some((p) => p === null)) return null;
  // An older folder's drafted guess, line and tool wait for the owner's
  // approval, as they always have, even a line with nothing beside it. Only an
  // edition (it alone has strip geometry) carries a line that is the story's
  // own and goes with it.
  const edition = !absent(s.strip) || !absent(s.share_crop);
  const drafted = !edition || !absent(s.guess) || !absent(s.try_tool);
  const strip = pickSize(s.strip);
  const shareCrop = pickRect(s.share_crop);
  return {
    title: s.working_title,
    lesson: isString(s.lesson) ? s.lesson : "",
    squadQuestion: isString(s.squad_question) ? s.squad_question : "",
    castNames: strings(s.cast_names),
    themes: strings(s.theme_ids),
    productionNumber: s.production_number,
    episodeId: s.episode_id,
    artFiles: strings(s.art_files),
    panels: panels as ScriptPanel[],
    draft: drafted
      ? readGuessDraft({ guess: s.guess, tryAction: s.try_action, tryTool: s.try_tool })
      : null,
    tryAction: drafted ? null : cleanText(s.try_action, Number.MAX_SAFE_INTEGER),
    reviewed: s.reviewed === true,
    autoCorner: s.auto_corner === true,
    ...(strip !== undefined ? { strip } : {}),
    ...(shareCrop !== undefined ? { shareCrop } : {}),
  };
}

/** The share image's shape, which the script's crop is cut to. */
const SHARE_RATIO = 1200 / 630;
/** Whole-pixel rounding of a crop a few hundred pixels across moves its shape by well under this. */
const RATIO_TOLERANCE = 0.02;

const insideStrip = (r: Rect, strip: Size) =>
  r.x + r.width <= strip.width && r.y + r.height <= strip.height;

/** A story's strip geometry, checked: its share crop and each panel's box, in panel order. */
export interface StripLayout {
  strip: Size;
  shareCrop: Rect;
  boxes: Rect[];
}

/**
 * The strip geometry of a story whose panels are `ordered`: null when it has
 * none (an older folder's story), or what's wrong with it. Once there is any,
 * all of it must be there and fit: a strip, a share crop the shape of the share
 * image that touches a panel, and a box for every panel, each inside the strip.
 */
export function stripLayout(
  story: ScriptStory,
  ordered: readonly ScriptPanel[]
): { layout: StripLayout | null } | { problem: string } {
  const id = story.episodeId;
  const given =
    story.strip !== undefined ||
    story.shareCrop !== undefined ||
    ordered.some((p) => p.box !== undefined);
  if (!given) return { layout: null };
  const { strip, shareCrop } = story;
  if (!strip) return { problem: `${id} has strip geometry but no readable strip size.` };
  if (!shareCrop) return { problem: `${id} has no readable share crop.` };
  if (!insideStrip(shareCrop, strip)) {
    return {
      problem: `${id}'s share crop runs outside its ${strip.width} x ${strip.height} strip.`,
    };
  }
  if (Math.abs(shareCrop.width / shareCrop.height / SHARE_RATIO - 1) > RATIO_TOLERANCE) {
    return { problem: `${id}'s share crop isn't the share image's shape (1200 x 630).` };
  }
  const boxes: Rect[] = [];
  for (const panel of ordered) {
    const box = panel.box;
    if (!box) return { problem: `${id}'s panel ${panel.panel} has no readable box.` };
    if (!insideStrip(box, strip)) {
      return { problem: `${id}'s panel ${panel.panel} box runs outside its strip.` };
    }
    boxes.push(box);
  }
  if (!boxes.some((box) => rectsOverlap(box, shareCrop))) {
    return { problem: `${id}'s share crop touches none of its panels.` };
  }
  return { layout: { strip, shareCrop, boxes } };
}

const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z])/;
/** Sentences that tell the artist something rather than describe the picture. */
const DIRECTION =
  /balloon|upperLEFT|upperRIGHT|\bmust\b|\bexactly\b|\bnever\b|\bdo not\b|readable|in frame|quadruped/i;
/** Uppercase only: "the right person" is description, "Turtle RIGHT" is staging. */
const POSITION_WORD = /(?<![A-Za-z-])(?:LEFT|RIGHT|CENTRE)(?:-(?:LEFT|RIGHT|CENTRE))*(?![A-Za-z])/g;
export const DESCRIPTION_TARGET = 220;
/** One enormous first sentence still has to fit the field. */
const DESCRIPTION_MAX = 320;

function stripPositions(sentence: string): string {
  return sentence
    .replace(POSITION_WORD, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function cutAtWord(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.lastIndexOf(" ", limit);
  return text.slice(0, cut > 0 ? cut : limit).trim();
}

/**
 * A script's art direction, turned into a starting description for the panel.
 * It's only a start: some direction always gets through, which is why every
 * imported panel goes through the review queue. Never empty, as long as the
 * script said anything at all.
 */
export function cleanDescription(visual: string): string {
  const sentences = visual.trim().split(SENTENCE_BREAK).filter(Boolean);
  const kept = sentences
    .filter((sentence) => !DIRECTION.test(sentence))
    .map(stripPositions)
    .filter(Boolean);

  let description = "";
  for (const sentence of kept) {
    const next = description ? `${description} ${sentence}` : sentence;
    if (description && next.length > DESCRIPTION_TARGET) break;
    description = next;
    if (description.length >= DESCRIPTION_TARGET) break;
  }
  // Every sentence was direction. A wrong description the owner will see is
  // better than an empty one, and the review queue marks it either way.
  if (!description) description = stripPositions(sentences[0] ?? "");
  return cutAtWord(description, DESCRIPTION_MAX);
}

export function weeklyEp(productionNumber: number): number {
  return BOOK_EPISODE_COUNT + productionNumber;
}

/**
 * A panel's text as it's first saved. It goes to the review queue unless the
 * script says its words were checked (`reviewed`). A checked storyboard's
 * staging describes the picture as drawn, so it is the description, whole; only
 * one that's empty or too long for the field still waits for review. Anything
 * else starts from the art direction, cleaned (cleanDescription), and waits.
 */
export function scriptPanelToStored(panel: ScriptPanel, reviewed = false): StoredPanel {
  const staging = panel.visual.replace(/\s+/g, " ").trim();
  const stagingFits = staging.length > 0 && staging.length <= STORY_LIMITS.alt;
  return {
    pathFull: "",
    pathSmall: "",
    width: 0,
    height: 0,
    alt: panel.alt ?? (reviewed && stagingFits ? staging : cleanDescription(panel.visual)),
    dialogue: panel.dialogue,
    signs: panel.embeddedText,
    needsReview: !reviewed || (panel.alt === undefined && !stagingFits),
    creditCorner: DEFAULT_CREDIT_CORNER,
  };
}

export interface ImportPanel<F> {
  /** The picture on disk. Resolved before anything starts. */
  file: F;
  text: StoredPanel;
  /** Where it sits in the story's strip, when the story has one (see ImportStory.shareCrop). */
  box?: Rect;
}

export interface ImportStory<F> {
  ep: number;
  sourceId: string;
  title: string;
  lesson: string;
  squadQuestion: string;
  castNames: string[];
  themes: string[];
  bookPage: number | null;
  panels: ImportPanel<F>[];
  /** The share image's credit corner, when it isn't the first panel's. */
  shareCorner?: CreditCorner;
  /** Claude's draft, saved for the owner to approve. Never shown until then. */
  draft?: GuessDraft | null;
  /** "Try this week", saved with the story itself: an edition's own line, never a draft. */
  tryAction?: string | null;
  /** Each credit, the share image's and cover's too, goes in the calmest corner. */
  autoCorner?: boolean;
  /**
   * The share image's source in the strip. With one, every panel has a box,
   * and the share image and cover are composed from the panels it touches
   * rather than cropped from panel 1.
   */
  shareCrop?: Rect;
}

export type ImportPlan<F> =
  | { ok: true; stories: ImportStory<F>[] }
  | { ok: false; problems: string[] };

export interface FolderFile {
  /** Path inside the chosen folder, with forward slashes. */
  path: string;
}

/** "AgileBatch/art/N001_P01.png" and "art/N001_P01.png" are the same file. */
function endsWithPath(path: string, tail: string): boolean {
  return path === tail || path.endsWith(`/${tail}`);
}

/** The folder's stories file: the PDF extract's first, then the older production file. */
export function findWeeklyScriptFile<F extends FolderFile>(files: readonly F[]): F | null {
  return (
    files.find((f) => endsWithPath(f.path, `editorial/${PDF_STORIES_FILE}`)) ??
    files.find((f) => endsWithPath(f.path, `editorial/${WEEKLY_SCRIPT_FILE}`)) ??
    null
  );
}

const MAX_LISTED_PROBLEMS = 12;

function listProblems(label: string, items: readonly string[]): string {
  const shown = items.slice(0, MAX_LISTED_PROBLEMS).join(", ");
  const more = items.length - MAX_LISTED_PROBLEMS;
  return `${label}: ${shown}${more > 0 ? ` and ${more} more` : ""}.`;
}

/**
 * The whole batch, or everything wrong with it. All or nothing up front, so an
 * hour's import can't discover a missing file at story 90.
 */
export function planWeeklyImport<F extends FolderFile>(
  scripts: unknown,
  files: readonly F[]
): ImportPlan<F> {
  const episodes = (scripts as { episodes?: unknown } | null)?.episodes;
  if (!Array.isArray(episodes)) {
    return { ok: false, problems: ["The stories file has no list of episodes."] };
  }
  const problems: string[] = [];
  if (episodes.length === 0 || episodes.length > MAX_IMPORT_STORIES) {
    problems.push(
      `Found ${episodes.length} stories in the file. An import takes 1 to ${MAX_IMPORT_STORIES}.`
    );
  }

  const artByName = new Map<string, F>();
  for (const file of files) {
    const name = /(?:^|\/)(art\/[^/]+)$/.exec(file.path)?.[1];
    if (name) artByName.set(name, file);
  }

  const stories: ImportStory<F>[] = [];
  const missing: string[] = [];
  const seenEps = new Set<number>();
  const seenIds = new Set<string>();

  episodes.forEach((raw, i) => {
    const story = pickStory(raw);
    if (!story) {
      problems.push(`Story ${i + 1} in the scripts is missing a field it needs.`);
      return;
    }
    const ep = weeklyEp(story.productionNumber);
    if (story.productionNumber < 1 || ep > MAX_EP || seenEps.has(ep)) {
      problems.push(`${story.episodeId} has a bad or repeated production number.`);
      return;
    }
    if (seenIds.has(story.episodeId)) {
      problems.push(`${story.episodeId} appears twice in the scripts.`);
      return;
    }
    seenEps.add(ep);
    seenIds.add(story.episodeId);
    if (story.panels.length === 0 || story.panels.length > STORY_LIMITS.panels) {
      problems.push(
        `${story.episodeId} has ${story.panels.length} panels. A story takes 1 to ${STORY_LIMITS.panels}.`
      );
      return;
    }
    if (story.panels.length !== story.artFiles.length) {
      problems.push(
        `${story.episodeId} has ${story.panels.length} panels but ${story.artFiles.length} art files.`
      );
      return;
    }
    const ordered = [...story.panels].sort((a, b) => a.panel - b.panel);
    const checked = stripLayout(story, ordered);
    if ("problem" in checked) {
      problems.push(checked.problem);
      return;
    }
    const { layout } = checked;
    const long = (
      [
        ["title", story.title.trim().length, STORY_LIMITS.title],
        ["lesson", story.lesson.trim().length, STORY_LIMITS.lesson],
        ["Try this week line", story.tryAction?.length ?? 0, TRY_ACTION_MAX],
      ] as const
    ).find(([, length, limit]) => length > limit);
    if (long) {
      problems.push(
        `${story.episodeId}'s ${long[0]} is ${long[1]} characters. A story takes up to ${long[2]}.`
      );
      return;
    }
    const panels: ImportPanel<F>[] = [];
    ordered.forEach((panel, at) => {
      const name = story.artFiles[at];
      const file = artByName.get(name);
      if (!file) {
        missing.push(name);
        return;
      }
      panels.push({
        file,
        text: scriptPanelToStored(panel, story.reviewed),
        ...(layout ? { box: layout.boxes[at] } : {}),
      });
    });
    stories.push({
      ep,
      sourceId: story.episodeId,
      title: story.title,
      lesson: story.lesson,
      squadQuestion: story.squadQuestion,
      castNames: story.castNames,
      themes: story.themes,
      bookPage: null,
      panels,
      draft: story.draft,
      ...(story.tryAction ? { tryAction: story.tryAction } : {}),
      ...(story.autoCorner ? { autoCorner: true } : {}),
      ...(layout ? { shareCrop: layout.shareCrop } : {}),
    });
  });

  if (missing.length > 0) problems.push(listProblems("Art files not in this folder", missing));
  return problems.length > 0 ? { ok: false, problems } : { ok: true, stories };
}
