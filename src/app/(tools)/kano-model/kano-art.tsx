import { InkArt } from "@/components/ink/ink-art";
import type { MethodInputArt } from "@/components/prioritization/method-inputs";
import {
  CURVE_ATTRACTIVE,
  CURVE_INDIFFERENT,
  CURVE_MUST_BE,
  CURVE_NOT_YET,
  CURVE_PERFORMANCE,
  CURVE_QUESTIONABLE,
  CURVE_REVERSE,
  FACE_DISLIKES,
  FACE_EXPECTS,
  FACE_LIKES,
  FACE_NEUTRAL,
  FACE_PUTS_UP,
} from "@/lib/ink/drawings/options/kano-model";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import type { KanoAnswer, KanoCategory } from "@/lib/prioritization/methods/kano";
import { cn } from "@/lib/utils";
import type { KanoGroupId } from "./model";

/**
 * The Kano tool's drawn parts: a face for each answer, and the model's own
 * curves (how much of a feature there is against how its customers feel) for
 * the categories and for every feature with enough answers.
 */

export const ANSWER_FACE: Readonly<Record<KanoAnswer, InkDrawing>> = {
  like: FACE_LIKES,
  must: FACE_EXPECTS,
  neutral: FACE_NEUTRAL,
  live_with: FACE_PUTS_UP,
  dislike: FACE_DISLIKES,
};

/** Five faces to a question: three and two on a phone, one row where there is room. */
const FACES: MethodInputArt = {
  options: ANSWER_FACE,
  optionsClassName: "grid grid-cols-3 gap-2 [&>*]:min-w-0 @xl:grid-cols-5",
};
export const QUESTION_ART = { functional: FACES, dysfunctional: FACES };

export const GROUP_CURVE: Readonly<Record<KanoGroupId, InkDrawing>> = {
  "must-be": CURVE_MUST_BE,
  performance: CURVE_PERFORMANCE,
  attractive: CURVE_ATTRACTIVE,
  indifferent: CURVE_INDIFFERENT,
  reverse: CURVE_REVERSE,
  questionable: CURVE_QUESTIONABLE,
  "needs-more": CURVE_NOT_YET,
  unanswered: CURVE_NOT_YET,
};

/** A category's paint, as its curve has it. */
const PAINT: Record<KanoCategory, InkTone> = {
  "must-be": "danger",
  performance: "accent",
  attractive: "success",
  indifferent: "info",
  reverse: "warning",
  questionable: "plum",
};

/* The small plot: without the feature at the left, with it at the right; the
   customer's 1 at the top and -1 at the bottom. */
const LEFT = 5;
const RIGHT = 67;
const MID = 24;
const REACH = 19;

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp1 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * A feature's line from Worse (without it) to Better (with it). Both ends are
 * exactly the figures; between them it bends towards "feels nothing" the way the
 * model draws its curves, so one that only hurts when missing turns out a Must-be.
 */
export function kanoCurve(better: number, worse: number) {
  const up = clamp1(better);
  const down = clamp1(Math.abs(worse));
  const from = r1(MID + down * REACH);
  const to = r1(MID - up * REACH);
  const bend = r1(LEFT + (up + down > 0 ? up / (up + down) : 0.5) * (RIGHT - LEFT));
  return { from, to, line: `M${LEFT} ${from}Q${bend} ${MID} ${RIGHT} ${to}` };
}

/**
 * Better and Worse leave the Reverse and Questionable answers out, so a feature
 * that is mostly one of those would get a line that says the opposite of its name.
 */
export const hasCurve = (category: KanoCategory | null): boolean =>
  category !== "reverse" && category !== "questionable";

/** The feature's own Kano curve, beside its figures in words. */
export function FeatureCurve({
  better,
  worse,
  category,
}: {
  better: number;
  worse: number;
  category: KanoCategory | null;
}) {
  const { from, to, line } = kanoCurve(better, worse);
  return (
    <svg
      viewBox="0 0 72 48"
      className="h-12 w-[4.5rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-kano-curve=""
    >
      <path
        className={cn("ink-paint", `ink-fill-${category ? PAINT[category] : "info"}`)}
        d={`${line}L${RIGHT} ${MID}L${LEFT} ${MID}Z`}
      />
      <path
        className="ink-rule ink-tone-sub"
        d="M2 24.2L70 23.8M35.8 46L36.2 2M33 5L39.2 4.8M33 43.2L39 43"
        strokeWidth={1.4}
      />
      <path className="ink-rule ink-tone-ink" d={line} strokeWidth={2.4} />
      <circle className="ink-fill-ink" cx={LEFT} cy={from} r={3.2} />
      <circle className="ink-fill-ink" cx={RIGHT} cy={to} r={3.2} />
    </svg>
  );
}

/** One person's two answers, with the feature and without it. */
export function AnswerFaces({
  pair,
}: {
  pair: { functional: KanoAnswer; dysfunctional: KanoAnswer };
}) {
  return (
    <span
      className="ink-slot flex h-12 w-[4.5rem] shrink-0 items-center justify-between"
      aria-hidden="true"
    >
      <InkArt drawing={ANSWER_FACE[pair.functional]} still className="h-8 w-8" />
      <InkArt drawing={ANSWER_FACE[pair.dysfunctional]} still className="h-8 w-8" />
    </span>
  );
}
