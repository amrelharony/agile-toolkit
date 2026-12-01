/**
 * Quiz's built-in set "The Scrum Guide": 20 questions about the 2020 Scrum
 * Guide, each linked to the part it covers (`guideRef`). Written for this
 * toolkit in our own words: no sentence comes from the Guide or from any
 * published exam, open assessment or practice test. Loaded on first use
 * through `loadBuiltInSet("scrum-guide")`.
 */

import type { BuiltInSet } from "./types";

export const set: BuiltInSet = {
  id: "scrum-guide",
  title: "The Scrum Guide",
  about:
    "Questions written for this toolkit about the 2020 Scrum Guide by Ken Schwaber and Jeff Sutherland, each linked to the part it covers.",
  questions: [
    {
      id: "scrum-guide-01",
      kind: "single",
      topic: "Theory and values",
      guideRef: "definition",
      prompt: "How does the 2020 Scrum Guide describe Scrum?",
      options: [
        "A full method that spells out every practice",
        "A lightweight framework for complex problems",
        "A project plan for work with fixed scope",
        "A set of rules for software teams only",
      ],
      answer: [1],
      explain:
        "The Guide calls Scrum lightweight and deliberately incomplete, so teams bring their own practices to complex work.",
    },
    {
      id: "scrum-guide-02",
      kind: "single",
      topic: "Theory and values",
      guideRef: "theory",
      prompt: "Scrum rests on empiricism and on which other way of thinking?",
      options: ["Design thinking", "Systems thinking", "Lean thinking", "Critical thinking"],
      answer: [2],
      explain:
        "The Guide names empiricism and lean thinking, which cuts waste and keeps attention on what matters.",
    },
    {
      id: "scrum-guide-03",
      kind: "order",
      topic: "Theory and values",
      guideRef: "theory",
      prompt: "Put Scrum's three pillars in order, each one making the next possible.",
      options: ["Transparency", "Inspection", "Adaptation"],
      answer: [0, 1, 2],
      explain: "You can only inspect what is visible, and only adapt once you have inspected.",
    },
    {
      id: "scrum-guide-04",
      kind: "multi",
      topic: "Theory and values",
      guideRef: "values",
      prompt: "Which of these are Scrum values? Pick all that apply.",
      options: ["Focus", "Speed", "Simplicity", "Courage"],
      answer: [0, 3],
      explain:
        "The five values are commitment, focus, openness, respect and courage; speed and simplicity aren't among them.",
    },
    {
      id: "scrum-guide-05",
      kind: "single",
      topic: "Scrum Team",
      guideRef: "team",
      prompt: "How many Product Owners does a Scrum Team have?",
      options: [
        "One per stakeholder group",
        "Exactly one",
        "As many as the backlog needs",
        "None, the team shares the role",
      ],
      answer: [1],
      explain: "A Scrum Team has one Product Owner and one Scrum Master, plus its Developers.",
    },
    {
      id: "scrum-guide-06",
      kind: "truefalse",
      topic: "Scrum Team",
      guideRef: "team",
      prompt: "A Scrum Team's testers count as Developers, not as a separate testing sub-team.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "The Guide rules out teams within the team and any hierarchy inside it, so everyone who helps build the Increment is a Developer.",
    },
    {
      id: "scrum-guide-07",
      kind: "multi",
      topic: "Scrum Team",
      guideRef: "developers",
      prompt: "Which of these are the Developers always accountable for? Pick all that apply.",
      options: [
        "Making the plan for the Sprint",
        "Adjusting their plan daily to reach the Sprint Goal",
        "Keeping each other to professional standards",
        "Ordering the Product Backlog",
      ],
      answer: [0, 1, 2],
      explain:
        "Ordering the Product Backlog is the Product Owner's job; the other three belong to the Developers.",
    },
    {
      id: "scrum-guide-08",
      kind: "truefalse",
      topic: "Scrum Team",
      guideRef: "product-owner",
      prompt:
        "The Product Owner may ask others to do Product Backlog work but stays accountable for it.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "Others can help with the work, yet the accountability for the Product Backlog stays with the Product Owner.",
    },
    {
      id: "scrum-guide-09",
      kind: "single",
      topic: "Scrum Team",
      guideRef: "scrum-master",
      prompt: "In the 2020 Guide, what is the Scrum Master accountable for?",
      options: [
        "Maximising the value of the product",
        "Assigning the Developers' daily tasks",
        "Signing off each Increment",
        "The Scrum Team's effectiveness",
      ],
      answer: [3],
      explain:
        "Value is the Product Owner's accountability; the Scrum Master answers for establishing Scrum and for how effective the team is.",
    },
    {
      id: "scrum-guide-10",
      kind: "single",
      topic: "Events",
      guideRef: "sprint",
      prompt: "What is the longest a Sprint may last?",
      options: ["One month", "Two weeks", "Six weeks", "One quarter"],
      answer: [0],
      explain:
        "Sprints keep a fixed length of a month or less, and the next one begins as soon as the last ends.",
    },
    {
      id: "scrum-guide-11",
      kind: "single",
      topic: "Events",
      guideRef: "sprint",
      prompt: "Who may cancel a Sprint?",
      options: [
        "The Scrum Master, after asking the team",
        "The Developers, by a majority",
        "Only the Product Owner",
        "Any stakeholder who funds the work",
      ],
      answer: [2],
      explain:
        "A Sprint can be cancelled when its goal no longer makes sense, and only the Product Owner has that authority.",
    },
    {
      id: "scrum-guide-12",
      kind: "order",
      topic: "Events",
      guideRef: "planning-why",
      prompt: "Put Sprint Planning's three topics in the order the Guide gives them.",
      options: [
        "Why the Sprint is worth doing",
        "What the team can finish",
        "How the work will get done",
      ],
      answer: [0, 1, 2],
      explain:
        "The 2020 Guide starts with why, which shapes the Sprint Goal, before choosing what and planning how.",
    },
    {
      id: "scrum-guide-13",
      kind: "truefalse",
      topic: "Events",
      guideRef: "planning-how",
      prompt:
        "In Sprint Planning, the Product Owner decides how the Developers will turn backlog items into an Increment.",
      options: ["True", "False"],
      answer: [1],
      explain: "How to do the work is for the Developers alone to decide; nobody else tells them.",
    },
    {
      id: "scrum-guide-14",
      kind: "single",
      topic: "Events",
      guideRef: "daily-scrum",
      prompt: "How long is the Daily Scrum?",
      options: ["30 minutes", "15 minutes", "As long as the team needs", "5 minutes a person"],
      answer: [1],
      explain: "The Developers keep it to 15 minutes, at one time and place each working day.",
    },
    {
      id: "scrum-guide-15",
      kind: "truefalse",
      topic: "Events",
      guideRef: "daily-scrum",
      prompt: "The 2020 Guide requires the Daily Scrum to answer three set questions.",
      options: ["True", "False"],
      answer: [1],
      explain:
        "The 2020 Guide dropped the three questions earlier editions suggested; the Developers choose any format that checks progress towards the Sprint Goal.",
    },
    {
      id: "scrum-guide-16",
      kind: "single",
      topic: "Events",
      guideRef: "sprint-review",
      prompt: "What should the Sprint Review be?",
      options: [
        "A demo the team gives with no discussion",
        "A sign-off gate before any release",
        "A working session with stakeholders on what to do next",
        "A review of each person's performance",
      ],
      answer: [2],
      explain:
        "The team and its stakeholders look at what was done and what changed, then decide together what comes next.",
    },
    {
      id: "scrum-guide-17",
      kind: "single",
      topic: "Events",
      guideRef: "sprint-retrospective",
      prompt: "For a one-month Sprint, what is the longest the Sprint Retrospective may take?",
      options: ["One hour", "Three hours", "Four hours", "Eight hours"],
      answer: [1],
      explain:
        "For a one-month Sprint the Retrospective takes at most three hours, the Review four and Planning eight; shorter Sprints usually need less.",
    },
    {
      id: "scrum-guide-18",
      kind: "single",
      topic: "Artifacts",
      guideRef: "artifacts",
      prompt: "Which commitment belongs to the Increment?",
      options: [
        "The Sprint Goal",
        "The Product Goal",
        "The release plan",
        "The Definition of Done",
      ],
      answer: [3],
      explain:
        "Each artifact has one commitment: the Product Goal for the Product Backlog, the Sprint Goal for the Sprint Backlog and the Definition of Done for the Increment.",
    },
    {
      id: "scrum-guide-19",
      kind: "single",
      topic: "Artifacts",
      guideRef: "definition-of-done",
      prompt:
        "A backlog item doesn't meet the Definition of Done when the Sprint ends. What happens to it?",
      options: [
        "It goes back to the Product Backlog",
        "It is shown at the Sprint Review as nearly done",
        "It is released with a note of known issues",
        "It counts for half its size",
      ],
      answer: [0],
      explain:
        "Work that misses the Definition of Done isn't part of the Increment, so it can't be released or shown; it goes back to the Product Backlog.",
    },
    {
      id: "scrum-guide-20",
      kind: "multi",
      topic: "Artifacts",
      guideRef: "sprint-backlog",
      prompt: "What makes up the Sprint Backlog? Pick all that apply.",
      options: [
        "The Definition of Done",
        "The Sprint Goal",
        "The Product Backlog items picked for the Sprint",
        "A plan for delivering them",
      ],
      answer: [1, 2, 3],
      explain:
        "The Sprint Backlog holds the why (the Sprint Goal), the what (the chosen items) and the how (the plan); the Definition of Done is the Increment's commitment.",
    },
  ],
};
