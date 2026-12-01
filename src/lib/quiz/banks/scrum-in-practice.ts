/**
 * Quiz's built-in set "Scrum in practice": 12 everyday situations a Scrum
 * Team meets and what the 2020 Scrum Guide suggests, most linked to the
 * part of the Guide they rest on. Our own words throughout, never from a
 * published exam, open assessment or practice test. Loaded on first use
 * through `loadBuiltInSet("scrum-in-practice")`.
 */

import type { BuiltInSet } from "./types";

export const set: BuiltInSet = {
  id: "scrum-in-practice",
  title: "Scrum in practice",
  about:
    "Twelve everyday situations a Scrum Team meets, and what the 2020 Scrum Guide suggests doing about each.",
  questions: [
    {
      id: "scrum-in-practice-01",
      kind: "single",
      topic: "Planning",
      guideRef: "sprint-goal",
      prompt:
        "Mid-Sprint, the team finds one planned item is far bigger than expected. What is the best first step?",
      options: [
        "Work late for the rest of the Sprint so every planned item still gets done",
        "Talk scope over with the Product Owner, keeping the Sprint Goal",
        "Ask the Scrum Master to cancel the Sprint and plan a new one",
        "Drop the item quietly",
      ],
      answer: [1],
      explain:
        "As the team learns, it can agree a new scope with the Product Owner, as long as the Sprint Goal holds.",
    },
    {
      id: "scrum-in-practice-02",
      kind: "single",
      topic: "Daily Scrum",
      guideRef: "daily-scrum",
      prompt:
        "The Daily Scrum has become each person reporting status to a manager. What would help most?",
      options: [
        "Make it longer so everyone can give more detail",
        "Replace it with a weekly status email",
        "Have the Scrum Master run it and take notes",
        "Refocus it on the Sprint Goal and the plan for the next day",
      ],
      answer: [3],
      explain:
        "The Daily Scrum belongs to the Developers and is for adjusting their plan towards the Sprint Goal, not for reporting.",
    },
    {
      id: "scrum-in-practice-03",
      kind: "single",
      topic: "Retrospective",
      guideRef: "sprint-retrospective",
      prompt:
        "The team leaves every Retrospective with ten actions and finishes none of them. What is a good change?",
      options: [
        "Pick one or two improvements and put them in the next Sprint",
        "Hold the Retrospective less often so there are fewer actions to track",
        "Let the Scrum Master choose every action",
        "Write a longer description for each action so nobody misreads it",
      ],
      answer: [0],
      explain:
        "A few changes the team commits to, planned into the next Sprint like any other work, beat a long list nobody gets to.",
    },
    {
      id: "scrum-in-practice-04",
      kind: "truefalse",
      topic: "Roles",
      guideRef: "sprint",
      prompt:
        "A senior manager may switch the Developers to a new urgent feature mid-Sprint without involving the Product Owner.",
      options: ["True", "False"],
      answer: [1],
      explain:
        "Changes to the work go through the Product Owner, and nothing that puts the Sprint Goal at risk should be added mid-Sprint.",
    },
    {
      id: "scrum-in-practice-05",
      kind: "single",
      topic: "Review",
      guideRef: "sprint-review",
      prompt:
        "Stakeholders have stopped coming to the Sprint Review. Which change is most likely to bring them back?",
      options: [
        "Send them the slides afterwards so they can skip the meeting",
        "Let them try the product and help shape what comes next",
        "Keep it short and scripted, with no time left for questions",
        "Invite them only to the Review just before a release",
      ],
      answer: [1],
      explain:
        "A Review that asks for real feedback and changes the backlog gives stakeholders a reason to come.",
    },
    {
      id: "scrum-in-practice-06",
      kind: "single",
      topic: "Quality",
      guideRef: "definition-of-done",
      prompt:
        "Two Scrum Teams work on the same product. How should they handle the Definition of Done?",
      options: [
        "Each team keeps its own, whatever the other team decides",
        "Only the team that releases the product needs one",
        "They agree one shared Definition of Done and both follow it",
        "The Product Owner writes a fresh one for both teams each Sprint",
      ],
      answer: [2],
      explain: "Teams building one product define and follow the same Definition of Done together.",
    },
    {
      id: "scrum-in-practice-07",
      kind: "single",
      topic: "Roles",
      guideRef: "scrum-master",
      prompt:
        "A Developer keeps getting blocked by slow approvals from another department. What should the Scrum Master do?",
      options: [
        "Tell the Developer to wait patiently until the approvals arrive",
        "Do the Developer's work in the meantime",
        "Work with the other department to get the blocker removed",
        "Report the Developer to their manager for being slow",
      ],
      answer: [2],
      explain:
        "Getting impediments removed, including barriers between the team and the rest of the organisation, is part of the Scrum Master's work.",
    },
    {
      id: "scrum-in-practice-08",
      kind: "single",
      topic: "Planning",
      guideRef: "planning-what",
      prompt:
        "The team has missed its forecast for three Sprints in a row. What is a sensible way to plan the next one?",
      options: [
        "Commit to more work than usual to catch up on what was missed",
        "Skip Sprint Planning this time and just carry on with the work",
        "Let a manager set how many items the team takes on",
        "Forecast from what was really finished lately",
      ],
      answer: [3],
      explain:
        "Recent results, the capacity ahead and the Definition of Done make a forecast more reliable than hope.",
    },
    {
      id: "scrum-in-practice-09",
      kind: "truefalse",
      topic: "Backlog",
      guideRef: "product-backlog",
      prompt:
        "Product Backlog refinement carries on through every Sprint, not only before the first one.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "Refinement goes on all the time: items are split and clarified as the team learns, Sprint after Sprint.",
    },
    {
      id: "scrum-in-practice-10",
      kind: "single",
      topic: "Backlog",
      guideRef: "product-backlog",
      prompt:
        "The Product Owner wants to put sizes on items before the team has seen them. Who should size the work?",
      options: [
        "The Developers who will do it",
        "The Product Owner alone",
        "The Scrum Master",
        "Stakeholders, by vote",
      ],
      answer: [0],
      explain:
        "Sizing belongs to the Developers doing the work; the Product Owner can help them understand the trade-offs.",
    },
    {
      id: "scrum-in-practice-11",
      kind: "truefalse",
      topic: "Quality",
      guideRef: "increment",
      prompt: "The team may release an Increment to users before the Sprint ends.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "Work can reach users as soon as it meets the Definition of Done; it doesn't have to wait for the Review.",
    },
    {
      id: "scrum-in-practice-12",
      kind: "order",
      topic: "Events",
      guideRef: "events",
      prompt: "Put these events in the order they happen in a Sprint.",
      options: ["Sprint Planning", "Daily Scrum", "Sprint Review", "Sprint Retrospective"],
      answer: [0, 1, 2, 3],
      explain:
        "Planning opens the Sprint, Daily Scrums run through it, the Review comes next to last and the Retrospective closes it.",
    },
  ],
};
