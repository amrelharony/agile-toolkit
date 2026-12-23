/**
 * Model ids the app used to offer that no longer work as named, from the
 * vendors' own lists on 23 December 2026:
 *   https://platform.claude.com/docs/en/about-claude/model-deprecations
 *   https://developers.openai.com/api/docs/deprecations
 *   https://aistudio.google.com/docs/deprecations
 *
 * They are kept here, out of the picker, because a key saved with one of them
 * stays as it is: the app says what happened to the model instead of showing
 * the vendor's bare 404. It imports nothing that reads the price table, so the
 * table can read it.
 */

import { undatedModel } from "./model-name";
import type { ProviderId } from "./types";

export interface RetiredModel {
  /**
   * The day the vendor stopped answering under this name (YYYY-MM-DD). Absent
   * when the name is on none of the vendor's lists.
   */
  on?: string;
  /** The model that answers instead, when the vendor passes the request on. */
  answeredBy?: string;
}

/**
 * Under a name without a date, which its snapshots share. A snapshot that ended
 * on another day than its model has an entry of its own.
 */
const RETIRED: Record<ProviderId, Readonly<Record<string, RetiredModel>>> = {
  anthropic: {
    "claude-sonnet-4-7": {},
    "claude-haiku-4-7": {},
    "claude-haiku-4-6": {},
    "claude-sonnet-4-5": { on: "2026-11-30" },
    "claude-3-7-sonnet": { on: "2026-02-19" },
  },
  openai: {
    "gpt-5": { on: "2026-12-11" },
    "gpt-5-mini": { on: "2026-12-11" },
    "gpt-5-nano": { on: "2026-12-11" },
    "gpt-4.1-nano": { on: "2026-10-23" },
    "o4-mini": { on: "2026-10-23" },
    o3: { on: "2026-12-11" },
    "o3-mini": { on: "2026-10-23" },
    "gpt-4o-2024-05-13": { on: "2026-10-23" },
  },
  gemini: {
    "gemini-3-pro": {},
    "gemini-3-flash": {},
    "gemini-2.5-pro": { on: "2026-12-01", answeredBy: "gemini-3.8-flash" },
    "gemini-2.5-flash": { on: "2026-12-01", answeredBy: "gemini-3.5-flash-lite" },
    "gemini-2.0-flash": { on: "2026-06-01" },
    "gemini-2.0-flash-lite": { on: "2026-06-01" },
    "gemini-1.5-pro": {},
  },
  // Zhipu's pages mark none of ours as gone.
  glm: {},
};

/** Also for a snapshot of a retired model, such as "gpt-5-mini-2025-08-07". */
export function retiredModel(provider: ProviderId, modelId: string): RetiredModel | undefined {
  const known = RETIRED[provider];
  const id = [modelId, undatedModel(modelId)].find((name) =>
    Object.prototype.hasOwnProperty.call(known, name)
  );
  return id === undefined ? undefined : known[id];
}

/** Every retired id of a provider, for the tests that keep them out of the picker. */
export function retiredModelIds(provider: ProviderId): string[] {
  return Object.keys(RETIRED[provider]);
}

/** The model that answers a request for `modelId` on that day (YYYY-MM-DD), when it's another one. */
export function answeredInstead(
  provider: ProviderId,
  modelId: string,
  on: string
): string | undefined {
  const gone = retiredModel(provider, modelId);
  return gone?.answeredBy && gone.on && on >= gone.on ? gone.answeredBy : undefined;
}
