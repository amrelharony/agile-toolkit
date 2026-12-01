/**
 * The shape of Quiz's built-in question sets (lib/quiz/banks): a set is a
 * title, a line about it and its questions, each an ordinary `QuizItem`
 * with a topic, and, where it fits, the part of the Scrum Guide or the
 * Scrum pattern it is about. Types only, so nothing here loads at run time.
 */

import type { GuideSectionId } from "@/lib/scrum-guide/ids";
import type { PatternId } from "@/lib/scrum-patterns/ids";
import type { QuizItem } from "@/lib/stores/workspace-types";

/**
 * A built-in question: a `QuizItem` (id `<set>-<nn>`, at most 4 options, a
 * prompt of at most 200 characters, always an explanation) with its topic.
 * It leaves `checked`, `source` and `ref` out: a copy into someone's quiz
 * gets those from the page that copies it.
 */
export type BuiltInQuestion = QuizItem & {
  /** At most QUIZ_CAPS.tag characters, sentence case. */
  topic: string;
  /** The part of the 2020 Scrum Guide it is about ("Read it in the Scrum Guide"). */
  guideRef?: GuideSectionId;
  /** The Scrum pattern it is about ("Read about <pattern>"). */
  patternId?: PatternId;
};

/** A built-in set, loaded on first use through `loadBuiltInSet`. */
export interface BuiltInSet {
  /** A BUILT_IN_SET_IDS id. */
  id: string;
  title: string;
  about: string;
  questions: BuiltInQuestion[];
}
