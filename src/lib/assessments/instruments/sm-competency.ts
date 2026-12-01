/**
 * Scrum Master Growth's self-check: 32 first-person statements in eight
 * areas, rated from "Not yet" to "I help others do it". The areas follow
 * the 2020 Scrum Guide's account of the Scrum Master's work (establishing
 * Scrum; serving the team, the Product Owner and the organisation) under
 * labels of our own, with no outside model's areas or wording and no
 * credit (Decision D15 c's default). Every statement, band and idea is our
 * own; each dimension's three bands carry the tool's ideas (`next`), a
 * step doable in a sprint or two, so there is no second list of steps.
 *
 * Loaded only through `loadInstrument("sm-competency")`.
 */

import type { AssessmentBand, AssessmentInstrument } from "../types";

/** A dimension's three bands: Starting out [1, 2.5), Growing [2.5, 3.75), Strong [3.75, 5]. */
function bands(
  starting: Omit<AssessmentBand, "min" | "max" | "label">,
  growing: Omit<AssessmentBand, "min" | "max" | "label">,
  strong: Omit<AssessmentBand, "min" | "max" | "label">
): AssessmentBand[] {
  return [
    { min: 1, max: 2.5, label: "Starting out", ...starting },
    { min: 2.5, max: 3.75, label: "Growing", ...growing },
    { min: 3.75, max: 5, label: "Strong", ...strong },
  ];
}

export const instrument: AssessmentInstrument = {
  id: "sm-competency",
  version: 1,
  toolId: "sm-growth",
  name: "Scrum Master self-check",
  about:
    "Thirty-two statements about your own work as a Scrum Master, in eight areas that follow the role as the 2020 Scrum Guide describes it. Rate how often each one is true for you today.",
  useWhen:
    "Once a quarter to see where you're growing, before a talk about your growth, or when you're new in the role.",
  time: "15 minutes",
  family: "Scrum Master growth",
  respondent: "self",
  scale: {
    id: "sm-practice",
    points: [
      { value: 1, label: "Not yet" },
      { value: 2, label: "Sometimes" },
      { value: 3, label: "Usually" },
      { value: 4, label: "Reliably" },
      { value: 5, label: "I help others do it" },
    ],
  },
  dimensions: [
    {
      id: "empiricism",
      label: "Scrum and empiricism",
      about: "Helping the team and others understand Scrum, and decide from what they see.",
      bands: bands(
        {
          meaning:
            "Scrum's ideas don't shape how the team works yet, so its events can feel like rituals.",
          next: "Read one part of the Scrum Guide with the team each week for a month, and talk about what it means for you.",
          toolId: "scrum-guide",
        },
        {
          meaning:
            "You make the work visible and explain Scrum, but what the team inspects doesn't always lead to change.",
          next: "Run a short Scrum Guide quiz with the team and talk over the answers most people missed.",
          toolId: "quiz",
        },
        {
          meaning:
            "The team works from evidence and changes course soon after it learns something.",
          next: "Coach a teammate to explain why an event exists, in their own words, before the next one starts.",
          toolId: "coaching-studio",
        }
      ),
    },
    {
      id: "events",
      label: "Events that work",
      about: "Planning, running and closing Scrum's events so they serve their purpose.",
      bands: bands(
        {
          meaning: "Events often run long, drift from their purpose or get skipped.",
          next: "Put each event's purpose and timebox at the top of its agenda for two Sprints, then ask the team at the retro what changed.",
          toolId: "retro",
        },
        {
          meaning: "Events mostly work, but a few voices fill the room or outcomes get lost.",
          next: "Try one Liberating Structure in your next event so every person adds something.",
          toolId: "liberating-structures",
        },
        {
          meaning: "Events are focused, end on time and include everyone.",
          next: "Let a team member facilitate the next Retrospective, and note what you see for a short debrief.",
          toolId: "sm-notebook",
        }
      ),
    },
    {
      id: "self-managing",
      label: "A self-managing team",
      about: "Growing a team that plans, decides and solves problems for itself.",
      bands: bands(
        {
          meaning: "You often decide or assign the work, so the team waits for direction.",
          next: "In your next three conversations with the team, ask a question before you offer any answer.",
          toolId: "coaching-studio",
        },
        {
          meaning: "The team decides more for itself, but turns to you when things get hard.",
          next: "Agree with the team how it makes decisions, and add that to its working agreement.",
          toolId: "working-agreement",
        },
        {
          meaning: "The team plans, decides and solves problems with little help from you.",
          next: "Map the team's skills together and pick one gap to close by pairing this Sprint.",
          toolId: "skills-matrix",
        }
      ),
    },
    {
      id: "done",
      label: "Quality and Done",
      about: "Keeping a shared standard for finished work, and holding to it.",
      bands: bands(
        {
          meaning: "Done isn't written down or isn't shared, so quality varies from item to item.",
          next: "Draft a Definition of Done with the team in one short session and put it where everyone works.",
          toolId: "dod-builder",
        },
        {
          meaning: "There is a Definition of Done, but it slips under pressure or rarely changes.",
          next: "At the next retro, pick one quality problem and add a line to the Definition of Done that would catch it.",
          toolId: "retro",
        },
        {
          meaning: "The team holds to Done and raises the bar as it learns.",
          next: "Go through release readiness with the team before the next release and close one gap you find.",
          toolId: "release-readiness",
        }
      ),
    },
    {
      id: "clearing",
      label: "Clearing the way",
      about: "Getting blockers removed, and helping the team remove its own.",
      bands: bands(
        {
          meaning: "Blockers stay open for days, and nobody tracks them in one place.",
          next: "Start one visible list of impediments, each with an owner, and go through it twice a week.",
          toolId: "impediments",
        },
        {
          meaning: "You clear blockers, but the same kinds keep coming back.",
          next: "Take one blocker that keeps coming back through a root cause session with the team.",
          toolId: "root-cause",
        },
        {
          meaning: "Blockers get cleared fast, and the team removes many of them itself.",
          next: "Agree with leaders on who decides each kind of request, so fewer blockers reach the team.",
          toolId: "raci",
        }
      ),
    },
    {
      id: "product",
      label: "Helping the Product Owner",
      about: "Supporting the Product Owner with the Product Goal, the backlog and stakeholders.",
      bands: bands(
        {
          meaning: "The backlog is long or unclear, and the Product Goal is missing or unknown.",
          next: "Hold a short session with the Product Owner to write or sharpen the Product Goal.",
          toolId: "product-goal",
        },
        {
          meaning:
            "There is a goal and an ordered backlog, but items often reach the Sprint unclear.",
          next: "Set up a regular refinement slot each Sprint with the Product Owner and the Developers.",
          toolId: "refinement",
        },
        {
          meaning: "You and the Product Owner work as partners, and the backlog stays clear.",
          next: "Help the Product Owner link each of the next three Sprint Goals to the Product Goal.",
          toolId: "sprint-goal",
        }
      ),
    },
    {
      id: "organisation",
      label: "Scrum in the organisation",
      about: "Helping people beyond the team understand Scrum and change what gets in its way.",
      bands: bands(
        {
          meaning: "Scrum stops at the team's edge, and habits outside it often undo it.",
          next: "Book a monthly 1:1 with one manager to talk about what slows the team down.",
          toolId: "one-on-one",
        },
        {
          meaning:
            "Some leaders back Scrum, but rules and measures elsewhere still get in the way.",
          next: "Show leaders one blocker from the wider organisation, with what it costs the team.",
          toolId: "impediments",
        },
        {
          meaning: "Leaders understand Scrum and help change what gets in the team's way.",
          next: "Start or join a community of practice so Scrum Masters can learn from each other.",
          toolId: "community-of-practice",
        }
      ),
    },
    {
      id: "reflection",
      label: "Learning and reflection",
      about: "Looking at your own work, asking for feedback and learning on purpose.",
      bands: bands(
        {
          meaning: "You rarely step back to look at your own work or ask for feedback.",
          next: "After each Retrospective, write three lines in a notebook: what you tried and what you noticed.",
          toolId: "sm-notebook",
        },
        {
          meaning: "You learn and reflect, but not often enough to see patterns in your work.",
          next: "Ask the team for feedback on your work in a short anonymous round.",
          toolId: "feedback-studio",
        },
        {
          meaning: "You learn steadily and help other people grow.",
          next: "Plan a short session to teach something you learned to other Scrum Masters.",
          toolId: "training-planner",
        }
      ),
    },
  ],
  items: [
    // Scrum and empiricism
    {
      id: "emp-visible",
      text: "I make sure the team's work and progress are visible to everyone who needs them.",
      dimension: "empiricism",
    },
    {
      id: "emp-explain",
      text: "When someone asks why we do an event or keep an artifact, I can explain its purpose plainly.",
      dimension: "empiricism",
    },
    {
      id: "emp-evidence",
      text: "I help the team base decisions on what it has seen and measured rather than on guesses.",
      dimension: "empiricism",
    },
    {
      id: "emp-adapt",
      text: "When something we inspect looks wrong, I help the team change course soon after.",
      dimension: "empiricism",
    },
    // Events that work
    {
      id: "evt-purpose",
      text: "I agree each event's purpose and timebox with the team before it starts.",
      dimension: "events",
    },
    {
      id: "evt-timebox",
      text: "The events I facilitate finish within their timebox, without a rush in the last few minutes.",
      dimension: "events",
    },
    {
      id: "evt-quiet",
      text: "Quiet people get heard in the sessions I run.",
      dimension: "events",
    },
    {
      id: "evt-outcome",
      text: "Each event I facilitate ends with a clear outcome the team can act on.",
      dimension: "events",
    },
    // A self-managing team
    {
      id: "self-assign",
      text: "I hold back from assigning work, even when I would split it differently.",
      dimension: "self-managing",
    },
    {
      id: "self-questions",
      text: "I ask questions that help the team find its own answer before I offer mine.",
      dimension: "self-managing",
    },
    {
      id: "self-conflict",
      text: "I help the team work through disagreements instead of settling them myself.",
      dimension: "self-managing",
    },
    {
      id: "self-skills",
      text: "I encourage people to learn skills beyond their speciality, so the team relies less on any one person.",
      dimension: "self-managing",
    },
    // Quality and Done
    {
      id: "done-shared",
      text: "I make sure the team has a Definition of Done that everyone can find and explain.",
      dimension: "done",
    },
    {
      id: "done-hold",
      text: "I speak up when unfinished work is about to be called done.",
      dimension: "done",
    },
    {
      id: "done-revisit",
      text: "I help the team revisit its Definition of Done when quality problems repeat.",
      dimension: "done",
    },
    {
      id: "done-debt",
      text: "I make technical debt and quality risks visible to the Product Owner.",
      dimension: "done",
    },
    // Clearing the way
    {
      id: "clear-track",
      text: "I keep a visible list of impediments and who is working on each one.",
      dimension: "clearing",
    },
    {
      id: "clear-escalate",
      text: "I take blockers the team can't solve to the people who can, and I follow up.",
      dimension: "clearing",
    },
    {
      id: "clear-protect",
      text: "I protect the team from work that goes around the Product Owner during the Sprint.",
      dimension: "clearing",
    },
    {
      id: "clear-coach",
      text: "I coach the team to remove the impediments it can handle by itself.",
      dimension: "clearing",
    },
    // Helping the Product Owner
    {
      id: "prod-goal",
      text: "I help the Product Owner shape a Product Goal the team can explain.",
      dimension: "product",
    },
    {
      id: "prod-backlog",
      text: "I help the Product Owner keep the top of the backlog clear and in order.",
      dimension: "product",
    },
    {
      id: "prod-stakeholders",
      text: "I bring stakeholders and the team together so that feedback reaches the backlog.",
      dimension: "product",
    },
    {
      id: "prod-refine",
      text: "I make sure the team and the Product Owner refine items before Sprint Planning.",
      dimension: "product",
    },
    // Scrum in the organisation
    {
      id: "org-teach",
      text: "I help managers and stakeholders understand how Scrum works and why.",
      dimension: "organisation",
    },
    {
      id: "org-barriers",
      text: "I work on rules or habits in the organisation that slow the team down.",
      dimension: "organisation",
    },
    {
      id: "org-network",
      text: "I build working relationships with other Scrum Masters and with leaders.",
      dimension: "organisation",
    },
    {
      id: "org-measures",
      text: "I steer people away from measures that hurt teams, such as comparing velocity between teams.",
      dimension: "organisation",
    },
    // Learning and reflection
    {
      id: "refl-feedback",
      text: "I ask the team for feedback on my own work at least once a quarter.",
      dimension: "reflection",
    },
    {
      id: "refl-learn",
      text: "I set aside time each month to learn something new about my role.",
      dimension: "reflection",
    },
    {
      id: "refl-try",
      text: "I try new facilitation or coaching techniques and reflect on how they went.",
      dimension: "reflection",
    },
    {
      id: "refl-notes",
      text: "I keep notes on what I tried as a Scrum Master and what changed.",
      dimension: "reflection",
    },
  ],
  overall: true,
  scoring: { kind: "mean" },
  minResponses: 1,
};
