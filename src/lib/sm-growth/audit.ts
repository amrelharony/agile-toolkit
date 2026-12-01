/**
 * Scrum Master Growth's Scrum audit: 28 lines in 8 sections about how the
 * team's Scrum runs, each answered Yes, Partly, No or Not sure
 * (`SM_AUDIT_ANSWERS`, stored in `SmAudit`). The last section is about the
 * Scrum Master's own work, in the first person. Every line is our own
 * words, with no credit (Decision D15 b's default); where a line rests on
 * a part of the 2020 Scrum Guide it links there (`guideRef`), and where a
 * tool helps it names one (`toolId`).
 *
 * Content for P3.5's Scrum Master Growth (the content step). Pure data;
 * type imports only, so the page and Amr's verbs load it on first use.
 * A line's id is permanent: a reworded line keeps its id only while its
 * meaning holds, and adding or removing a line bumps `SM_AUDIT_VERSION`.
 */

import type { GuideSectionId } from "@/lib/scrum-guide/ids";

/** The line set's version, stored on each audit (`SmAudit.version`). */
export const SM_AUDIT_VERSION = 1;

/** The most characters a line's text may have. */
export const SM_AUDIT_TEXT_MAX = 140;

/** A line's id: a lower-case letter, then up to 23 lower-case letters, digits or dashes (the CRUD's rule). */
export const SM_AUDIT_ITEM_ID_RE = /^[a-z][a-z0-9-]{0,23}$/;

/** The audit's sections, in the order the page shows them. */
export const SM_AUDIT_SECTIONS = [
  { id: "sprint", label: "The Sprint and its goal" },
  { id: "planning", label: "Sprint Planning" },
  { id: "daily", label: "Daily Scrum" },
  { id: "review", label: "Sprint Review" },
  { id: "retro", label: "Sprint Retrospective" },
  { id: "backlog", label: "Product Backlog and Product Goal" },
  { id: "done", label: "Definition of Done and the Increment" },
  { id: "role", label: "My own work as Scrum Master" },
] as const;

export type SmAuditSectionId = (typeof SM_AUDIT_SECTIONS)[number]["id"];

/** One line of the audit. */
export interface SmAuditItem {
  /** SM_AUDIT_ITEM_ID_RE; permanent. */
  id: string;
  section: SmAuditSectionId;
  /** At most SM_AUDIT_TEXT_MAX characters, our own words. */
  text: string;
  /** The part of the 2020 Scrum Guide the line rests on. */
  guideRef?: GuideSectionId;
  /** A tool that helps with it, by id. */
  toolId?: string;
}

/** Every line, section by section. */
export const SM_AUDIT_ITEMS: readonly SmAuditItem[] = [
  // The Sprint and its goal
  {
    id: "sprint-goal-known",
    section: "sprint",
    text: "Everyone on the team can say this Sprint's goal in one sentence.",
    guideRef: "sprint-goal",
    toolId: "sprint-goal",
  },
  {
    id: "sprint-length",
    section: "sprint",
    text: "Our Sprints keep one fixed length, and each starts as soon as the last one ends.",
    guideRef: "sprint",
  },
  {
    id: "sprint-protected",
    section: "sprint",
    text: "Work that would put the Sprint Goal at risk isn't added mid-Sprint.",
    guideRef: "sprint",
    toolId: "interrupt-buffer",
  },
  {
    id: "sprint-scope-agreed",
    section: "sprint",
    text: "When scope has to change, the Developers and the Product Owner agree it together.",
    guideRef: "sprint-goal",
  },
  // Sprint Planning
  {
    id: "plan-why",
    section: "planning",
    text: "Sprint Planning starts with why the Sprint is valuable, before the team chooses any work.",
    guideRef: "planning-why",
    toolId: "sprint-goal",
  },
  {
    id: "plan-forecast",
    section: "planning",
    text: "The Developers choose how much to take on, from recent results and the capacity ahead.",
    guideRef: "planning-what",
    toolId: "capacity-planner",
  },
  {
    id: "plan-first-days",
    section: "planning",
    text: "By the end of planning, the first few days of work are split into pieces of a day or less.",
    guideRef: "planning-how",
    toolId: "sprint-planning",
  },
  // Daily Scrum
  {
    id: "daily-goal",
    section: "daily",
    text: "The Daily Scrum is about progress towards the Sprint Goal, not status reports.",
    guideRef: "daily-scrum",
    toolId: "standup",
  },
  {
    id: "daily-short",
    section: "daily",
    text: "The Daily Scrum takes 15 minutes or less, at one time and place each day.",
    guideRef: "daily-scrum",
  },
  {
    id: "daily-plan",
    section: "daily",
    text: "Each Daily Scrum ends with a plan for the next day that the Developers own.",
    guideRef: "daily-scrum",
  },
  // Sprint Review
  {
    id: "review-stakeholders",
    section: "review",
    text: "Key stakeholders come to the Sprint Review and give real feedback.",
    guideRef: "sprint-review",
    toolId: "sprint-review",
  },
  {
    id: "review-next",
    section: "review",
    text: "The Review is a conversation about what to do next, not only a demo.",
    guideRef: "sprint-review",
  },
  {
    id: "review-backlog",
    section: "review",
    text: "The Product Backlog changes after the Review when we learn something new.",
    guideRef: "sprint-review",
  },
  // Sprint Retrospective
  {
    id: "retro-commit",
    section: "retro",
    text: "Each Retrospective ends with one or two improvements the team commits to.",
    guideRef: "sprint-retrospective",
    toolId: "retro",
  },
  {
    id: "retro-followed",
    section: "retro",
    text: "Improvements from the last Retrospective were finished or openly dropped.",
    guideRef: "sprint-retrospective",
    toolId: "retro-actions",
  },
  {
    id: "retro-real-issues",
    section: "retro",
    text: "People raise real problems at the Retrospective, not only safe ones.",
    toolId: "psych-safety",
  },
  {
    id: "retro-dod",
    section: "retro",
    text: "When quality slipped, the team looks at its Definition of Done in the Retrospective.",
    guideRef: "sprint-retrospective",
    toolId: "dod-builder",
  },
  // Product Backlog and Product Goal
  {
    id: "backlog-goal",
    section: "backlog",
    text: "We have a Product Goal that the whole team can explain.",
    guideRef: "product-goal",
    toolId: "product-goal",
  },
  {
    id: "backlog-ordered",
    section: "backlog",
    text: "The Product Backlog is in order, and the top items are clear enough to start.",
    guideRef: "product-backlog",
    toolId: "refinement",
  },
  {
    id: "backlog-one-owner",
    section: "backlog",
    text: "One Product Owner decides the order of the backlog, and others go to them to change it.",
    guideRef: "product-owner",
  },
  {
    id: "backlog-refined",
    section: "backlog",
    text: "Refinement happens every Sprint, with the Developers who will do the work.",
    guideRef: "product-backlog",
    toolId: "refinement",
  },
  // Definition of Done and the Increment
  {
    id: "done-written",
    section: "done",
    text: "Our Definition of Done is written down, and everyone can find it.",
    guideRef: "definition-of-done",
    toolId: "dod-builder",
  },
  {
    id: "done-held",
    section: "done",
    text: "Work that doesn't meet the Definition of Done goes back to the backlog, not into the Review.",
    guideRef: "definition-of-done",
  },
  {
    id: "done-usable",
    section: "done",
    text: "Every Sprint ends with at least one usable Increment.",
    guideRef: "increment",
    toolId: "release-readiness",
  },
  // My own work as Scrum Master
  {
    id: "role-coach",
    section: "role",
    text: "I coach the team rather than assign its work.",
    guideRef: "scrum-master",
    toolId: "coaching-studio",
  },
  {
    id: "role-impediments",
    section: "role",
    text: "I follow up on every impediment until it's cleared or the team chooses to live with it.",
    guideRef: "scrum-master",
    toolId: "impediments",
  },
  {
    id: "role-outside",
    section: "role",
    text: "I spend time each Sprint helping people outside the team understand Scrum.",
    guideRef: "scrum-master",
  },
  {
    id: "role-feedback",
    section: "role",
    text: "I've asked the team for feedback on my own work in the last three months.",
    toolId: "feedback-studio",
  },
];
