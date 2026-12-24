/**
 * The assessment engine's instrument types: a check's statements, their
 * scale, the dimensions they add up to, and how a round is read. Static
 * data in our own words, never stored (a round is `AssessmentRound` in
 * workspace-types). Pure: type imports only, so the CRUD (which reaches
 * this through `counts.ts`) loads nothing else.
 *
 * The versioning rule:
 *   - An item id is permanent and never reused.
 *   - A reworded item keeps its id only when its meaning and direction
 *     don't change. Anything else gets a new id.
 *   - Adding an item bumps `version`. Removing one bumps `version` and moves
 *     its id to `retiredItemIds`: old rounds keep its counts, the reader and
 *     the CRUD accept them, and scoring leaves them out.
 *   - The scale (its points and their values) never changes within an
 *     instrument id. A new scale is a new instrument id.
 *   - An older round is scored with the current items it has counts for;
 *     `RoundScore.versionDiffers` drives "Some questions changed since this
 *     round."
 */

import type { VoteScale } from "@/lib/realtime/vote-room/protocol";
import type { SectionCredit } from "@/lib/sectioned/model";
import type { AssessmentToolId } from "@/lib/stores/workspace-types";

/** A score range and what it means: the default for a dimension, or its own. */
export interface AssessmentBand {
  /** Inclusive; bands are half-open [min, max) except the last, which is closed. */
  min: number;
  max: number;
  /** At most ASSESSMENT_LIMITS.label characters. */
  label: string;
  /** At most ASSESSMENT_LIMITS.meaning characters. */
  meaning: string;
  /** A small thing to try, at most ASSESSMENT_LIMITS.next characters. */
  next?: string;
  /** A tool that helps, by id: one of ASSESSMENT_NEXT_TOOLS. */
  toolId?: string;
}

/** What a group of statements measures. */
export interface AssessmentDimension {
  /** DIMENSION_ID_RE; unique in its instrument. */
  id: string;
  /** At most ASSESSMENT_LIMITS.label characters. */
  label: string;
  /** At most ASSESSMENT_LIMITS.about characters. */
  about: string;
  /** Its own bands; otherwise the instrument's, else `defaultBands(scale)`. */
  bands?: readonly AssessmentBand[];
}

/** One statement people answer on the instrument's scale. */
export interface AssessmentItem {
  /** ITEM_ID_RE; permanent (the versioning rule). */
  id: string;
  /** At most ASSESSMENT_LIMITS.itemText (= VOTE_LIMITS.maxQuestionChars), our own words. */
  text: string;
  /** The dimension it counts towards, by id. */
  dimension: string;
  /** Worded the other way: agreeing means less, so it is scored min + max − the answer. */
  reversed?: boolean;
  /** At most ASSESSMENT_LIMITS.hint characters. */
  hint?: string;
  /** People may skip it. */
  optional?: boolean;
}

/** Who answers: a team about itself, one person about themselves, or raters about someone. */
export type AssessmentRespondent = "team" | "self" | "rater";

/** How a round's dimension scores are read. */
export type AssessmentScoring =
  /** A score per dimension. */
  | { kind: "mean" }
  /** "Most like" the highest dimension (stage models); ties list all. */
  | { kind: "profile" }
  /**
   * Ordered dimensions reached at `at` or above: "unbroken" gives the last of
   * the run from the first dimension on, "highest" the last one reached.
   */
  | { kind: "ladder"; at: number; mode: "unbroken" | "highest" };

export interface AssessmentInstrument {
  /** INSTRUMENT_ID_RE (at most 40 characters). */
  id: string;
  /** Whole, from 1; bumped whenever an item is added or removed. */
  version: number;
  toolId: AssessmentToolId;
  /** At most ASSESSMENT_LIMITS.name characters. */
  name: string;
  /** At most ASSESSMENT_LIMITS.about characters. */
  about: string;
  /** When to pick it, at most ASSESSMENT_LIMITS.useWhen characters. */
  useWhen: string;
  /** How long it takes ("5 minutes"), at most ASSESSMENT_LIMITS.time characters. */
  time?: string;
  /** A grouping label in the picker, at most ASSESSMENT_LIMITS.family characters. */
  family: string;
  respondent: AssessmentRespondent;
  /** Where it comes from: text only where the owner cleared it (D5); https links only. */
  credit?: SectionCredit;
  /**
   * SCALE_ID_RE; 2–11 points, whole values strictly ascending in −100..100,
   * labels at most ASSESSMENT_LIMITS.label characters.
   */
  scale: VoteScale;
  /** 1 to ASSESSMENT_LIMITS.dimensions. */
  dimensions: readonly AssessmentDimension[];
  /** ASSESSMENT_LIMITS.minItems to .items. */
  items: readonly AssessmentItem[];
  /** Items removed in a later version: their counts are kept for old rounds, never scored. */
  retiredItemIds?: readonly string[];
  /** The default for dimensions without their own; else `defaultBands(scale)`. */
  bands?: readonly AssessmentBand[];
  /** Also show the mean of the dimensions. */
  overall?: boolean;
  /**
   * From the band that starts here up, every statement of a dimension must
   * hold too, give or take one person's step: a mean that one weak statement
   * hides in reads in the band below (Fluency zones, where a zone needs all
   * of its skills).
   */
  everyItem?: number;
  scoring: AssessmentScoring;
  /**
   * The fewest answers before anything shows: 1 for a self check; at least
   * MIN_SAMPLE.anonymous (3) for team and rater checks; at least
   * MIN_SAMPLE.psychSafety (5) for a sensitive one.
   */
  minResponses: number;
  /** Conflict, safety or a single person's feedback: minN 5, paper-only counts, asked once. */
  sensitive?: boolean;
  /** False keeps it out of pickers (`_sample`). */
  listed?: boolean;
}

/**
 * What the catalog knows about an instrument without loading it: enough for
 * the CRUD to check a round and for a reader to floor it. `metaOf` builds it
 * from the instrument, and the catalog test pins the two together.
 */
export interface InstrumentMeta {
  id: string;
  version: number;
  toolId: AssessmentToolId;
  name: string;
  respondent: AssessmentRespondent;
  /** How many points its scale has (each count array's length). */
  points: number;
  itemIds: readonly string[];
  retiredItemIds: readonly string[];
  minResponses: number;
  listed: boolean;
  sensitive: boolean;
}

/** An instrument's id: lower case, digits and dashes, at most 40 characters (`_` may lead). */
export const INSTRUMENT_ID_RE = /^[a-z_][a-z0-9-]{1,39}$/;
/** A dimension's id. */
export const DIMENSION_ID_RE = /^[a-z][a-z0-9-]{0,23}$/;
/** An item's id (current or retired). */
export const ITEM_ID_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;
/** A scale's id. */
export const SCALE_ID_RE = /^[a-z][a-z0-9-]{0,23}$/;

/**
 * The caps `instrumentProblems` checks. The ones that mirror another cap
 * are pinned to it by test/assessments/instrument.test.ts: `items` to
 * TOOL_LIST_MAX.assessmentItems and VOTE_LIMITS.maxQuestions, `dimensions`
 * to TOOL_LIST_MAX.assessmentDimensions, the text caps to the vote room's,
 * `maxResponses` to VOTE_LIMITS.maxTallyBallots and the response floors to
 * MIN_SAMPLE. Plain numbers here, so this module imports no values.
 */
export const ASSESSMENT_LIMITS = {
  instrumentId: 40,
  name: 60,
  about: 300,
  useWhen: 200,
  time: 40,
  family: 30,
  /** A dimension's, a band's and a scale point's label. */
  label: 40,
  dimensionAbout: 200,
  meaning: 200,
  next: 200,
  itemText: 200,
  hint: 200,
  dimensions: 12,
  minItems: 2,
  items: 32,
  minPoints: 2,
  maxPoints: 11,
  minPointValue: -100,
  maxPointValue: 100,
  minBands: 2,
  maxBands: 6,
  /** People in one round (the count entry's cap). */
  maxResponses: 999,
  /** A team or rater check's floor. */
  minResponsesTeam: 3,
  /** A sensitive check's floor. */
  minResponsesSensitive: 5,
} as const;

/**
 * A stored round's caps (`AssessmentRound` in workspace-types): what
 * `readAssessmentRound` cuts to and the CRUD refuses past. `note` is
 * TOOL_TEXT_MAX.text and `focus` TOOL_LIST_MAX.assessmentFocus, pinned by
 * test/assessments/rounds.test.ts.
 */
export const ASSESSMENT_ROUND_MAX = {
  id: 64,
  instrumentId: 40,
  name: 80,
  subject: 40,
  pairId: 40,
  sprintId: 64,
  note: 1000,
  summaryText: 600,
  focus: 3,
  focusText: 200,
  /** A focus line's dimension id. */
  focusDimensionId: 40,
  questions: 3,
  questionText: 200,
  /** A round's or a focus line's sends. */
  links: 50,
} as const;
