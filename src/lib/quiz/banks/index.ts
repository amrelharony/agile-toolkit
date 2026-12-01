/**
 * Quiz's built-in question sets, without loading one: each set's id,
 * title, how many questions it holds and its topics (enough for a picker,
 * a topic filter and Amr's list_state), and a loader that imports a set's
 * module only when it is picked. 62 questions in all, our own words.
 *
 * `BUILT_IN_SETS` repeats each set's title, count and topics so this index
 * stays light; test/quiz/banks.test.ts pins them to the loaded sets.
 * Type imports only, and the loaders are dynamic imports, so nothing here
 * pulls a set into a page or an action file.
 */

import type { BuiltInSet } from "./types";

export type { BuiltInQuestion, BuiltInSet } from "./types";

/** Every built-in set's id, in the order a picker lists them. */
export const BUILT_IN_SET_IDS = [
  "scrum-guide",
  "scrum-in-practice",
  "product-ownership",
  "flow",
  "scrum-patterns",
] as const;

export type BuiltInSetId = (typeof BUILT_IN_SET_IDS)[number];

/** What a picker shows for a set before it loads. */
export interface BuiltInSetInfo {
  id: BuiltInSetId;
  title: string;
  /** How many questions it holds. */
  count: number;
  /** Its questions' topics, each once, in the order they first appear. */
  topics: readonly string[];
}

export const BUILT_IN_SETS: readonly BuiltInSetInfo[] = [
  {
    id: "scrum-guide",
    title: "The Scrum Guide",
    count: 20,
    topics: ["Theory and values", "Scrum Team", "Events", "Artifacts"],
  },
  {
    id: "scrum-in-practice",
    title: "Scrum in practice",
    count: 12,
    topics: [
      "Planning",
      "Daily Scrum",
      "Retrospective",
      "Roles",
      "Review",
      "Quality",
      "Backlog",
      "Events",
    ],
  },
  {
    id: "product-ownership",
    title: "Product ownership",
    count: 10,
    topics: ["Product Goal", "Backlog", "Stakeholders", "Value"],
  },
  {
    id: "flow",
    title: "Flow and forecasting",
    count: 10,
    topics: ["Work in progress", "Measures", "Forecasting"],
  },
  {
    id: "scrum-patterns",
    title: "Scrum patterns",
    count: 10,
    topics: ["Planning", "Teams", "Quality", "Improvement"],
  },
];

/** Each set's module, loaded on first use. */
const LOADERS: Readonly<Record<BuiltInSetId, () => Promise<{ set: BuiltInSet }>>> = {
  "scrum-guide": () => import("./scrum-guide"),
  "scrum-in-practice": () => import("./scrum-in-practice"),
  "product-ownership": () => import("./product-ownership"),
  flow: () => import("./flow"),
  "scrum-patterns": () => import("./scrum-patterns"),
};

/** Whether `v` is a built-in set's id. */
export function isBuiltInSetId(v: unknown): v is BuiltInSetId {
  return typeof v === "string" && (BUILT_IN_SET_IDS as readonly string[]).includes(v);
}

/** What the index knows about a set, or undefined for an id it doesn't hold. */
export function builtInSetInfo(id: string | null | undefined): BuiltInSetInfo | undefined {
  return BUILT_IN_SETS.find((s) => s.id === id);
}

/**
 * A built-in set, loading its module the first time (the bundler caches
 * it). Null for an id the index doesn't hold, or a module that holds
 * another set; a failed load rejects, so the caller can try again.
 */
export async function loadBuiltInSet(id: string | null | undefined): Promise<BuiltInSet | null> {
  if (!isBuiltInSetId(id)) return null;
  const { set } = await LOADERS[id]();
  return set?.id === id ? set : null;
}
