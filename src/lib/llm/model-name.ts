/**
 * Which model answered. Every vendor names it in the reply: usually the one
 * asked for, sometimes that model's dated snapshot, and another model when the
 * vendor passes the request on. No imports.
 */

/** What names a snapshot at the end of an id: -2025-04-14, -20251001, -001 or -latest. */
const SNAPSHOT = /-(?:\d{4}-\d{2}-\d{2}|\d{3,8}|latest)$/;

/** The id without its snapshot: "gpt-4.1-2025-04-14" is a "gpt-4.1". */
export function undatedModel(id: string): string {
  return id.replace(SNAPSHOT, "");
}

function bareName(id: string): string {
  const name = id
    .trim()
    .toLowerCase()
    .replace(/^models\//, "");
  return undatedModel(name.replace(/-(?:preview|exp)(?:-\d{2}-\d{2,4})?$/, ""));
}

export interface AnsweringModel {
  /** The model to put a result under: the one that answered. */
  model: string;
  /** The model asked for, when another one answered. */
  requestedModel?: string;
  /** The snapshot the reply names, when it is one of the model asked for. */
  modelVersion?: string;
}

/** `named` is the model in the reply; without one, it's taken to be the one asked for. */
export function answeringModel(asked: string, named: string | undefined): AnsweringModel {
  const answered = named?.trim().replace(/^models\//, "");
  if (!answered || answered.toLowerCase() === asked.toLowerCase()) return { model: asked };
  if (bareName(answered) === bareName(asked)) return { model: asked, modelVersion: answered };
  return { model: answered, requestedModel: asked };
}
