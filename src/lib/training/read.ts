/**
 * Training plans as other code reads them: the Community of Practice Kit
 * (which plans a topic has), the next steps, and the Training Planner's own
 * reader (normalizeTrainingPlan in lib/training/model.ts builds on it).
 *
 * `readTrainingPlans` reads shape only: it drops a row with no id or no
 * title, makes the lists lists, and reads the fields other tools rely on
 * safely: the title, the next delivery's day, the community and the Team
 * Skills Matrix skill it is for, where it came from, and each open
 * question's links. The modules, parts and deliveries are the chain's to read.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * no zod, and frozen. Its exports and their shapes never change.
 */

import {
  HANDOFF_ROUTE_IDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type HandoffRef,
  type HandoffRouteId,
  type TrainingPlan,
  type TrainingQuestion,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

/** A training plan's title, at most this many characters. */
const TITLE_MAX = 200;
/** An open question, at most this many characters. */
const QUESTION_MAX = 500;
/** The tool a plan made from a community topic names in its sourceRef. */
const COMMUNITY_TOOL = "community-of-practice";

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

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

/** A hand-off source with a tool and an id (and a document, when it names one), or undefined. */
function ref(raw: unknown): HandoffRef | undefined {
  if (!isRow(raw) || typeof raw.tool !== "string" || typeof raw.id !== "string") return undefined;
  if (!raw.tool || !raw.id) return undefined;
  return {
    tool: raw.tool,
    id: raw.id,
    ...(typeof raw.doc === "string" && raw.doc ? { doc: raw.doc } : {}),
  };
}

const shortId = (v: unknown): string | undefined =>
  typeof v === "string" && v !== "" ? cutText(v, TOOL_TEXT_MAX.short) : undefined;

function readQuestions(raw: unknown): TrainingQuestion[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter(
      (q): q is Row =>
        isRow(q) && typeof q.id === "string" && q.id !== "" && typeof q.text === "string"
    )
    .map((q) => {
      const sentTo = links(q.sentTo);
      return {
        id: q.id as string,
        text: cutText(q.text as string, QUESTION_MAX),
        ...(sentTo ? { sentTo } : {}),
      };
    })
    .slice(0, TOOL_LIST_MAX.trainingQuestions);
}

function readPlan(raw: unknown): TrainingPlan | null {
  if (!isRow(raw) || typeof raw.id !== "string" || raw.id === "") return null;
  if (typeof raw.title !== "string" || raw.title.trim() === "") return null;
  // The other fields (who it's for, the time, the modules' contents) stay as
  // stored: normalizeTrainingPlan reads them.
  const {
    date,
    communityId: community,
    skillId: skill,
    sourceRef: from,
    questions: asked,
    deliveries,
    ...rest
  } = raw;
  const communityId = shortId(community);
  const skillId = shortId(skill);
  const sourceRef = ref(from);
  const questions = readQuestions(asked);
  return {
    ...(rest as Partial<TrainingPlan>),
    id: raw.id,
    title: cutText(raw.title, TITLE_MAX),
    objectives: Array.isArray(raw.objectives) ? (raw.objectives as TrainingPlan["objectives"]) : [],
    modules: Array.isArray(raw.modules) ? (raw.modules as TrainingPlan["modules"]) : [],
    ...(Array.isArray(deliveries)
      ? { deliveries: deliveries as NonNullable<TrainingPlan["deliveries"]> }
      : {}),
    ...(isDay(date) ? { date } : {}),
    ...(communityId ? { communityId } : {}),
    ...(skillId ? { skillId } : {}),
    ...(sourceRef ? { sourceRef } : {}),
    ...(questions ? { questions } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** The training plans that read, in order: a row with no id or no title is dropped. */
export function readTrainingPlans(raw: unknown): TrainingPlan[] {
  return Array.isArray(raw) ? raw.map(readPlan).filter((p): p is TrainingPlan => p !== null) : [];
}

/** The plans that aren't example data (examples are never counted, sent or offered). */
export function realPlans(plans: readonly TrainingPlan[]): TrainingPlan[] {
  return plans.filter((p) => !isExampleId(p.id));
}

/**
 * The plans made from a community topic (their sourceRef names the
 * Community of Practice Kit and the topic), in order. Read the plans
 * through readTrainingPlans first, and realPlans to leave examples out.
 */
export function plansFromTopic(plans: readonly TrainingPlan[], topicId: string): TrainingPlan[] {
  if (!topicId) return [];
  return plans.filter((p) => p.sourceRef?.tool === COMMUNITY_TOOL && p.sourceRef.id === topicId);
}
