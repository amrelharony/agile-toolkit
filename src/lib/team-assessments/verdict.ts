/**
 * The sentence above a team check's results (the tools plan's P3.1): each
 * check read its own way. Five layers and Team journey walk their ladder
 * from the base; Team stage names the stage that sounds most like the
 * team; Fluency zones lists the fluent, usual and not-yet zones in the
 * model's order, with the skills that hold a zone back (the team picks the
 * zone it needs, so never "first" or "next");
 * the Culture check leans to a band; the Manifesto check names its lowest
 * statement; the stakeholders' Zombie Scrum set names its weakest area
 * "from outside"; Levels of conflict names the highest level whose signals
 * show, or the one signal of harm that reaches it; the rest name their
 * lowest dimension. Scores print as the
 * engine's views print them ("3.25 of 5"), and ties fall to dimension
 * order.
 *
 * Pure: it takes the loaded instrument and its score, and imports none.
 */

import { scoreText } from "@/lib/assessments/format";
import type { DimensionScore, RoundScore } from "@/lib/assessments/score";
import { ASSESSMENT_NOTHING_TO_READ } from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { FLUENT_LABEL, USUAL_LABEL } from "@/lib/assessments/instruments/team-common";
import { conflictLevel, conflictWarning, inSentence } from "./conflict";

/** Said beside the Culture check's verdict, always. */
export const CULTURE_BANDS_NOTE = "The bands are a rough guide of ours, not a published cut-off.";

/** The verdict: its sentence, the dimension it names (for a retro topic's title) and a note. */
export interface Verdict {
  text: string;
  /** The dimension the sentence is about, or null when it names none (or several). */
  dimensionId: string | null;
  /** Said under the sentence (the Culture check's bands note, a conflict's warning signal). */
  note?: string;
}

/** "Trust", "Trust and Goals", "Trust, Goals and Flow". */
function andList(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** "3.25 of 5". */
const of = (n: number, score: RoundScore) => `${scoreText(n)} of ${scoreText(score.range.max)}`;

/** "{list} had too few answers to read." for each dimension in `missing`, or "". */
function tooFew(missing: readonly DimensionScore[]): string {
  if (missing.length === 0) return "";
  return ` ${andList(missing.map((d) => d.label))} had too few answers to read.`;
}

/** "One skill holds Delivering back: “Our code stays easy to change as it grows.”", "Two skills hold … back: “…” and “…”" */
function heldByText(inst: AssessmentInstrument, d: DimensionScore, ids: readonly string[]): string {
  const texts = ids.map((id) => `“${inst.items.find((i) => i.id === id)?.text ?? ""}”`);
  const skills =
    texts.length === 1
      ? "One skill holds"
      : `${texts.length === 2 ? "Two" : texts.length} skills hold`;
  return `${skills} ${d.label} back: ${andList(texts)}`;
}

/** A ladder walked from its base: the first scored step under `at` is where to start. */
function ladder(
  score: RoundScore,
  at: number,
  words: { start: (d: DimensionScore) => string; all: string; allScored: string }
): Verdict {
  const missing: DimensionScore[] = [];
  for (const d of score.dimensions) {
    if (d.score === null) {
      missing.push(d);
      continue;
    }
    if (d.score < at - 1e-9) {
      return { text: `${words.start(d)}${tooFew(missing)}`, dimensionId: d.id };
    }
  }
  if (missing.length === 0) return { text: words.all, dimensionId: null };
  return { text: `${words.allScored}${tooFew(missing)}`, dimensionId: null };
}

/** The lowest scored dimension, ties to the first in dimension order. */
function lowest(scored: readonly DimensionScore[]): DimensionScore {
  return scored.reduce((low, d) => ((d.score as number) < (low.score as number) - 1e-9 ? d : low));
}

/**
 * The verdict line for a round of `inst` (see the module comment). With
 * nothing scored: "Nothing in this round has enough answers to read."
 */
export function verdictLine(inst: AssessmentInstrument, score: RoundScore): Verdict {
  const scored = score.dimensions.filter((d) => d.score !== null);
  if (!score.shown || scored.length === 0) {
    return { text: ASSESSMENT_NOTHING_TO_READ, dimensionId: null };
  }
  const at = inst.scoring.kind === "ladder" ? inst.scoring.at : 0;

  switch (inst.id) {
    case "five-layers":
      return ladder(score, at, {
        start: (d) =>
          `Start with ${d.label} (${of(d.score as number, score)}): it's the first layer from the base below ${scoreText(at)}.`,
        all: `Every layer is at ${scoreText(at)} or more. Keep the base strong, starting with trust.`,
        allScored: `Every layer with enough answers is at ${scoreText(at)} or more.`,
      });
    case "team-journey":
      return ladder(score, at, {
        start: (d) => `First step still open: ${d.label} (${of(d.score as number, score)}).`,
        all: `Every step is at ${scoreText(at)} or more.`,
        allScored: `Every step with enough answers is at ${scoreText(at)} or more.`,
      });
    case "team-stage": {
      const ranked = [...scored].sort((a, b) => (b.score as number) - (a.score as number));
      // A stable sort keeps dimension order among ties.
      const [top, next] = ranked;
      if (next && (top.score as number) - (next.score as number) <= 0.25 + 1e-9) {
        return {
          text: `Between ${top.label} and ${next.label}: they're within 0.25 of each other.`,
          dimensionId: null,
        };
      }
      return {
        text: `Most like ${top.label} (${of(top.score as number, score)}).`,
        dimensionId: top.id,
      };
    }
    case "fluency-zones": {
      const fluent = scored.filter((d) => d.band?.label === FLUENT_LABEL);
      const usual = scored.filter((d) => d.band?.label === USUAL_LABEL);
      const notYet = scored.filter((d) => !fluent.includes(d) && !usual.includes(d));
      const missing = score.dimensions.filter((d) => d.score === null);
      const names = (ds: readonly DimensionScore[]) => ds.map((d) => d.label).join(", ");
      const text =
        fluent.length === score.dimensions.length
          ? "Fluent in all four zones."
          : usual.length === score.dimensions.length
            ? "Usual in all four zones, not yet under pressure."
            : fluent.length + usual.length === 0
              ? "Not fluent in any zone yet."
              : [
                  fluent.length > 0 ? `Fluent: ${names(fluent)}.` : "",
                  usual.length > 0 ? `${USUAL_LABEL}: ${names(usual)}.` : "",
                  notYet.length > 0 ? `Not yet: ${names(notYet)}.` : "",
                ]
                  .filter(Boolean)
                  .join(" ");
      // A zone whose average is there and one or two skills aren't: say which.
      const held = scored.flatMap((d) => (d.heldBy ? [heldByText(inst, d, d.heldBy)] : []));
      const few = missing.length > 0 ? `Too few answers: ${names(missing)}.` : "";
      return { text: [text, ...held, few].filter(Boolean).join(" "), dimensionId: null };
    }
    case "westrum": {
      if (score.overall?.band) {
        return {
          text: `Leans ${lowerFirst(score.overall.band.label)}, ${of(score.overall.score, score)}.`,
          dimensionId: null,
          note: CULTURE_BANDS_NOTE,
        };
      }
      const low = lowest(scored);
      return {
        text: `Start with ${low.label}: it scored lowest (${of(low.score as number, score)}).`,
        dimensionId: low.id,
      };
    }
    case "zombie-scrum": {
      const low = lowest(scored);
      return {
        text: `Weakest sign of life: ${low.label} (${of(low.score as number, score)}).`,
        dimensionId: low.id,
      };
    }
    case "zombie-scrum-outside": {
      const low = lowest(scored);
      return {
        text: `Weakest from outside: ${low.label} (${of(low.score as number, score)}).`,
        dimensionId: low.id,
      };
    }
    case "conflict-level": {
      const level = conflictLevel(inst, score);
      const warning = conflictWarning(inst, score);
      return {
        text: level
          ? level.signal
            ? `One level ${level.n} signal shows often: ${inSentence(level.signal)}`
            : `Signals reach level ${level.n}: ${level.name}.`
          : "No level shows clear signals.",
        dimensionId: level?.id ?? null,
        ...(warning ? { note: warning } : {}),
      };
    }
    case "manifesto": {
      // The lowest statement that shows, ties to the first in dimension order.
      const ordered = inst.dimensions.flatMap((d) =>
        inst.items.filter((i) => i.dimension === d.id)
      );
      let low: { text: string; mean: number } | null = null;
      for (const item of ordered) {
        const mean = score.items.find((s) => s.id === item.id)?.mean ?? null;
        if (mean === null) continue;
        if (!low || mean < low.mean - 1e-9) low = { text: item.text, mean };
      }
      if (low) {
        return {
          text: `Lowest statement: “${low.text}” (${of(low.mean, score)}).`,
          dimensionId: null,
        };
      }
      const d = lowest(scored);
      return {
        text: `Start with ${d.label}: it scored lowest (${of(d.score as number, score)}).`,
        dimensionId: d.id,
      };
    }
    default: {
      const low = lowest(scored);
      return {
        text: `Start with ${low.label}: it scored lowest (${of(low.score as number, score)}).`,
        dimensionId: low.id,
      };
    }
  }
}
