import "server-only";

/**
 * Every assessment instrument, loaded statically, for the server only: the
 * AI summary's prompt reads an instrument's name, description and statement
 * texts from here by id, never from the browser. The same ids as
 * `catalog.ts` (test/assessments/catalog.test.ts).
 *
 * Add-only and alphabetical by id: one import line and one entry line per
 * instrument.
 */

import type { AssessmentInstrument } from "./types";
import { instrument as sample } from "./instruments/_sample";
import { instrument as feedbackAnyRole } from "./instruments/feedback-any-role";
import { instrument as feedbackLead } from "./instruments/feedback-lead";
import { instrument as feedbackProductOwner } from "./instruments/feedback-product-owner";
import { instrument as feedbackScrumMaster } from "./instruments/feedback-scrum-master";
import { instrument as feedbackTeammate } from "./instruments/feedback-teammate";

/** Every instrument by id. */
export const INSTRUMENTS: Readonly<Record<string, AssessmentInstrument>> = Object.freeze({
  _sample: sample,
  "feedback-any-role": feedbackAnyRole,
  "feedback-lead": feedbackLead,
  "feedback-product-owner": feedbackProductOwner,
  "feedback-scrum-master": feedbackScrumMaster,
  "feedback-teammate": feedbackTeammate,
});

/** An instrument by id, or null for one the catalog doesn't hold. */
export function serverInstrument(id: string | null | undefined): AssessmentInstrument | null {
  return typeof id === "string" && Object.hasOwn(INSTRUMENTS, id) ? INSTRUMENTS[id] : null;
}
