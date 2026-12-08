/**
 * The Hiring Kit's ids, from one place: a plan's row ("hire_" plus 8, as the
 * workspace.hiring_plan CRUD mints them), and a competency's, question's or
 * stage's id inside a plan ("hc_", "hq_" or "hs_" plus 8). The page and
 * Amr's verbs both take new ids from here. Pure and server-safe.
 */

import { nanoid } from "nanoid";

/** A new plan's row id. */
export const newHiringPlanId = (): string => `hire_${nanoid(8)}`;

/** A new competency id. */
export const newCompetencyId = (): string => `hc_${nanoid(8)}`;

/** A new question id. */
export const newQuestionId = (): string => `hq_${nanoid(8)}`;

/** A new interview stage id. */
export const newStageId = (): string => `hs_${nanoid(8)}`;
