/**
 * The Hiring Kit's role templates: the competencies a plan starts from, each
 * with why it matters and what a weak and a strong answer look like. All
 * our own words, written for hiring (the tools plan's phase 3, P3.6): they
 * don't follow any published competency model or framework, and they don't
 * have to match Scrum Master Growth's areas.
 *
 * Pure and server-safe (no React, no store): the page's Start form, Amr's
 * verbs and the AI task's answer without AI read the same lists. It ships
 * in the Hiring Kit's route chunk only; no shared module imports it.
 */

import type { HiringRoleTemplate } from "@/lib/stores/workspace-types";

/** A template's competency, as a plan copies it (at weight 2). */
export interface HiringTemplateCompetency {
  /** Unique across the templates: the bank's questions name it. */
  bankId: string;
  name: string;
  why: string;
  /** What a weak answer looks like. */
  low: string;
  /** What a strong answer looks like. */
  high: string;
}

/** The templates that bring competencies ("other" starts blank). */
export type HiringFilledTemplate = Exclude<HiringRoleTemplate, "other">;

export const HIRING_TEMPLATES: Readonly<
  Record<HiringFilledTemplate, readonly HiringTemplateCompetency[]>
> = {
  "scrum-master": [
    {
      bankId: "sm-facilitation",
      name: "Facilitation",
      why: "The team's events need someone who helps the room reach a result.",
      low: "Keeps to the agenda even when the room has stopped working.",
      high: "Notices when a meeting stalls and changes the format so people can decide.",
    },
    {
      bankId: "sm-coaching",
      name: "Coaching the team",
      why: "A Scrum Master helps the team solve its own problems rather than solving them for it.",
      low: "Gives answers and fixes things for the team.",
      high: "Asks questions that help the team find and own its next step.",
    },
    {
      bankId: "sm-blockers",
      name: "Removing blockers",
      why: "Work that waits costs the team and its customers.",
      low: "Logs blockers and waits for someone else to act.",
      high: "Gets the right people talking and follows up until the work moves again.",
    },
    {
      bankId: "sm-scrum",
      name: "Scrum in practice",
      why: "The framework only helps when the team understands why each part is there.",
      low: "Can name the events and roles but not what each one is for.",
      high: "Explains the purpose behind each part and adapts the practice, never the purpose.",
    },
    {
      bankId: "sm-po",
      name: "Working with the Product Owner",
      why: "A clear, ordered backlog depends on the Product Owner and the Scrum Master working well together.",
      low: "Leaves the backlog entirely to the Product Owner.",
      high: "Offers the Product Owner ways to set goals, order the backlog and refine items.",
    },
    {
      bankId: "sm-change",
      name: "Change beyond the team",
      why: "Many blockers sit in how the wider organisation works.",
      low: "Keeps the work inside the team's own walls.",
      high: "Builds allies across the organisation and changes one habit at a time.",
    },
    {
      bankId: "sm-conflict",
      name: "Handling conflict",
      why: "Disagreement is healthy until it stops the team from working together.",
      low: "Avoids tension, or settles it by deciding for people.",
      high: "Brings the disagreement into the open and helps people find a way forward.",
    },
    {
      bankId: "sm-evidence",
      name: "Learning from evidence",
      why: "Improvements should rest on what the team can see, not on hunches.",
      low: "Suggests changes from opinion alone.",
      high: "Uses data and the team's observations to choose an improvement and check it.",
    },
  ],
  "product-owner": [
    {
      bankId: "po-vision",
      name: "Vision and goals",
      why: "The team needs to know where the product is heading and why.",
      low: "Describes features rather than the outcome they serve.",
      high: "Sets clear goals that tie each sprint to the product's direction.",
    },
    {
      bankId: "po-ordering",
      name: "Ordering the backlog",
      why: "What comes first decides what value arrives first.",
      low: "Orders by who asked loudest or last.",
      high: "Orders by value, risk and learning, and can explain the order.",
    },
    {
      bankId: "po-stakeholders",
      name: "Working with stakeholders",
      why: "A product needs support and input from the people it affects.",
      low: "Takes every request at face value, or keeps away from stakeholders.",
      high: "Brings stakeholders into decisions and says no with reasons.",
    },
    {
      bankId: "po-users",
      name: "Learning what users need",
      why: "Building the wrong thing well is still waste.",
      low: "Relies on guesses about users.",
      high: "Talks to users and tests ideas before the team builds them.",
    },
    {
      bankId: "po-items",
      name: "Clear backlog items",
      why: "The team can only plan work it understands.",
      low: "Writes items that leave the team guessing.",
      high: "Writes items with a clear purpose and acceptance criteria anyone can check.",
    },
    {
      bankId: "po-outcomes",
      name: "Outcomes over output",
      why: "Shipping more features doesn't mean customers are better off.",
      low: "Measures success by how much was delivered.",
      high: "Measures success by what changed for users or for the business.",
    },
    {
      bankId: "po-forecasts",
      name: "Releases and forecasts",
      why: "Stakeholders plan around what the team can deliver, and when.",
      low: "Promises dates without looking at the team's own data.",
      high: "Forecasts from the team's real pace and explains how sure the forecast is.",
    },
    {
      bankId: "po-team",
      name: "Working with the team",
      why: "The team builds better when the Product Owner is close to the work.",
      low: "Hands over requirements and is hard to reach.",
      high: "Is easy to reach, shares context and invites the team's ideas.",
    },
  ],
  "agile-coach": [
    {
      bankId: "coach-conversations",
      name: "Coaching conversations",
      why: "People change most when they find their own answers.",
      low: "Tells people what to do.",
      high: "Listens closely and asks questions that open up new options.",
    },
    {
      bankId: "coach-learning",
      name: "Helping people learn",
      why: "New ways of working need practice, not only slides.",
      low: "Explains practices in long presentations.",
      high: "Designs short, hands-on learning that people use the next day.",
    },
    {
      bankId: "coach-change",
      name: "Change across teams",
      why: "Several teams changing at once need a shared direction.",
      low: "Rolls out one method the same way everywhere.",
      high: "Starts small, learns from the first teams and adjusts the approach.",
    },
    {
      bankId: "coach-leaders",
      name: "Working with leaders",
      why: "Teams can only go as far as their leaders let them.",
      low: "Keeps away from leaders, or only reports to them.",
      high: "Helps leaders see how their decisions affect teams, and change them.",
    },
    {
      bankId: "coach-dynamics",
      name: "Team dynamics",
      why: "How people work together shapes what they can deliver.",
      low: "Looks only at process and tools.",
      high: "Notices patterns in how people work together and helps the team talk about them.",
    },
    {
      bankId: "coach-impact",
      name: "Showing what changed",
      why: "Coaching earns trust when its effect can be seen.",
      low: "Can't say what improved because of the coaching.",
      high: "Tracks a few signals and shows what changed, good or bad.",
    },
  ],
  "team-member": [
    {
      bankId: "member-collab",
      name: "Working with others",
      why: "Most work in a team depends on someone else.",
      low: "Works alone and hands work over when it is finished.",
      high: "Pairs, asks for help early and helps others finish.",
    },
    {
      bankId: "member-ownership",
      name: "Ownership",
      why: "A team needs people who see work through.",
      low: "Waits to be told what to do next.",
      high: "Picks up what the team needs and follows it to the end.",
    },
    {
      bankId: "member-learning",
      name: "Learning and feedback",
      why: "Skills and products both get better through feedback.",
      low: "Hears feedback as criticism.",
      high: "Asks for feedback and acts on it.",
    },
    {
      bankId: "member-quality",
      name: "Care for quality",
      why: "Quality problems cost more the later they are found.",
      low: "Leaves testing and quality to others.",
      high: "Builds quality in and speaks up about shortcuts.",
    },
    {
      bankId: "member-communication",
      name: "Clear communication",
      why: "Misunderstandings slow the whole team down.",
      low: "Shares updates only when asked.",
      high: "Says what matters clearly and early, to the people who need it.",
    },
  ],
};

/** The templates that bring competencies, in the Start form's order. */
export const HIRING_FILLED_TEMPLATES: readonly HiringFilledTemplate[] = [
  "scrum-master",
  "product-owner",
  "agile-coach",
  "team-member",
];

/** A template's competencies; none for "other" (start blank) or an unknown template. */
export function templateCompetencies(
  template: HiringRoleTemplate | string
): readonly HiringTemplateCompetency[] {
  return Object.prototype.hasOwnProperty.call(HIRING_TEMPLATES, template)
    ? HIRING_TEMPLATES[template as HiringFilledTemplate]
    : [];
}

/** Every template's competency by its bank id. */
export function templateCompetency(bankId: string): HiringTemplateCompetency | undefined {
  for (const t of HIRING_FILLED_TEMPLATES) {
    const found = HIRING_TEMPLATES[t].find((c) => c.bankId === bankId);
    if (found) return found;
  }
  return undefined;
}

/** The template a bank competency belongs to, or null. */
export function templateOfCompetency(bankId: string): HiringFilledTemplate | null {
  for (const t of HIRING_FILLED_TEMPLATES) {
    if (HIRING_TEMPLATES[t].some((c) => c.bankId === bankId)) return t;
  }
  return null;
}
