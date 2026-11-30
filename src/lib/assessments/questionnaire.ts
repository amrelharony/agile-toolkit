/**
 * An instrument's live-round questionnaire (the vote kit's `Questionnaire`),
 * on its own so the answer forms (a self check, the pass-the-phone round)
 * build it without loading the vote room's protocol or the sectioned kit
 * that `instrument.ts` checks instruments with. `instrument.ts` re-exports
 * it. Type imports aside, it reads only `counts.ts`'s id rule and
 * `cutText`.
 */

import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import { cutText } from "@/lib/utils/cut-text";
import { questionnaireIdOf } from "./counts";
import type { AssessmentInstrument } from "./types";

/**
 * A questionnaire title's cap, VOTE_LIMITS.maxTitleChars (pinned to it by
 * test/assessments/instrument.test.ts): a plain number, so this module
 * imports no protocol value.
 */
export const QUESTIONNAIRE_TITLE_MAX = 120;

/**
 * The questionnaire a live round, the count entry and the pass-the-phone
 * form ask: the instrument's items in order, on its scale, with the id
 * `questionnaireIdOf(inst)` ("team-stage:v2"), which fits the vote room's
 * id rule. `title` (Feedback Studio's "Feedback for …") replaces the name
 * and is cut to QUESTIONNAIRE_TITLE_MAX.
 */
export function questionnaireOf(
  inst: AssessmentInstrument,
  opts: { title?: string } = {}
): Questionnaire {
  const title = (opts.title ?? "").trim() || inst.name;
  return {
    id: questionnaireIdOf(inst),
    title: cutText(title, QUESTIONNAIRE_TITLE_MAX),
    scale: {
      id: inst.scale.id,
      points: inst.scale.points.map((p) => ({ value: p.value, label: p.label })),
    },
    questions: inst.items.map((item) => ({
      id: item.id,
      text: item.text,
      ...(item.hint ? { hint: item.hint } : {}),
      ...(item.optional ? { optional: true } : {}),
    })),
  };
}
