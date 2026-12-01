/**
 * Quiz's built-in set "Product ownership": 10 questions on goals, ordering
 * the backlog, stakeholders and value. Our own words, never from a
 * published exam, open assessment or practice test. Loaded on first use
 * through `loadBuiltInSet("product-ownership")`.
 */

import type { BuiltInSet } from "./types";

export const set: BuiltInSet = {
  id: "product-ownership",
  title: "Product ownership",
  about:
    "Ten questions on goals, ordering the backlog, stakeholders and value, for Product Owners and the people who work with them.",
  questions: [
    {
      id: "product-ownership-01",
      kind: "single",
      topic: "Product Goal",
      guideRef: "product-goal",
      prompt: "What is a Product Goal?",
      options: [
        "The list of features promised for the next release",
        "A longer-term target for the product that the team works towards",
        "The goal of a single Sprint",
        "A sales or revenue target that management sets for the product each year",
      ],
      answer: [1],
      explain:
        "The Product Goal is a longer-term target for the product; the backlog fills in what will get there.",
    },
    {
      id: "product-ownership-02",
      kind: "single",
      topic: "Backlog",
      prompt: "Which is the best reason to put an item at the top of the Product Backlog?",
      options: [
        "It was asked for first, so it has waited longest",
        "The most senior stakeholder wants it",
        "It is the quickest and easiest item to build",
        "It brings the most value for its cost right now",
      ],
      answer: [3],
      explain: "Ordering by value against cost and risk puts the most rewarding work first.",
    },
    {
      id: "product-ownership-03",
      kind: "truefalse",
      topic: "Backlog",
      guideRef: "product-backlog",
      prompt:
        "A Product Backlog item must be fully specified before it can be added to the backlog.",
      options: ["True", "False"],
      answer: [1],
      explain: "Items start rough and gain detail through refinement as they near the top.",
    },
    {
      id: "product-ownership-04",
      kind: "single",
      topic: "Stakeholders",
      guideRef: "product-owner",
      prompt:
        "Two stakeholders want opposite things from the next release. What should the Product Owner do?",
      options: [
        "Weigh both against the Product Goal, decide and explain why",
        "Build half of each request so that both stakeholders get something",
        "Let the Developers choose between the two in Sprint Planning",
        "Wait until the stakeholders agree",
      ],
      answer: [0],
      explain:
        "The Product Owner balances many stakeholders' needs and makes the decision visible in the backlog's order.",
    },
    {
      id: "product-ownership-05",
      kind: "multi",
      topic: "Value",
      prompt:
        "Which of these help you tell whether a release delivered value? Pick all that apply.",
      options: [
        "How many story points were finished",
        "Customer feedback",
        "How many features shipped",
        "Whether the outcome you expected happened",
      ],
      answer: [1, 3],
      explain:
        "Points and feature counts measure output, not value; feedback and the outcomes you expected show whether the release helped.",
    },
    {
      id: "product-ownership-06",
      kind: "single",
      topic: "Value",
      prompt: "What is an outcome, as opposed to an output?",
      options: [
        "A feature that shipped to customers on time",
        "A document or report the team wrote for stakeholders",
        "A change in what customers do or achieve",
        "The number of tasks completed in a Sprint",
      ],
      answer: [2],
      explain:
        "Outputs are things the team makes; outcomes are the changes those things bring about for people.",
    },
    {
      id: "product-ownership-07",
      kind: "single",
      topic: "Backlog",
      prompt:
        "The backlog has grown to 600 items, many of them years old. What is a good first step?",
      options: [
        "Estimate every item in detail so the size of it all is clear",
        "Remove or archive items that no longer serve the Product Goal",
        "Split it into ten backlogs",
        "Mark every item high priority",
      ],
      answer: [1],
      explain:
        "A shorter backlog focused on the Product Goal is easier to order and keep transparent.",
    },
    {
      id: "product-ownership-08",
      kind: "truefalse",
      topic: "Product Goal",
      guideRef: "team",
      prompt:
        "When several Scrum Teams build one product, they share one Product Owner and one Product Backlog.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "However many teams work on a product, it keeps one Product Goal, one Product Backlog and one Product Owner.",
    },
    {
      id: "product-ownership-09",
      kind: "single",
      topic: "Stakeholders",
      prompt:
        "A stakeholder asks for a fixed date and full scope a year out. What is the most honest answer?",
      options: [
        "Promise the exact date and scope, then work overtime to hit it",
        "Refuse to give any forecast",
        "Add a year to the date to be safe",
        "Give a forecast as a range and update it every Sprint",
      ],
      answer: [3],
      explain:
        "Complex work is uncertain, so a range updated as results come in is more honest than a single promise.",
    },
    {
      id: "product-ownership-10",
      kind: "single",
      topic: "Value",
      prompt: "Why might a Product Owner release a small part of a feature early?",
      options: [
        "To learn from real users before building the rest",
        "To make the Sprint look busy",
        "Because half-finished work counts as done",
        "To skip the Sprint Review",
      ],
      answer: [0],
      explain:
        "An early release tests the idea with real users, so the next steps rest on evidence rather than guesses.",
    },
  ],
};
