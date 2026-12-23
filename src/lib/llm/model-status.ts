/**
 * What the app says about a model that's gone, on its way out, or answered by
 * another one. In one place, so AI settings, the run panel and the Token-Cost
 * Tracker tell the same story. Each text states the fact only; the caller adds
 * what to do about it.
 */

import { todayLocalISO } from "@/lib/utils/formatters";
import { findModel, PROVIDER_META } from "./pricing";
import { retiredModel } from "./retired-models";
import type { ProviderId } from "./types";

/** "2026-12-11" as "11 December 2026", in the same words for every reader. */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface ModelStatus {
  /**
   * gone: the vendor no longer answers under this name (or never did).
   * passed-on: another model answers.
   * ending: it still works, and its last day is known.
   */
  kind: "gone" | "passed-on" | "ending";
  text: string;
}

/** What we know about a model beyond "it works", or null. */
export function modelStatus(
  provider: ProviderId,
  modelId: string,
  today: string = todayLocalISO()
): ModelStatus | null {
  const { company } = PROVIDER_META[provider];
  const gone = retiredModel(provider, modelId);
  if (gone) {
    if (!gone.on) {
      return { kind: "gone", text: `${modelId} isn't on ${company}'s list of models.` };
    }
    if (gone.answeredBy) {
      return {
        kind: "passed-on",
        text: `Since ${longDate(gone.on)}, ${company} answers requests for ${modelId} with ${gone.answeredBy}.`,
      };
    }
    return { kind: "gone", text: `${company} shut ${modelId} down on ${longDate(gone.on)}.` };
  }
  const endsOn = findModel(provider, modelId)?.endsOn;
  if (!endsOn) return null;
  return today < endsOn
    ? { kind: "ending", text: `${company} shuts ${modelId} down on ${longDate(endsOn)}.` }
    : { kind: "gone", text: `${company} shut ${modelId} down on ${longDate(endsOn)}.` };
}

/** What to say when the provider answered that it has no such model for this key. */
export function modelRefusedText(
  provider: ProviderId,
  modelId: string,
  today: string = todayLocalISO()
): string {
  const status = modelStatus(provider, modelId, today);
  if (status?.kind === "gone") return status.text;
  return `${PROVIDER_META[provider].name} doesn't offer ${modelId} to this key. It may be retired.`;
}
