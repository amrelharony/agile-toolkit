/**
 * Every assessment instrument the toolkit has, without loading one: each
 * one's catalog meta (enough for the CRUD to check a round and for a reader
 * to floor it), and a loader that imports its module on first use. Pages
 * call `loadInstrument`, never an instrument module: the lesson "never pull
 * a template set into a page".
 *
 * Add-only and alphabetical by id, one instrument per entry, so parallel
 * PRs merge cleanly. An instrument needs:
 *   1. its file under `instruments/`, exporting `instrument`;
 *   2. its meta in ASSESSMENT_CATALOG and its line in LOADERS, here;
 *   3. its line in `catalog.server.ts`.
 * test/assessments/catalog.test.ts pins every meta to its loaded instrument
 * (`metaOf`) and the two catalogs to the same ids.
 *
 * Imports only `types.ts`: the CRUD imports this module, so it reaches no
 * instrument (the loaders are dynamic imports, which load nothing until
 * called), no zod, React, realtime code or the vote room's protocol
 * (test/assessments/boundary.test.ts).
 */

import type { AssessmentToolId } from "@/lib/stores/workspace-types";
import type { AssessmentInstrument, InstrumentMeta } from "./types";

type MetaFields = Omit<InstrumentMeta, "retiredItemIds" | "listed" | "sensitive"> &
  Partial<Pick<InstrumentMeta, "retiredItemIds" | "listed" | "sensitive">>;

/** A meta with its defaults: no retired items, listed, not sensitive. */
const meta = (m: MetaFields): InstrumentMeta =>
  Object.freeze({
    ...m,
    itemIds: Object.freeze([...m.itemIds]),
    retiredItemIds: Object.freeze([...(m.retiredItemIds ?? [])]),
    listed: m.listed ?? true,
    sensitive: m.sensitive ?? false,
  });

/** Every instrument's meta, alphabetical by id. */
export const ASSESSMENT_CATALOG: readonly InstrumentMeta[] = Object.freeze([
  meta({
    id: "_sample",
    version: 2,
    toolId: "team-assessments",
    name: "Sample check",
    respondent: "team",
    points: 5,
    itemIds: ["focus-goal", "focus-split", "help-ask", "help-offer", "pace-steady", "pace-rush"],
    retiredItemIds: ["pace-late"],
    minResponses: 3,
    listed: false,
  }),
  meta({
    id: "feedback-any-role",
    version: 1,
    toolId: "feedback-studio",
    name: "Feedback for any role",
    respondent: "rater",
    points: 5,
    itemIds: ["c1", "s1", "l1", "p1", "g1", "t1"],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "feedback-lead",
    version: 1,
    toolId: "feedback-studio",
    name: "Feedback for a lead",
    respondent: "rater",
    points: 5,
    itemIds: ["c1", "c2", "s1", "l1", "p1", "g1", "g2", "ld1", "ld2"],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "feedback-product-owner",
    version: 1,
    toolId: "feedback-studio",
    name: "Feedback for a Product Owner",
    respondent: "rater",
    points: 5,
    itemIds: ["c1", "c2", "l1", "l2", "p1", "g2", "po1", "po2"],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "feedback-scrum-master",
    version: 1,
    toolId: "feedback-studio",
    name: "Feedback for a Scrum Master",
    respondent: "rater",
    points: 5,
    itemIds: ["c2", "s1", "s2", "l1", "p1", "t1", "t2", "sm1", "sm2"],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "feedback-teammate",
    version: 1,
    toolId: "feedback-studio",
    name: "Feedback for a teammate",
    respondent: "rater",
    points: 5,
    itemIds: ["s1", "l1", "l2", "p1", "g1", "t1", "tm1", "tm2"],
    minResponses: 5,
    sensitive: true,
  }),
]);

/** Each instrument's module, loaded on first use; alphabetical by id, one line each. */
const LOADERS: Readonly<Record<string, () => Promise<{ instrument: AssessmentInstrument }>>> = {
  _sample: () => import("./instruments/_sample"),
  "feedback-any-role": () => import("./instruments/feedback-any-role"),
  "feedback-lead": () => import("./instruments/feedback-lead"),
  "feedback-product-owner": () => import("./instruments/feedback-product-owner"),
  "feedback-scrum-master": () => import("./instruments/feedback-scrum-master"),
  "feedback-teammate": () => import("./instruments/feedback-teammate"),
};

const BY_ID = new Map(ASSESSMENT_CATALOG.map((m) => [m.id, m]));

/** An instrument's meta, or undefined for an id the catalog doesn't hold. */
export function instrumentMeta(id: string | null | undefined): InstrumentMeta | undefined {
  return typeof id === "string" ? BY_ID.get(id) : undefined;
}

/**
 * The instruments a tool offers, in catalog order: its listed ones, or with
 * `all`, the unlisted ones too.
 */
export function instrumentsFor(
  toolId: AssessmentToolId,
  opts: { all?: boolean } = {}
): InstrumentMeta[] {
  return ASSESSMENT_CATALOG.filter((m) => m.toolId === toolId && (opts.all || m.listed));
}

/** The ids LOADERS can load (the catalog test checks they are the catalog's). */
export function loadableInstrumentIds(): string[] {
  return Object.keys(LOADERS);
}

/**
 * An instrument, loading its module the first time (the bundler caches
 * it). Null for an id the catalog doesn't hold, or a module that holds
 * another instrument; a failed load rejects, so the caller can try again.
 */
export async function loadInstrument(
  id: string | null | undefined
): Promise<AssessmentInstrument | null> {
  if (typeof id !== "string" || !BY_ID.has(id) || !Object.hasOwn(LOADERS, id)) return null;
  const { instrument } = await LOADERS[id]();
  return instrument?.id === id ? instrument : null;
}
