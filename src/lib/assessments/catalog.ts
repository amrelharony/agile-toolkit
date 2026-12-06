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
    id: "ai-capabilities",
    version: 1,
    toolId: "team-assessments",
    name: "AI capabilities",
    respondent: "team",
    points: 5,
    itemIds: [
      "stance-1",
      "data-1",
      "internal-1",
      "versions-1",
      "batches-1",
      "users-1",
      "platform-1",
      "stance-2",
      "data-2",
      "internal-2",
      "versions-2",
      "batches-2",
      "users-2",
      "platform-2",
    ],
    minResponses: 3,
  }),
  meta({
    id: "conflict-level",
    version: 1,
    toolId: "team-assessments",
    name: "Levels of conflict",
    respondent: "self",
    points: 3,
    itemIds: [
      "l1-1",
      "l2-1",
      "l3-1",
      "l4-1",
      "l5-1",
      "l1-2",
      "l2-2",
      "l3-2",
      "l4-2",
      "l5-2",
      "l1-3",
      "l2-3",
      "l3-3",
      "l4-3",
      "l5-3",
    ],
    minResponses: 1,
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
  meta({
    id: "five-layers",
    version: 1,
    toolId: "team-assessments",
    name: "Five layers of teamwork",
    respondent: "team",
    points: 5,
    itemIds: [
      "trust-1",
      "debate-1",
      "commit-1",
      "account-1",
      "results-1",
      "trust-2",
      "debate-2",
      "commit-2",
      "account-2",
      "results-2",
      "trust-3",
      "debate-3",
      "commit-3",
      "account-3",
      "results-3",
    ],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "fluency-zones",
    version: 1,
    toolId: "team-assessments",
    name: "Fluency zones",
    respondent: "team",
    points: 4,
    itemIds: [
      "focusing-1",
      "delivering-1",
      "optimizing-1",
      "strengthening-1",
      "focusing-2",
      "delivering-2",
      "optimizing-2",
      "strengthening-2",
      "focusing-3",
      "delivering-3",
      "optimizing-3",
      "strengthening-3",
    ],
    minResponses: 3,
  }),
  meta({
    id: "manifesto",
    version: 1,
    toolId: "team-assessments",
    name: "Manifesto check",
    respondent: "team",
    points: 5,
    itemIds: [
      "values-1",
      "principles-1",
      "values-2",
      "principles-2",
      "values-3",
      "principles-3",
      "values-4",
      "principles-4",
      "principles-5",
      "principles-6",
      "principles-7",
      "principles-8",
      "principles-9",
      "principles-10",
      "principles-11",
      "principles-12",
    ],
    minResponses: 3,
  }),
  meta({
    id: "sm-competency",
    version: 1,
    toolId: "sm-growth",
    name: "Scrum Master self-check",
    respondent: "self",
    points: 5,
    itemIds: [
      "emp-visible",
      "emp-explain",
      "emp-evidence",
      "emp-adapt",
      "evt-purpose",
      "evt-timebox",
      "evt-quiet",
      "evt-outcome",
      "self-assign",
      "self-questions",
      "self-conflict",
      "self-skills",
      "done-shared",
      "done-hold",
      "done-revisit",
      "done-debt",
      "clear-track",
      "clear-escalate",
      "clear-protect",
      "clear-coach",
      "prod-goal",
      "prod-backlog",
      "prod-stakeholders",
      "prod-refine",
      "org-teach",
      "org-barriers",
      "org-network",
      "org-measures",
      "refl-feedback",
      "refl-learn",
      "refl-try",
      "refl-notes",
    ],
    minResponses: 1,
  }),
  meta({
    id: "team-conditions",
    version: 1,
    toolId: "team-assessments",
    name: "Six team conditions",
    respondent: "team",
    points: 5,
    itemIds: [
      "real-1",
      "direction-1",
      "structure-1",
      "context-1",
      "coaching-1",
      "people-1",
      "real-2",
      "direction-2",
      "structure-2",
      "context-2",
      "coaching-2",
      "people-2",
    ],
    minResponses: 3,
  }),
  meta({
    id: "team-dynamics",
    version: 1,
    toolId: "team-assessments",
    name: "Team dynamics",
    respondent: "team",
    points: 5,
    itemIds: [
      "depend-1",
      "clarity-1",
      "meaning-1",
      "impact-1",
      "depend-2",
      "clarity-2",
      "meaning-2",
      "impact-2",
      "depend-3",
      "clarity-3",
      "meaning-3",
      "impact-3",
    ],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "team-journey",
    version: 1,
    toolId: "team-assessments",
    name: "Team journey",
    respondent: "team",
    points: 5,
    itemIds: [
      "purpose-1",
      "trust-1",
      "goals-1",
      "commitment-1",
      "doing-1",
      "flow-1",
      "renewal-1",
      "purpose-2",
      "trust-2",
      "goals-2",
      "commitment-2",
      "doing-2",
      "flow-2",
      "renewal-2",
    ],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "team-load",
    version: 1,
    toolId: "team-topologies",
    name: "Team load check",
    respondent: "team",
    points: 5,
    itemIds: [
      "areas",
      "learning",
      "experts",
      "waiting",
      "switching",
      "interruptions",
      "toil",
      "incidents",
    ],
    minResponses: 3,
  }),
  meta({
    id: "team-stage",
    version: 1,
    toolId: "team-assessments",
    name: "Team stage",
    respondent: "team",
    points: 5,
    itemIds: [
      "forming-1",
      "storming-1",
      "norming-1",
      "performing-1",
      "forming-2",
      "storming-2",
      "norming-2",
      "performing-2",
      "forming-3",
      "storming-3",
      "norming-3",
      "performing-3",
    ],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "westrum",
    version: 1,
    toolId: "team-assessments",
    name: "Culture check",
    respondent: "team",
    points: 7,
    itemIds: ["info-1", "messengers-1", "risks-1", "bridging-1", "failure-1", "ideas-1"],
    minResponses: 5,
    sensitive: true,
  }),
  meta({
    id: "zombie-scrum",
    version: 1,
    toolId: "team-assessments",
    name: "Zombie Scrum check",
    respondent: "team",
    points: 5,
    itemIds: [
      "needs-1",
      "release-1",
      "learning-1",
      "autonomy-1",
      "needs-2",
      "release-2",
      "learning-2",
      "autonomy-2",
      "needs-3",
      "release-3",
      "learning-3",
      "autonomy-3",
      "needs-4",
      "release-4",
      "learning-4",
      "autonomy-4",
    ],
    minResponses: 3,
  }),
  meta({
    id: "zombie-scrum-outside",
    version: 1,
    toolId: "team-assessments",
    name: "Zombie Scrum check: stakeholders",
    respondent: "team",
    points: 5,
    itemIds: [
      "needs-s1",
      "release-s1",
      "learning-s1",
      "autonomy-s1",
      "needs-s2",
      "release-s2",
      "learning-s2",
      "autonomy-s2",
    ],
    minResponses: 3,
    listed: false,
  }),
]);

/** Each instrument's module, loaded on first use; alphabetical by id, one line each. */
const LOADERS: Readonly<Record<string, () => Promise<{ instrument: AssessmentInstrument }>>> = {
  _sample: () => import("./instruments/_sample"),
  "ai-capabilities": () => import("./instruments/ai-capabilities"),
  "conflict-level": () => import("./instruments/conflict-level"),
  "feedback-any-role": () => import("./instruments/feedback-any-role"),
  "feedback-lead": () => import("./instruments/feedback-lead"),
  "feedback-product-owner": () => import("./instruments/feedback-product-owner"),
  "feedback-scrum-master": () => import("./instruments/feedback-scrum-master"),
  "feedback-teammate": () => import("./instruments/feedback-teammate"),
  "five-layers": () => import("./instruments/five-layers"),
  "fluency-zones": () => import("./instruments/fluency-zones"),
  manifesto: () => import("./instruments/manifesto"),
  "sm-competency": () => import("./instruments/sm-competency"),
  "team-conditions": () => import("./instruments/team-conditions"),
  "team-dynamics": () => import("./instruments/team-dynamics"),
  "team-journey": () => import("./instruments/team-journey"),
  "team-load": () => import("./instruments/team-load"),
  "team-stage": () => import("./instruments/team-stage"),
  westrum: () => import("./instruments/westrum"),
  "zombie-scrum": () => import("./instruments/zombie-scrum"),
  "zombie-scrum-outside": () => import("./instruments/zombie-scrum-outside"),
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
