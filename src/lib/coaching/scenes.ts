/**
 * The hard talks Coaching Studio's Practise tab sets up: a scene's name,
 * and what its setup form starts from (who they are, what it's about, what
 * you want) plus a question worth asking in it. The person edits all of
 * it. "My own talk" (`own`) starts empty. Then what each reaction and each
 * level of push means. Our own words throughout; scenes name roles, never
 * people.
 *
 * Pure and server-safe: the page, Amr's verbs and the practice tasks read
 * it. The scripted replies live elsewhere (scene-lines), so this stays small.
 */

import {
  PRACTICE_PUSH,
  PRACTICE_STANCES,
  type PracticePush,
  type PracticeStance,
} from "@/lib/stores/workspace-types";

export interface PracticeScene {
  id: string;
  name: string;
  /** Who you'll talk to, as a role. */
  who: string;
  about: string;
  want: string;
  /** A question worth asking in it. */
  ask: string;
}

/** A practice set up from scratch. */
export const OWN_SCENE = "own";

/** What "My own talk" is called. */
export const OWN_SCENE_NAME = "My own talk";

export const SCENES: readonly PracticeScene[] = [
  {
    id: "po-mid-sprint",
    name: "Asking the PO to stop adding work mid-sprint",
    who: "our Product Owner",
    about: "New work keeps arriving after Sprint Planning.",
    want: "Agree that new requests wait for the next Sprint Planning, unless they're urgent.",
    ask: "What makes a request feel too urgent to wait?",
  },
  {
    id: "missing-daily",
    name: "A developer who keeps missing the Daily Scrum",
    who: "a developer on the team",
    about: "They've missed the Daily Scrum most days this sprint.",
    want: "Understand why, and agree what would help.",
    ask: "What would make the Daily Scrum worth your time?",
  },
  {
    id: "status-reports",
    name: "A manager who wants daily status reports",
    who: "a line manager",
    about: "They ask the team for a status report every day.",
    want: "Offer a way to see progress without a daily report.",
    ask: "What do you need to know, and when?",
  },
  {
    id: "quiet-teammate",
    name: "A teammate who rarely speaks up",
    who: "a quiet teammate",
    about: "They seldom share ideas in team events.",
    want: "Find out what would make it easier to speak up.",
    ask: "When do you find it easiest to share an idea?",
  },
  {
    id: "missed-agreement",
    name: "A teammate who didn't do what they agreed",
    who: "a teammate",
    about: "An action they took on at the retro wasn't done.",
    want: "Agree a next step without blame.",
    ask: "What got in the way?",
  },
  {
    id: "fixed-date",
    name: "A stakeholder pushing a fixed date",
    who: "a senior stakeholder",
    about: "They want everything by a date the team can't meet.",
    want: "Agree what can be ready by then, and what can't.",
    ask: "What matters most to have on that date?",
  },
  {
    id: "skip-retro",
    name: "A team that wants to skip the retro",
    who: "a developer speaking for the team",
    about: "The team says retros are a waste of time.",
    want: "Find out what would make the retro worth an hour.",
    ask: "What would you change about our retros?",
  },
  {
    id: "decides-for-team",
    name: "A tech lead who decides for the team",
    who: "our tech lead",
    about: "Design choices are made before the team can weigh in.",
    want: "Agree when the team gets a say.",
    ask: "Which decisions do you want the team to own?",
  },
];

const BY_ID = new Map(SCENES.map((s) => [s.id, s]));

/** Every scene id a plan may hold: the scenes', then `own`. */
export const SCENE_IDS: readonly string[] = [...SCENES.map((s) => s.id), OWN_SCENE];

/** A scene by id; undefined for `own` or an id that isn't one. */
export const sceneById = (id: string): PracticeScene | undefined => BY_ID.get(id);

/** What a plan's scene is called: its name, or "My own talk". */
export const sceneName = (id: string): string => BY_ID.get(id)?.name ?? OWN_SCENE_NAME;

/** How the other person may react, each with what it means. */
export const PRACTICE_STANCE_INFO: Readonly<
  Record<PracticeStance, { label: string; meaning: string }>
> = {
  calm: { label: "Calm", meaning: "Listens and answers plainly" },
  defensive: { label: "Defensive", meaning: "Hears blame and explains" },
  upset: { label: "Upset", meaning: "Takes it personally" },
  quiet: { label: "Quiet", meaning: "Says little and agrees too fast" },
  busy: { label: "Busy", meaning: "Wants it short" },
};

/** How hard they push back, each with what it means. */
export const PUSH_INFO: Readonly<Record<PracticePush, { label: string; meaning: string }>> = {
  gentle: { label: "Gentle", meaning: "Comes round quickly" },
  realistic: { label: "Realistic", meaning: "Needs a fair reason" },
  tough: { label: "Tough", meaning: "Pushes back hard at first" },
};

/** The reactions and pushes in the order the setup offers them. */
export const PRACTICE_STANCE_LIST: readonly PracticeStance[] = PRACTICE_STANCES;
export const PRACTICE_PUSH_LIST: readonly PracticePush[] = PRACTICE_PUSH;
