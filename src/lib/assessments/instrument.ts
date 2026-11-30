/**
 * An instrument as data: whether it is well formed (`instrumentProblems`,
 * which every instrument passes in test/assessments/catalog.test.ts), its
 * live-round questionnaire, its catalog meta, and the scale and band
 * helpers (from `bands.ts`).
 *
 * Pure and server-safe. It imports the vote room's protocol for
 * `questionnaireProblem`, so the CRUD never imports it (it reads
 * `catalog.ts` and `counts.ts` only).
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  VOTE_LIMITS,
  questionnaireProblem,
  type Questionnaire,
} from "@/lib/realtime/vote-room/protocol";
import { creditUrl, hasPlaceholder } from "@/lib/sectioned/model";
import { ASSESSMENT_TOOL_IDS } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { scaleRange } from "./bands";
import { questionnaireIdOf } from "./counts";
import { ASSESSMENT_NEXT_TOOLS } from "./next-tools";
import {
  ASSESSMENT_LIMITS as L,
  DIMENSION_ID_RE,
  INSTRUMENT_ID_RE,
  ITEM_ID_RE,
  SCALE_ID_RE,
  type AssessmentBand,
  type AssessmentInstrument,
  type InstrumentMeta,
} from "./types";

export { adjustedValue, bandOf, bandsFor, defaultBands, scaleRange } from "./bands";

/**
 * The most a check's questionnaire may weigh on the wire, in JSON
 * characters: it leaves room for the keys, the acks and every revealed
 * count under the vote room's 20,000-character state
 * (VOTE_LIMITS.maxPayloadChars).
 */
export const ASSESSMENT_WIRE_MAX = 14_000;

const RESPONDENTS = ["team", "self", "rater"] as const;

/** Two numbers equal up to float noise (band edges written as decimals). */
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/**
 * The questionnaire a live round, the count entry and the pass-the-phone
 * form ask: the instrument's items in order, on its scale, with the id
 * `questionnaireIdOf(inst)` ("team-stage:v2"), which fits the vote room's
 * id rule. `title` (Feedback Studio's "Feedback for …") replaces the name
 * and is cut to VOTE_LIMITS.maxTitleChars.
 */
export function questionnaireOf(
  inst: AssessmentInstrument,
  opts: { title?: string } = {}
): Questionnaire {
  const title = (opts.title ?? "").trim() || inst.name;
  return {
    id: questionnaireIdOf(inst),
    title: cutText(title, VOTE_LIMITS.maxTitleChars),
    scale: {
      id: inst.scale.id,
      points: inst.scale.points.map((p) => ({ value: p.value, label: p.label })),
    },
    questions: inst.items.map((item) => ({
      id: item.id,
      text: item.text,
      ...(item.hint ? { hint: item.hint } : {}),
      ...(item.optional ? { optional: true } : {}),
    })),
  };
}

/** What the catalog holds for `inst` (`ASSESSMENT_CATALOG`, pinned to this by its test). */
export function metaOf(inst: AssessmentInstrument): InstrumentMeta {
  return {
    id: inst.id,
    version: inst.version,
    toolId: inst.toolId,
    name: inst.name,
    respondent: inst.respondent,
    points: inst.scale.points.length,
    itemIds: inst.items.map((i) => i.id),
    retiredItemIds: [...(inst.retiredItemIds ?? [])],
    minResponses: inst.minResponses,
    listed: inst.listed !== false,
    sensitive: inst.sensitive === true,
  };
}

/** Problems with one list of bands over `[min, max]`, each sentence naming `where`. */
function bandProblems(
  bands: readonly AssessmentBand[],
  range: { min: number; max: number },
  where: string
): string[] {
  const out: string[] = [];
  if (bands.length < L.minBands || bands.length > L.maxBands) {
    out.push(`${where} needs ${L.minBands} to ${L.maxBands} bands.`);
    return out;
  }
  if (!same(bands[0].min, range.min) || !same(bands[bands.length - 1].max, range.max)) {
    out.push(`${where}'s bands must run from ${range.min} to ${range.max}.`);
  }
  bands.forEach((b, i) => {
    const n = `${where}'s band ${i + 1}`;
    if (!Number.isFinite(b.min) || !Number.isFinite(b.max) || !(b.min < b.max)) {
      out.push(`${n} must start below where it ends.`);
    }
    if (i > 0 && !same(bands[i - 1].max, b.min)) {
      out.push(`${n} must start where the band before it ends.`);
    }
    if (!filled(b.label, L.label)) out.push(`${n} needs a label of at most ${L.label} characters.`);
    if (!filled(b.meaning, L.meaning)) {
      out.push(`${n} needs a meaning of at most ${L.meaning} characters.`);
    }
    if (b.next !== undefined && !filled(b.next, L.next)) {
      out.push(`${n}'s next step must be 1 to ${L.next} characters.`);
    }
    if (
      b.toolId !== undefined &&
      !(ASSESSMENT_NEXT_TOOLS as readonly string[]).includes(b.toolId)
    ) {
      out.push(`${n} points to "${b.toolId}", which isn't one of the tools a band may suggest.`);
    }
  });
  return out;
}

/** Text that is there and within `max`. */
function filled(text: unknown, max: number): boolean {
  return typeof text === "string" && text.trim().length > 0 && text.length <= max;
}

/**
 * Every way `inst` breaks the engine's rules, one plain sentence each; []
 * when it is well formed:
 *   - id patterns (the scale's too), unique ids and the caps of
 *     ASSESSMENT_LIMITS;
 *   - every item's dimension exists, and every dimension has an item;
 *   - no retired id equals a current item id;
 *   - the scale's values are whole and strictly ascending;
 *   - bands are 2–6, contiguous and cover the scale exactly, with a label
 *     and a meaning, and point only to ASSESSMENT_NEXT_TOOLS;
 *   - profile and ladder scoring have 2 dimensions or more, and a ladder's
 *     `at` sits inside the scale;
 *   - the response floors (1 for a self check, 3 for the others, 5 for a
 *     sensitive one);
 *   - it can run live (`questionnaireProblem`) within ASSESSMENT_WIRE_MAX;
 *   - a credit's link is https;
 *   - no "[…]" placeholder left in any text.
 */
export function instrumentProblems(inst: AssessmentInstrument): string[] {
  const out: string[] = [];
  const say = (s: string) => out.push(s);
  const texts: string[] = [];
  const text = (value: unknown, what: string, max: number, optional = false) => {
    if (value === undefined && optional) return;
    if (!filled(value, max)) say(`${what} must be 1 to ${max} characters.`);
    else texts.push(value as string);
  };

  if (typeof inst.id !== "string" || !INSTRUMENT_ID_RE.test(inst.id)) {
    say(
      `The check's id "${String(inst.id)}" must be 2 to 40 lower-case letters, digits or dashes.`
    );
  }
  if (!Number.isInteger(inst.version) || inst.version < 1) {
    say("The version must be a whole number, 1 or more.");
  }
  if (!(ASSESSMENT_TOOL_IDS as readonly string[]).includes(inst.toolId)) {
    say(`"${String(inst.toolId)}" isn't a tool that runs checks.`);
  }
  text(inst.name, "The name", L.name);
  text(inst.about, "What it is about", L.about);
  text(inst.useWhen, "When to use it", L.useWhen);
  text(inst.time, "The time it takes", L.time, true);
  text(inst.family, "The family", L.family);
  if (!(RESPONDENTS as readonly string[]).includes(inst.respondent)) {
    say(`"${String(inst.respondent)}" isn't a kind of respondent.`);
  }

  // The scale.
  const points = Array.isArray(inst.scale?.points) ? inst.scale.points : [];
  if (typeof inst.scale?.id !== "string" || !SCALE_ID_RE.test(inst.scale.id)) {
    say("The scale's id must be lower-case letters, digits or dashes, at most 24 characters.");
  }
  if (points.length < L.minPoints || points.length > L.maxPoints) {
    say(`The scale needs ${L.minPoints} to ${L.maxPoints} answers.`);
  }
  points.forEach((p, i) => {
    if (!Number.isInteger(p.value) || p.value < L.minPointValue || p.value > L.maxPointValue) {
      say(
        `Answer ${i + 1} on the scale needs a whole-number value from ${L.minPointValue} to ${L.maxPointValue}.`
      );
    }
    if (i > 0 && !(p.value > points[i - 1].value)) {
      say(`Answer ${i + 1} on the scale must be worth more than the one before it.`);
    }
    text(p.label, `Answer ${i + 1}'s label on the scale`, L.label);
  });
  const range = points.length >= 2 ? scaleRange(inst.scale) : { min: 0, max: 0 };

  // Dimensions.
  const dims = Array.isArray(inst.dimensions) ? inst.dimensions : [];
  if (dims.length < 1 || dims.length > L.dimensions) {
    say(`A check needs 1 to ${L.dimensions} dimensions.`);
  }
  const dimIds = new Set<string>();
  for (const d of dims) {
    if (typeof d.id !== "string" || !DIMENSION_ID_RE.test(d.id)) {
      say(`The dimension id "${String(d.id)}" must be lower-case letters, digits or dashes.`);
    } else if (dimIds.has(d.id)) {
      say(`Two dimensions share the id "${d.id}".`);
    }
    dimIds.add(d.id);
    text(d.label, `Dimension "${d.id}"'s label`, L.label);
    text(d.about, `Dimension "${d.id}"'s description`, L.dimensionAbout);
    if (d.bands) {
      out.push(...bandProblems(d.bands, range, `Dimension "${d.id}"`));
      for (const b of d.bands) texts.push(b.label, b.meaning, b.next ?? "");
    }
  }

  // Items.
  const items = Array.isArray(inst.items) ? inst.items : [];
  if (items.length < L.minItems || items.length > L.items) {
    say(`A check needs ${L.minItems} to ${L.items} statements.`);
  }
  const itemIds = new Set<string>();
  const used = new Set<string>();
  for (const item of items) {
    if (typeof item.id !== "string" || !ITEM_ID_RE.test(item.id)) {
      say(`The statement id "${String(item.id)}" must be lower-case letters, digits or dashes.`);
    } else if (itemIds.has(item.id)) {
      say(`Two statements share the id "${item.id}".`);
    }
    itemIds.add(item.id);
    text(item.text, `Statement "${item.id}"`, L.itemText);
    text(item.hint, `Statement "${item.id}"'s hint`, L.hint, true);
    if (!dimIds.has(item.dimension)) {
      say(
        `Statement "${item.id}" counts towards "${String(item.dimension)}", which isn't a dimension.`
      );
    }
    used.add(item.dimension);
  }
  for (const d of dims) {
    if (!used.has(d.id)) say(`Dimension "${d.id}" has no statements.`);
  }

  // Retired items.
  const retired = new Set<string>();
  for (const id of inst.retiredItemIds ?? []) {
    if (typeof id !== "string" || !ITEM_ID_RE.test(id)) {
      say(`The retired id "${String(id)}" must be lower-case letters, digits or dashes.`);
    } else if (itemIds.has(id)) {
      say(`"${id}" is both a statement and a retired one: a retired id is never reused.`);
    } else if (retired.has(id)) {
      say(`The retired id "${id}" is listed twice.`);
    }
    retired.add(id);
  }

  // The instrument's own bands.
  if (inst.bands) {
    out.push(...bandProblems(inst.bands, range, "The check"));
    for (const b of inst.bands) texts.push(b.label, b.meaning, b.next ?? "");
  }

  // Scoring.
  const scoring = inst.scoring;
  if (scoring?.kind === "profile" || scoring?.kind === "ladder") {
    if (dims.length < 2)
      say(
        `${scoring.kind === "profile" ? "Profile" : "Ladder"} scoring needs 2 dimensions or more.`
      );
  }
  if (scoring?.kind === "ladder") {
    if (!Number.isFinite(scoring.at) || scoring.at < range.min || scoring.at > range.max) {
      say(`The ladder's mark must sit on the scale, from ${range.min} to ${range.max}.`);
    }
    if (scoring.mode !== "unbroken" && scoring.mode !== "highest") {
      say('The ladder reads "unbroken" or "highest".');
    }
  } else if (scoring?.kind !== "mean" && scoring?.kind !== "profile") {
    say('Scoring is "mean", "profile" or "ladder".');
  }

  // Response floors.
  const min = inst.minResponses;
  if (!Number.isInteger(min) || min < 1 || min > L.maxResponses) {
    say(`The fewest answers must be a whole number from 1 to ${L.maxResponses}.`);
  } else if (inst.respondent === "self") {
    if (min !== 1) say("A check you answer alone shows from 1 answer.");
  } else if (min < MIN_SAMPLE.anonymous) {
    say(`A check others answer shows from ${MIN_SAMPLE.anonymous} answers or more.`);
  }
  if (inst.sensitive === true && !(min >= MIN_SAMPLE.psychSafety)) {
    say(`A sensitive check shows from ${MIN_SAMPLE.psychSafety} answers or more.`);
  }

  // The live round.
  if (out.length === 0) {
    const q = questionnaireOf(inst);
    const problem = questionnaireProblem(q);
    if (problem) say(`It can't run live: ${problem}`);
    const size = JSON.stringify(q).length;
    if (size > ASSESSMENT_WIRE_MAX) {
      say(`Its questions take ${size} characters on the wire, over ${ASSESSMENT_WIRE_MAX}.`);
    }
  }

  // The credit.
  if (inst.credit) {
    text(inst.credit.text, "The credit", L.about);
    if (inst.credit.url !== undefined && creditUrl(inst.credit) !== inst.credit.url.trim()) {
      say("The credit's link must be an https address.");
    }
  }

  // Placeholders.
  for (const t of texts) {
    if (t && hasPlaceholder(t)) {
      say(`"${t}" still holds a [placeholder].`);
      break;
    }
  }
  return out;
}
