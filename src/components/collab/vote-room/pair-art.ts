import { FACES } from "@/lib/ink/drawings/options/vote-room";
import { KANO_PAIR_ANSWERS } from "@/lib/realtime/vote-room/pair";
import type { AnswerArt } from "./answer-art";

const KANO_FACES = [...FACES].reverse();

/** Kano's five answers, from "I like it" to "I dislike it": faces, for those words only. */
export function pairArt(answers: readonly string[]): AnswerArt {
  const kano =
    answers.length === KANO_PAIR_ANSWERS.length &&
    KANO_PAIR_ANSWERS.every((a, i) => a === answers[i]);
  return kano ? KANO_FACES : null;
}
