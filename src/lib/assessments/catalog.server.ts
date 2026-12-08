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
import { instrument as aiCapabilities } from "./instruments/ai-capabilities";
import { instrument as conflictLevel } from "./instruments/conflict-level";
import { instrument as feedbackAnyRole } from "./instruments/feedback-any-role";
import { instrument as feedbackLead } from "./instruments/feedback-lead";
import { instrument as feedbackProductOwner } from "./instruments/feedback-product-owner";
import { instrument as feedbackScrumMaster } from "./instruments/feedback-scrum-master";
import { instrument as feedbackTeammate } from "./instruments/feedback-teammate";
import { instrument as fiveLayers } from "./instruments/five-layers";
import { instrument as fluencyZones } from "./instruments/fluency-zones";
import { instrument as manifesto } from "./instruments/manifesto";
import { instrument as smCompetency } from "./instruments/sm-competency";
import { instrument as teamConditions } from "./instruments/team-conditions";
import { instrument as teamDynamics } from "./instruments/team-dynamics";
import { instrument as teamJourney } from "./instruments/team-journey";
import { instrument as teamLoad } from "./instruments/team-load";
import { instrument as teamStage } from "./instruments/team-stage";
import { instrument as westrum } from "./instruments/westrum";
import { instrument as zombieScrum } from "./instruments/zombie-scrum";
import { instrument as zombieScrumOutside } from "./instruments/zombie-scrum-outside";

/** Every instrument by id. */
export const INSTRUMENTS: Readonly<Record<string, AssessmentInstrument>> = Object.freeze({
  _sample: sample,
  "ai-capabilities": aiCapabilities,
  "conflict-level": conflictLevel,
  "feedback-any-role": feedbackAnyRole,
  "feedback-lead": feedbackLead,
  "feedback-product-owner": feedbackProductOwner,
  "feedback-scrum-master": feedbackScrumMaster,
  "feedback-teammate": feedbackTeammate,
  "five-layers": fiveLayers,
  "fluency-zones": fluencyZones,
  manifesto: manifesto,
  "sm-competency": smCompetency,
  "team-conditions": teamConditions,
  "team-dynamics": teamDynamics,
  "team-journey": teamJourney,
  "team-load": teamLoad,
  "team-stage": teamStage,
  westrum: westrum,
  "zombie-scrum": zombieScrum,
  "zombie-scrum-outside": zombieScrumOutside,
});

/** An instrument by id, or null for one the catalog doesn't hold. */
export function serverInstrument(id: string | null | undefined): AssessmentInstrument | null {
  return typeof id === "string" && Object.hasOwn(INSTRUMENTS, id) ? INSTRUMENTS[id] : null;
}
