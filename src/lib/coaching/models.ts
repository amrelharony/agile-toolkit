/**
 * Coaching Studio's three talk models (GROW, OSKAR and Clean Language) as
 * sectioned formats: each step is a list section of the sectioned kit,
 * with what it is for, questions to ask (our own words), the Card Decks
 * coaching cards that fit it, and whether its lines are actions (they take
 * a due day and reach the 1:1) or sit beside OSKAR's two 0–10 pickers.
 *
 * The models' names are used descriptively, with their credit lines; every
 * question is ours. Clean Language's frames hold "{X}", which the page fills
 * with the person's own words (`fillFrame`).
 *
 * Pure and server-safe: Amr's verbs and the talk tasks read it as the page
 * does. The 1:1 panel never loads it (lib/coaching/rows.ts has what it needs).
 */

import type { SectionDef, SectionFormat } from "@/lib/sectioned/model";
import { COACH_MODELS, type CoachModel } from "@/lib/stores/workspace-types";

/** One step of a coaching talk: a list section with its purpose, questions and cards. */
export interface CoachStepDef extends SectionDef {
  kind: "list";
  /** What the step is for, one sentence (shown on the card; the no-AI talk's why). */
  purpose: string;
  /** Questions to ask, our own words; Clean Language's frames hold "{X}". */
  questions: readonly string[];
  /** Card Decks' coaching cards that fit the step, by id. */
  cards?: readonly string[];
  /** Its lines are actions: they take a due day and reach the 1:1. */
  commitment?: true;
  /** OSKAR's scale step: the page shows the two 0–10 pickers above its list. */
  scale?: true;
}

export type CoachFormat = SectionFormat<CoachStepDef>;

/** A step whose prompt is its purpose, so the card shows it once. */
const step = (
  def: Omit<CoachStepDef, "kind" | "prompt" | "required"> & { required?: boolean }
): CoachStepDef => ({
  ...def,
  kind: "list",
  prompt: def.purpose,
  required: def.required ?? false,
});

const coach = (...n: number[]) => n.map((i) => `coach-${String(i).padStart(2, "0")}`);

const GROW: CoachFormat = {
  id: "grow",
  name: "GROW",
  useWhen: "A clear goal to work towards, with time to look at options.",
  time: "About 30 minutes",
  lead: "goal",
  credit: {
    text: "GROW was developed by Graham Alexander, Alan Fine and Sir John Whitmore; the questions here are our own.",
  },
  sections: [
    step({
      id: "goal",
      label: "Goal",
      max: 6,
      purpose: "Agree what they want, from this talk and from the situation.",
      questions: [
        "What do you want to be different when this is sorted?",
        "What would make this talk worth your time?",
        "How will you know you've got there?",
        "Why does this matter to you now?",
      ],
      cards: coach(1, 3, 10, 13),
    }),
    step({
      id: "reality",
      label: "Reality",
      max: 10,
      purpose: "See what's happening now, without judging it.",
      questions: [
        "What's happening now, in a sentence or two?",
        "What have you tried so far, and what happened?",
        "Who else is part of this, and how do they see it?",
        "What's getting in the way most?",
      ],
      cards: coach(2, 4, 6, 9, 16, 20, 22, 23),
    }),
    step({
      id: "options",
      label: "Options",
      max: 10,
      purpose: "Find several ways forward before picking one.",
      questions: [
        "What could you do? Name three ideas, even odd ones.",
        "What else could you try?",
        "If nothing held you back, what would you do?",
        "Which idea pulls at you most, and why?",
      ],
      cards: coach(7, 8, 15, 17, 18, 21),
    }),
    step({
      id: "will",
      label: "Will",
      max: 8,
      commitment: true,
      purpose: "Pick what they'll do, by when, and how they'll keep to it.",
      questions: [
        "What will you do first, and by when?",
        "What might stop you, and what will you do then?",
        "Who needs to know, or could help?",
        "From 1 to 10, how likely are you to do it?",
      ],
      cards: coach(5, 11, 12, 19, 24, 26),
    }),
  ],
};

const OSKAR: CoachFormat = {
  id: "oskar",
  name: "OSKAR",
  useWhen: "Stuck on a problem: build on what already works.",
  time: "About 30 minutes",
  lead: "outcome",
  credit: {
    text: "OSKAR comes from Paul Z Jackson and Mark McKergow's solutions focus; the questions here are our own.",
  },
  sections: [
    step({
      id: "outcome",
      label: "Outcome",
      max: 6,
      purpose: "Picture the future they want, as if it were here.",
      questions: [
        "Picture a normal day once this is sorted. What do you notice first?",
        "What will others see you doing differently?",
        "What do you want from our talk today?",
      ],
      cards: coach(1, 3),
    }),
    step({
      id: "scaling",
      label: "Scale",
      max: 6,
      scale: true,
      purpose: "Place today on a 0 to 10 line, and see what already works.",
      questions: [
        "On a line from 0 to 10, where 10 is that day, where are things now?",
        "What keeps it at that number, and not lower?",
        "What would one point higher look like?",
      ],
      cards: coach(10),
    }),
    step({
      id: "know-how",
      label: "Know-how",
      max: 8,
      purpose: "Find what already helps: skills, people, times it went better.",
      questions: [
        "When has a little of that day happened already?",
        "What did you do that helped then?",
        "Who or what could help you now?",
      ],
      cards: coach(2, 12, 14),
    }),
    step({
      id: "affirm",
      label: "Affirm",
      max: 6,
      purpose: "Name the strengths that showed in the talk.",
      questions: [
        "What have you handled well here already?",
        "Which of your strengths shows in how you've dealt with this?",
      ],
      cards: coach(25),
    }),
    step({
      id: "action",
      label: "Action",
      max: 6,
      commitment: true,
      purpose: "Pick a small step that moves one point up.",
      questions: ["What small step would move you one point up?", "When will you take it?"],
      cards: coach(5, 18, 24),
    }),
    step({
      id: "review",
      label: "Review",
      max: 4,
      purpose: "Say when to look back, and what to look for.",
      questions: ["When will you look back at this?", "What will tell you it's better?"],
      cards: coach(19, 23),
    }),
  ],
};

const CLEAN: CoachFormat = {
  id: "clean",
  name: "Clean Language",
  useWhen: "They describe it in their own images, and you want to add nothing of yours.",
  time: "About 20 minutes",
  lead: "outcome",
  credit: {
    text: "Inspired by David Grove's Clean Language. The questions here are our own wording, not the published clean questions.",
  },
  // No cards: a card adds ideas, which this way of asking avoids.
  sections: [
    step({
      id: "outcome",
      label: "What they'd like",
      max: 4,
      purpose: "Ask what they'd like, in their own words.",
      questions: [
        "What would you like, in your own words?",
        "What would {X} be like, once it's there?",
      ],
    }),
    step({
      id: "explore",
      label: "Exploring their words",
      max: 12,
      purpose: "Ask only about their words, adding nothing of your own.",
      questions: [
        "What is {X} like for you?",
        "What more do you notice about {X}?",
        "Where do you notice {X}?",
        "If {X} had a shape or a picture, what would it be?",
        "What leads up to {X}?",
        "After {X}, what comes next?",
        "What is {X} connected to?",
      ],
    }),
    step({
      id: "next",
      label: "What would help",
      max: 6,
      commitment: true,
      purpose: "Ask what would help it happen.",
      questions: ["What would help {X} happen?", "What could you do first towards {X}?"],
    }),
  ],
};

/** Each model's format, by its id. */
export const COACH_FORMATS: Readonly<Record<CoachModel, CoachFormat>> = {
  grow: GROW,
  oskar: OSKAR,
  clean: CLEAN,
};

/** The models in the order the page offers them. */
export const COACH_FORMAT_LIST: readonly CoachFormat[] = COACH_MODELS.map((m) => COACH_FORMATS[m]);

/** Every model's step ids, each once (the talk tasks' step enum). */
export const ALL_STEP_IDS: readonly string[] = Array.from(
  new Set(COACH_FORMAT_LIST.flatMap((f) => f.sections.map((s) => s.id)))
);

/** The steps whose lines a session about your own situation may send on (to an impediment or a retro topic). */
export const SEND_STEPS: Readonly<Record<CoachModel, readonly string[]>> = {
  grow: ["reality", "options", "will"],
  oskar: ["know-how", "action"],
  clean: [],
};

/** A model's display name ("GROW", "Clean Language"). */
export const modelName = (model: CoachModel): string => COACH_FORMATS[model].name;

/** A model's step by id, or undefined. */
export function coachStep(model: CoachModel, stepId: string): CoachStepDef | undefined {
  return COACH_FORMATS[model].sections.find((s) => s.id === stepId);
}

/** The model's commitment step: where its actions are. */
export function commitmentStep(model: CoachModel): CoachStepDef {
  const found = COACH_FORMATS[model].sections.find((s) => s.commitment);
  if (!found) throw new Error(`The ${model} model has no action step.`);
  return found;
}

/** The marker in Clean Language's frames that the person's own words replace. */
export const FRAME_MARK = "{X}";

/**
 * A frame with "{X}" filled by the person's words, in quotes, as typed (one
 * line). With no words yet, "{X}" reads as "…", so a raw marker never shows.
 */
export function fillFrame(frame: string, words: string): string {
  const said = words.replace(/\s+/g, " ").trim();
  return frame.split(FRAME_MARK).join(said ? `“${said}”` : "…");
}
