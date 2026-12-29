import {
  AGREEMENT,
  COINS,
  FACES,
  FEELING_FACES,
  HANDS,
  LIGHTS,
  REASONS,
  SIGNALS,
  THUMBS,
} from "@/lib/ink/drawings/options/vote-room";
import type { InkDrawing } from "@/lib/ink/types";
import type { VoteScale } from "@/lib/realtime/vote-room/protocol";

/**
 * What each answer of a round looks like: a hand for every step of a fist of
 * five, a face for a mood. Worked out from what the sheet says it is, so the
 * phones, the host and a saved round draw the same thing.
 *
 * Every answer has a picture or none does, and a scale or a list in the host's
 * own words has none. Neither has a survey with statements worded both ways
 * (Psych Safety): a smile on "Strongly agree" would be wrong for half of them.
 *
 * A Quick Vote sheet is told by its id (`qv:<preset>`, lib/quick-vote/sheets.ts),
 * written out here: self checks and paper rounds use these forms too, and must
 * not load the formats or the live protocol for a picture (a pair round's art is
 * in ./pair-art.ts for the same reason).
 */
export type AnswerArt = readonly InkDrawing[] | null;

function each(set: readonly InkDrawing[], places: readonly number[]): AnswerArt {
  const art = places.map((i) => set[i]);
  return art.length > 0 && art.every(Boolean) ? art : null;
}

/** One picture per point of a scale round's scale, or null. */
export function scaleArt(sheetId: string, scale: VoteScale): AnswerArt {
  const values = scale.points.map((p) => p.value);
  const fromOne = values.map((v) => v - 1);
  switch (sheetId) {
    case "qv:fist-of-five":
    case "qv:confidence":
      return each(HANDS, values);
    case "qv:roti":
      return each(COINS, values);
    case "qv:safety-check":
      return each(FACES, fromOne);
  }
  if (sheetId === "mood-tracker" || scale.id === "cop-agree") return each(FACES, fromOne);
  if (scale.id === "health-light") return each(LIGHTS, values);
  return null;
}

/** The wheel's core feelings, as `FEELING_FACES` draws them. */
const CORE_FEELINGS = ["Glad", "Calm", "Sad", "Worried", "Cross", "Surprised"];

/** One picture per option of a choice round, or null. */
export function choiceArt(sheet: { id: string; options: readonly { text: string }[] }): AnswerArt {
  const all = (set: readonly InkDrawing[]) => (set.length === sheet.options.length ? set : null);
  switch (sheet.id) {
    case "qv:roman":
      return all(THUMBS);
    case "qv:consent":
      return all(AGREEMENT);
    case "qv:elmo":
      return all(SIGNALS);
    case "qv:esvp":
      return all(REASONS);
    case "qv:feelings":
      // The core feelings only: six finer words for one of them share its face.
      return each(
        FEELING_FACES,
        sheet.options.map((o) => CORE_FEELINGS.indexOf(o.text))
      );
    default:
      return null;
  }
}
