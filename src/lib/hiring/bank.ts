/**
 * The Hiring Kit's question bank: at least two questions for every template
 * competency, plus one work sample for each role, each with what to listen
 * for and up to two follow-ups. All our own words, written for this kit: no
 * question is copied or adapted from a published interview list. Every
 * question asks one thing, openly, about real work (test/hiring/bank.test.ts
 * runs the question checks over each one).
 *
 * Pure and server-safe: the page's "Add from the bank" and Practice, Amr's
 * suggest_questions and the AI task's answer without AI read it. It ships in
 * the Hiring Kit's route chunk only; no shared module imports it.
 */

import type { HiringQuestionKind, HiringRoleTemplate } from "@/lib/stores/workspace-types";
import {
  HIRING_FILLED_TEMPLATES,
  templateCompetencies,
  type HiringTemplateCompetency,
} from "./templates";

/** One question in the bank. */
export interface HiringBankQuestion {
  /** Unique: "<competency>-<n>", or "<role>-exercise" for a work sample. */
  id: string;
  /** The template competency it asks about (its bankId). */
  competency: string;
  kind: HiringQuestionKind;
  text: string;
  /** 2 to 4 things an interviewer could hear in a good answer. */
  lookFor: readonly string[];
  /** Up to 2 follow-up prompts. */
  followUps?: readonly string[];
}

export const HIRING_BANK: readonly HiringBankQuestion[] = [
  /* ── Scrum Master ─────────────────────────────────────────────────── */
  {
    id: "sm-facilitation-1",
    competency: "sm-facilitation",
    kind: "past",
    text: "Tell me about a meeting you ran that wasn't going well. What did you notice?",
    lookFor: [
      "Names a real signal in the room, such as silence or the same few voices",
      "Changed the format, not just the pace",
      "Checked afterwards whether the change helped",
    ],
    followUps: ["What did you change, and why that?", "How did you know it helped?"],
  },
  {
    id: "sm-facilitation-2",
    competency: "sm-facilitation",
    kind: "situation",
    text: "The team's Sprint Retrospectives keep ending with the same three actions. How would you run the next one?",
    lookFor: [
      "Looks for why the actions don't stick before changing the format",
      "Picks a format that brings out something new",
      "Ends with fewer, smaller actions that someone owns",
    ],
    followUps: ["How would you follow up during the sprint?"],
  },
  {
    id: "sm-exercise",
    competency: "sm-facilitation",
    kind: "exercise",
    text: "Here is a short account of a team's last sprint. Plan a 45-minute Sprint Retrospective for them, then talk us through it.",
    lookFor: [
      "Picks a format that fits what happened in the sprint",
      "Leaves time to agree on actions",
      "Explains why each part of the plan is there",
    ],
    followUps: ["What would you do if the team stays quiet?"],
  },
  {
    id: "sm-coaching-1",
    competency: "sm-coaching",
    kind: "past",
    text: "Tell me about a time the team asked you to solve a problem they could solve themselves. What did you do?",
    lookFor: [
      "Held back from giving the answer straight away",
      "Used questions to help the team think it through",
      "Describes what the team learned from it",
    ],
    followUps: ["When would you step in with an answer?"],
  },
  {
    id: "sm-coaching-2",
    competency: "sm-coaching",
    kind: "situation",
    text: "One developer keeps taking the hardest tasks and works late to finish them. How would you approach this?",
    lookFor: [
      "Starts with curiosity about why, not with a fix",
      "Looks at how the team shares work, not only at the one person",
      "Mentions a pace the team can keep up",
    ],
    followUps: ["What would you say in your first conversation about it?"],
  },
  {
    id: "sm-blockers-1",
    competency: "sm-blockers",
    kind: "past",
    text: "Describe a blocker that sat outside your team. How did you get the work moving again?",
    lookFor: [
      "Found the person who could actually decide",
      "Made the cost of waiting visible",
      "Kept the team informed while it was open",
    ],
    followUps: ["What would you do differently next time?"],
  },
  {
    id: "sm-blockers-2",
    competency: "sm-blockers",
    kind: "situation",
    text: "Halfway through the sprint, the team learns a test environment will be down for a week. Walk me through your next steps.",
    lookFor: [
      "Brings the team together to look at options",
      "Talks to the people who run the environment",
      "Helps the Product Owner adjust the plan if needed",
    ],
    followUps: ["Who would you tell first?"],
  },
  {
    id: "sm-scrum-1",
    competency: "sm-scrum",
    kind: "situation",
    text: "A manager asks you to skip this month's Sprint Review because there is too much to do. How would you respond?",
    lookFor: [
      "Explains what the Review gives the team and its stakeholders",
      "Looks for the worry behind the request",
      "Offers a way to keep the Review short and useful",
    ],
    followUps: ["What if the manager insists?"],
  },
  {
    id: "sm-scrum-2",
    competency: "sm-scrum",
    kind: "past",
    text: "Tell me about a Scrum practice you changed with a team. What problem were you solving?",
    lookFor: [
      "Starts from a real problem, not from a rule",
      "Kept the purpose of the practice intact",
      "Checked whether the change worked",
    ],
    followUps: ["How did the team take part in the decision?"],
  },
  {
    id: "sm-po-1",
    competency: "sm-po",
    kind: "past",
    text: "Tell me about a time you helped a Product Owner make the backlog clearer. What did you try?",
    lookFor: [
      "Offered a technique rather than taking over",
      "Describes what changed for the team",
      "Left the decisions with the Product Owner",
    ],
    followUps: ["What didn't work?"],
  },
  {
    id: "sm-po-2",
    competency: "sm-po",
    kind: "situation",
    text: "The Product Owner rarely comes to Sprint Planning, so the team plans without a goal. What would you do?",
    lookFor: [
      "Talks to the Product Owner first, one to one",
      "Explains how a goal helps the team",
      "Looks for a way to fit planning around the Product Owner's time",
    ],
  },
  {
    id: "sm-change-1",
    competency: "sm-change",
    kind: "past",
    text: "Describe a change outside your team that you helped bring about. How did you build support for it?",
    lookFor: [
      "Found allies before pushing",
      "Started with something small and visible",
      "Can say what changed as a result",
    ],
    followUps: ["Who pushed back, and how did you respond?"],
  },
  {
    id: "sm-change-2",
    competency: "sm-change",
    kind: "situation",
    text: "Every team in the company must fill in a long weekly status report. Your team says it wastes an afternoon. How would you handle it?",
    lookFor: [
      "Finds out who reads the report and why",
      "Offers a lighter way to give them what they need",
      "Involves the team without promising an outcome",
    ],
  },
  {
    id: "sm-conflict-1",
    competency: "sm-conflict",
    kind: "past",
    text: "Tell me about a disagreement in a team that got in the way of the work. What did you do?",
    lookFor: [
      "Brought the disagreement into the open",
      "Helped people hear each other's view",
      "Describes how the team moved on",
    ],
    followUps: ["What did you learn from it?"],
  },
  {
    id: "sm-conflict-2",
    competency: "sm-conflict",
    kind: "situation",
    text: "Two developers argue in every Daily Scrum about how to build a feature. The others have stopped speaking. How would you step in?",
    lookFor: [
      "Steps in without taking sides",
      "Moves the design talk to a better place",
      "Checks in with the people who went quiet",
    ],
  },
  {
    id: "sm-evidence-1",
    competency: "sm-evidence",
    kind: "past",
    text: "Tell me about an improvement your team made because of something the data showed. What did the data show?",
    lookFor: [
      "Names a specific measure or observation",
      "Shared the data with the team rather than acting alone",
      "Checked later whether things got better",
    ],
  },
  {
    id: "sm-evidence-2",
    competency: "sm-evidence",
    kind: "situation",
    text: "Your team's cycle time has doubled over three sprints. How would you find out why?",
    lookFor: [
      "Looks at the work itself before guessing",
      "Reads the data together with the team",
      "Considers more than one cause",
    ],
  },

  /* ── Product Owner ────────────────────────────────────────────────── */
  {
    id: "po-vision-1",
    competency: "po-vision",
    kind: "past",
    text: "Tell me about a product goal you set that the team understood straight away. What made it clear?",
    lookFor: [
      "Describes an outcome, not a list of features",
      "Explains how the team used the goal in planning",
      "Mentions how progress was measured",
    ],
  },
  {
    id: "po-vision-2",
    competency: "po-vision",
    kind: "situation",
    text: "A senior leader brings you five new ideas that don't fit the current product goal. How would you respond?",
    lookFor: [
      "Weighs the ideas against the goal",
      "Is open to changing the goal for a good reason",
      "Explains the trade-off to the leader",
    ],
  },
  {
    id: "po-ordering-1",
    competency: "po-ordering",
    kind: "situation",
    text: "Two stakeholders each say their item must come first next sprint. Walk me through what you'd do.",
    lookFor: [
      "Asks what outcome each item serves",
      "Brings both stakeholders into the decision",
      "Explains the order and what would change it",
    ],
  },
  {
    id: "po-ordering-2",
    competency: "po-ordering",
    kind: "past",
    text: "Tell me about a time you moved an item someone cared about further down the backlog. How did you decide?",
    lookFor: [
      "Used value, risk or the cost of waiting to decide",
      "Told the person directly, with reasons",
      "Stayed open to new information",
    ],
  },
  {
    id: "po-stakeholders-1",
    competency: "po-stakeholders",
    kind: "past",
    text: "Describe a time you said no to an important stakeholder. How did you handle the conversation?",
    lookFor: [
      "Gave reasons tied to the product's goals",
      "Offered another option or a later date",
      "Kept the working relationship going",
    ],
  },
  {
    id: "po-stakeholders-2",
    competency: "po-stakeholders",
    kind: "situation",
    text: "Stakeholders have stopped coming to the Sprint Review. How would you bring them back?",
    lookFor: [
      "Finds out why they stopped coming",
      "Shapes the Review around what they care about",
      "Asks for their input on the backlog",
    ],
  },
  {
    id: "po-users-1",
    competency: "po-users",
    kind: "past",
    text: "Tell me about an idea you tested with users before the team built it. What did you learn?",
    lookFor: [
      "Describes a cheap test, such as a sketch, a prototype or an interview",
      "Changed or dropped the idea because of what was learned",
      "Shared what was learned with the team",
    ],
  },
  {
    id: "po-users-2",
    competency: "po-users",
    kind: "situation",
    text: "Sales says customers want a feature, but you have no direct contact with those customers. How would you find out what they need?",
    lookFor: [
      "Looks for a way to reach real users",
      "Separates the request from the need behind it",
      "Tests the riskiest guess first",
    ],
  },
  {
    id: "po-items-1",
    competency: "po-items",
    kind: "past",
    text: "Tell me about a backlog item the team found unclear. What did you change afterwards?",
    lookFor: [
      "Takes responsibility rather than blaming the team",
      "Changed how items are written or refined",
      "Brings the team into refining items",
    ],
  },
  {
    id: "po-items-2",
    competency: "po-items",
    kind: "situation",
    text: "A developer says the acceptance criteria for an item can be read two ways. What would you do next?",
    lookFor: [
      "Talks it through with the developer and a tester",
      "Agrees examples that settle the doubt",
      "Updates the item so it stays clear later",
    ],
  },
  {
    id: "po-exercise",
    competency: "po-items",
    kind: "exercise",
    text: "Here is a short note from a stakeholder about a new need. Turn it into one or two backlog items, then explain your choices.",
    lookFor: [
      "Writes the purpose from the user's point of view",
      "Adds acceptance criteria someone could test",
      "Splits the work when it is too big for one item",
    ],
  },
  {
    id: "po-outcomes-1",
    competency: "po-outcomes",
    kind: "past",
    text: "Tell me about a feature that shipped but didn't change what you hoped it would. What happened next?",
    lookFor: [
      "Knew what result was expected before shipping",
      "Looked at real use or results",
      "Decided to change, keep or remove the feature",
    ],
  },
  {
    id: "po-outcomes-2",
    competency: "po-outcomes",
    kind: "situation",
    text: "Your manager judges the team by the number of features released each quarter. How would you change that conversation?",
    lookFor: [
      "Proposes measures tied to what changes for customers",
      "Keeps the manager's concern in view",
      "Suggests a small first step",
    ],
  },
  {
    id: "po-forecasts-1",
    competency: "po-forecasts",
    kind: "situation",
    text: "A stakeholder asks for a firm date for a large feature the team hasn't started. How would you answer?",
    lookFor: [
      "Uses the team's past pace to give a range",
      "Explains what makes the range wider or narrower",
      "Offers to update the forecast as the work goes on",
    ],
  },
  {
    id: "po-forecasts-2",
    competency: "po-forecasts",
    kind: "past",
    text: "Tell me about a release that slipped. How did you tell the people waiting for it?",
    lookFor: [
      "Told people early, before the date passed",
      "Explained the cause without blaming anyone",
      "Offered a new plan and options",
    ],
  },
  {
    id: "po-team-1",
    competency: "po-team",
    kind: "past",
    text: "Tell me about an idea from the team that changed your plans for the product. How did it come up?",
    lookFor: [
      "Asked for the team's ideas on purpose",
      "Changed the plans because of it",
      "Gave the team the credit",
    ],
  },
  {
    id: "po-team-2",
    competency: "po-team",
    kind: "situation",
    text: "The team says it rarely knows why it is building what it builds. What would you change?",
    lookFor: [
      "Shares the reason behind each item, not just the item",
      "Brings the team closer to users",
      "Makes time to answer the team's questions",
    ],
  },

  /* ── Agile coach ──────────────────────────────────────────────────── */
  {
    id: "coach-conversations-1",
    competency: "coach-conversations",
    kind: "past",
    text: "Tell me about a coaching conversation where the person found their own answer. What did you do to help?",
    lookFor: [
      "Listened more than talked",
      "Asked open questions",
      "Left the next step with the person",
    ],
  },
  {
    id: "coach-conversations-2",
    competency: "coach-conversations",
    kind: "situation",
    text: "A team lead asks you to tell them how to fix their team's morale. How would you start the conversation?",
    lookFor: [
      "Explores what the lead sees before advising",
      "Helps the lead look at their own part in it",
      "Agrees a next step the lead owns",
    ],
  },
  {
    id: "coach-learning-1",
    competency: "coach-learning",
    kind: "past",
    text: "Describe a session you designed to help people learn a new practice. How did you know it worked?",
    lookFor: [
      "Kept the explaining short and the practice long",
      "Built in a way to check what people learned",
      "Followed up after the session",
    ],
  },
  {
    id: "coach-learning-2",
    competency: "coach-learning",
    kind: "situation",
    text: "A team has had Scrum training but still doesn't see the point of refinement. What would you try?",
    lookFor: [
      "Finds out where the team is stuck first",
      "Uses the team's own work to practise",
      "Lets the team see the benefit for itself",
    ],
  },
  {
    id: "coach-exercise",
    competency: "coach-learning",
    kind: "exercise",
    text: "Here is a short account of a team that struggles to finish its work each sprint. Plan your first two weeks with them, then talk us through it.",
    lookFor: [
      "Starts by watching and listening",
      "Plans small experiments with the team",
      "Explains how progress will be checked",
    ],
  },
  {
    id: "coach-change-1",
    competency: "coach-change",
    kind: "past",
    text: "Tell me about a change you helped across several teams. What did you learn from the first teams?",
    lookFor: [
      "Started small rather than everywhere at once",
      "Adjusted the approach from what the first teams found",
      "Involved the people doing the work",
    ],
  },
  {
    id: "coach-change-2",
    competency: "coach-change",
    kind: "situation",
    text: "Leadership wants every team on the same process within three months. How would you respond?",
    lookFor: [
      "Explores what leadership wants to achieve",
      "Proposes a step-by-step approach with feedback",
      "Raises the risks honestly",
    ],
  },
  {
    id: "coach-leaders-1",
    competency: "coach-leaders",
    kind: "past",
    text: "Tell me about a time you helped a leader see how their decisions affected a team. How did you raise it?",
    lookFor: [
      "Chose a good moment and setting",
      "Used concrete examples",
      "Describes what the leader did next",
    ],
  },
  {
    id: "coach-leaders-2",
    competency: "coach-leaders",
    kind: "situation",
    text: "A director keeps adding urgent work to teams in the middle of their sprints. How would you approach the director?",
    lookFor: [
      "Tries to understand the pressure the director is under",
      "Makes the effect on the teams visible",
      "Suggests a way to handle urgent work",
    ],
  },
  {
    id: "coach-dynamics-1",
    competency: "coach-dynamics",
    kind: "past",
    text: "Describe a pattern you noticed in how a team worked together. How did you help the team see it?",
    lookFor: [
      "Describes the pattern as things people did",
      "Let the team discuss it rather than diagnosing it for them",
      "Mentions what changed afterwards",
    ],
  },
  {
    id: "coach-dynamics-2",
    competency: "coach-dynamics",
    kind: "situation",
    text: "In a team's meetings the same two people do most of the talking, and the others go along with them. What would you do?",
    lookFor: [
      "Changes the meeting so everyone can speak",
      "Talks to people one to one",
      "Avoids blaming the two people",
    ],
  },
  {
    id: "coach-impact-1",
    competency: "coach-impact",
    kind: "past",
    text: "Tell me about how you showed the effect of your coaching. What signals did you use?",
    lookFor: [
      "Chose a few signals before starting",
      "Shows what didn't improve as well as what did",
      "Shared the results with the people coached",
    ],
  },
  {
    id: "coach-impact-2",
    competency: "coach-impact",
    kind: "situation",
    text: "Six months into your role, a sponsor asks what has improved. How would you answer?",
    lookFor: [
      "Gives concrete examples and evidence",
      "Says plainly what hasn't changed",
      "Links the results to what the sponsor cares about",
    ],
  },

  /* ── Team member ──────────────────────────────────────────────────── */
  {
    id: "member-collab-1",
    competency: "member-collab",
    kind: "past",
    text: "Tell me about a time you asked a teammate for help early. What happened next?",
    lookFor: [
      "Asked before getting badly stuck",
      "Describes how the help changed the result",
      "Helps others in return",
    ],
  },
  {
    id: "member-collab-2",
    competency: "member-collab",
    kind: "situation",
    text: "Your task is done, but a teammate's task on the same story is behind. What would you do?",
    lookFor: [
      "Offers help without taking over",
      "Thinks about finishing the story, not just their own task",
      "Lets the team know about the risk",
    ],
  },
  {
    id: "member-exercise",
    competency: "member-collab",
    kind: "exercise",
    text: "Here is a small task a team picked up last sprint. Explain how you would break it down and share it with a teammate.",
    lookFor: [
      "Breaks the task into small steps that can be checked",
      "Shows how the work could be shared",
      "Says how to tell when it is done",
    ],
  },
  {
    id: "member-ownership-1",
    competency: "member-ownership",
    kind: "past",
    text: "Tell me about a piece of work you saw through from start to finish. What made it hard?",
    lookFor: [
      "Took responsibility for the result, not just the task",
      "Dealt with problems without waiting to be told",
      "Describes what they learned",
    ],
  },
  {
    id: "member-ownership-2",
    competency: "member-ownership",
    kind: "situation",
    text: "You notice a bug in a part of the code nobody on the team looks after. What would you do?",
    lookFor: [
      "Raises it rather than ignoring it",
      "Fixes it, or finds someone who can",
      "Thinks about how to stop it happening again",
    ],
  },
  {
    id: "member-learning-1",
    competency: "member-learning",
    kind: "past",
    text: "Tell me about feedback that changed how you work. What did you change?",
    lookFor: [
      "Describes specific feedback",
      "Made a real change because of it",
      "Asks for feedback on purpose",
    ],
  },
  {
    id: "member-learning-2",
    competency: "member-learning",
    kind: "situation",
    text: "A reviewer leaves a lot of comments on your work. How would you respond?",
    lookFor: [
      "Stays open rather than defensive",
      "Asks about comments that aren't clear",
      "Takes something away for next time",
    ],
  },
  {
    id: "member-quality-1",
    competency: "member-quality",
    kind: "past",
    text: "Tell me about a time you pushed back on a shortcut that would hurt quality. What did you say?",
    lookFor: [
      "Explained the risk in words others understood",
      "Offered another way",
      "Went with the team's decision while keeping the risk visible",
    ],
  },
  {
    id: "member-quality-2",
    competency: "member-quality",
    kind: "situation",
    text: "The team is behind, and someone suggests skipping tests to finish the sprint. How would you respond?",
    lookFor: [
      "Explains what skipping tests would cost",
      "Looks for scope to cut instead",
      "Raises it with the team and the Product Owner",
    ],
  },
  {
    id: "member-communication-1",
    competency: "member-communication",
    kind: "past",
    text: "Tell me about a time you explained something technical to someone without that background. How did you go about it?",
    lookFor: [
      "Chose words that suited the listener",
      "Checked that they understood",
      "Used examples or a picture",
    ],
  },
  {
    id: "member-communication-2",
    competency: "member-communication",
    kind: "situation",
    text: "You realise your task will take twice as long as planned. What would you do?",
    lookFor: ["Says so early", "Tells the team and the Product Owner", "Offers options"],
  },
];

/** The bank's questions about one template competency, in the bank's order. */
export function bankFor(competencyBankId: string): HiringBankQuestion[] {
  return HIRING_BANK.filter((q) => q.competency === competencyBankId);
}

/** A bank question by its id. */
export function bankQuestion(id: string): HiringBankQuestion | undefined {
  return HIRING_BANK.find((q) => q.id === id);
}

/** Every question for a template's competencies, in the template's order ("other": none). */
export function bankForTemplate(template: HiringRoleTemplate | string): HiringBankQuestion[] {
  return templateCompetencies(template).flatMap((c) => bankFor(c.bankId));
}

type PlanQuestions = {
  template: HiringRoleTemplate | string;
  questions: readonly { text: string; bankId?: string }[];
};

/** Bank questions the plan doesn't have yet (the same bank question, or the same words). */
function freshFor(plan: PlanQuestions) {
  const words = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  const have = new Set(plan.questions.map((q) => words(q.text)));
  const banked = new Set(plan.questions.flatMap((q) => (q.bankId ? [q.bankId] : [])));
  return (qs: readonly HiringBankQuestion[]) =>
    qs.filter((q) => !banked.has(q.id) && !have.has(words(q.text)));
}

/**
 * What Add from the bank offers for a plan's competency: the bank's own
 * questions for the template competency it matches (`bankCompetencyFor`),
 * less the questions the plan already has. Empty when it matches none, or
 * its questions are all in the plan: another competency's questions are
 * never offered (they'd be scored under the wrong one).
 */
export function bankChoices(
  plan: PlanQuestions,
  competency: { name: string; bankId?: string }
): HiringBankQuestion[] {
  const match = bankCompetencyFor(competency, plan.template);
  return match ? freshFor(plan)(bankFor(match.bankId)) : [];
}

/**
 * What Amr's suggest_questions offers for a plan's competency: its
 * `bankChoices`, else (as the verb's description says) the plan template's
 * questions the plan doesn't have.
 */
export function bankSuggestions(
  plan: PlanQuestions,
  competency: { name: string; bankId?: string }
): HiringBankQuestion[] {
  const own = bankChoices(plan, competency);
  return own.length > 0 ? own : freshFor(plan)(bankForTemplate(plan.template));
}

/** Words too common to match a competency by. */
const COMMON = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "of",
  "on",
  "or",
  "over",
  "the",
  "to",
  "with",
]);

/** A competency name's own words, lower case, common words left out. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !COMMON.has(w));
}

/**
 * The template competency a plan's competency matches: its own bankId when
 * the bank knows it; else the same name (case and spaces ignored), the
 * plan's template first; else the one sharing the most words with its name
 * (the template's first on a tie). Null when nothing matches.
 */
export function bankCompetencyFor(
  competency: { name: string; bankId?: string },
  template?: HiringRoleTemplate | string
): HiringTemplateCompetency | null {
  const own = template ? templateCompetencies(template) : [];
  const all = [...own, ...HIRING_FILLED_TEMPLATES.flatMap((t) => templateCompetencies(t))];
  if (competency.bankId) {
    const byId = all.find((c) => c.bankId === competency.bankId);
    if (byId) return byId;
  }
  const key = competency.name.trim().replace(/\s+/g, " ").toLowerCase();
  if (!key) return null;
  const same = all.find((c) => c.name.toLowerCase() === key);
  if (same) return same;
  const words = new Set(nameWords(competency.name));
  if (words.size === 0) return null;
  let best: HiringTemplateCompetency | null = null;
  let bestScore = 0;
  for (const c of all) {
    const score = nameWords(c.name).filter((w) => words.has(w)).length;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}
