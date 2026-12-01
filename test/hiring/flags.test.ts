/**
 * lib/hiring/flags: the question checks (closed, leading, two in one,
 * vague, not about the work) and the evidence check, with the false
 * positives each must never raise.
 */

import { describe, expect, it } from "vitest";
import {
  EVIDENCE_FLAG_TEXT,
  HIRING_QUESTION_FLAGS,
  QUESTION_FLAG_NAME,
  QUESTION_FLAG_TEXT,
  evidenceFlags,
  isNotAboutWork,
  questionFlags,
} from "@/lib/hiring/flags";

const OPEN = "Tell me about a time a sprint went badly. What did you change afterwards?";

describe("questionFlags", () => {
  it("raises nothing for an open question about one real piece of work", () => {
    expect(questionFlags(OPEN)).toEqual([]);
    expect(
      questionFlags("Walk me through how you would plan the first sprint of a new team.")
    ).toEqual([]);
    expect(questionFlags("")).toEqual([]);
    expect(questionFlags(undefined as unknown as string)).toEqual([]);
  });

  it("flags a question that can be answered with yes or no", () => {
    for (const q of [
      "Do you like running retrospectives with a new team?",
      "Did you ever change a team's Daily Scrum format?",
      "Are you comfortable telling a manager no?",
      "Is facilitation something you enjoy doing at work?",
      "Can you work with a Product Owner who is rarely there?",
      "Have you coached a team through a reorganisation before?",
      "Would you change the Sprint Review if stakeholders stopped coming?",
      "Your team missed the goal twice. Would you change the length of the sprint?",
    ]) {
      expect(questionFlags(q), q).toContain("closed");
    }
    expect(questionFlags("Describe what you did. How did it go for the team?")).not.toContain(
      "closed"
    );
  });

  it("flags a leading question", () => {
    for (const q of [
      "Pairing makes code better, don't you think so as well?",
      "Short sprints are best for a new team, wouldn't you agree with that?",
      "Retrospectives are the most useful event of the sprint, right?",
      "Surely a team should demo every story to its stakeholders?",
    ]) {
      expect(questionFlags(q), q).toContain("leading");
    }
    expect(questionFlags("Tell me about a time you were right about a risk nobody saw.")).toEqual(
      []
    );
  });

  it("flags two asks in one", () => {
    expect(questionFlags("How do you run planning? How do you run refinement?")).toContain(
      "two-in-one"
    );
    expect(
      questionFlags("Tell me about your last retrospective and what you would change next time.")
    ).toContain("two-in-one");
    expect(
      questionFlags("How would you handle the conflict, and would you tell the manager?")
    ).toContain("two-in-one");
    expect(questionFlags("Tell me about a time you and your team changed how you plan.")).toEqual(
      []
    );
  });

  it("flags a question too short to point at a situation", () => {
    expect(questionFlags("Tell me about yourself.")).toContain("vague");
    expect(questionFlags("Your strengths?")).toContain("vague");
    expect(questionFlags("Describe a sprint that went badly for you.")).not.toContain("vague");
  });

  it("flags a question about something that isn't the work", () => {
    for (const q of [
      "How old are you, and when do you plan to retire from work?",
      "Tell me about your family and how it fits with long hours.",
      "Are you married or thinking about having children soon?",
      "Do you have kids who might need you during the working day?",
      "Tell me about any health conditions we should know about before you start.",
      "What religion do you follow, and will you need time off to pray?",
      "Where are you from originally, and what is your nationality?",
      "Tell me about your ethnicity and what it means to you at work.",
      "Tell me about your sexual orientation and how open you are at work.",
      "Tell me about your politics and which party you support.",
      "Tell me whether you are a trade union member at your current job.",
      "Tell me about your pregnancy plans for the next couple of years.",
    ]) {
      expect(questionFlags(q), q).toContain("not-about-work");
      expect(isNotAboutWork(q), q).toBe(true);
    }
  });

  it("never mistakes work talk for a question about the person", () => {
    for (const q of [
      "Tell me about a race condition you found in production. How did you find it?",
      "Tell me about leading a team spread across countries and time zones.",
      "How would you deal with office politics that slow a release down?",
      "How would you run a team health check for a team that just formed?",
      "What would you do about a work item whose age keeps growing on the board?",
      "How would you split a story into child tasks the team can finish in a day?",
      "Tell me about a family of products you looked after as Product Owner.",
      "Tell me about a feature you disabled in production. What led to it?",
      "How would you help citizen developers build a safe internal tool?",
      "How would you get the team to vote for one option when opinions are split?",
      "Tell me about retiring a legacy system that people still relied on.",
    ]) {
      expect(questionFlags(q), q).not.toContain("not-about-work");
    }
  });

  it("returns its flags in the list's order, each with its words and a short name", () => {
    const all = questionFlags("Do you have children?");
    expect(all).toEqual(["closed", "vague", "not-about-work"]);
    for (const flag of HIRING_QUESTION_FLAGS) {
      expect(QUESTION_FLAG_TEXT[flag]).toMatch(/\.$/);
      expect(QUESTION_FLAG_NAME[flag].length).toBeGreaterThan(2);
    }
    expect(QUESTION_FLAG_TEXT["not-about-work"]).toBe(
      "This asks about something that isn't the work, such as age, family, health, beliefs or where someone comes from. Leave it out: hiring on it is unfair, and against the law in many places."
    );
  });
});

describe("evidenceFlags", () => {
  it("finds words that describe the person, as whole words and phrases", () => {
    expect(evidenceFlags("Great culture fit, very energetic and likeable.")).toEqual([
      "culture fit",
      "likeable",
      "energetic",
    ]);
    expect(evidenceFlags("My gut feeling is no. A bit bossy, maybe too old for the team.")).toEqual(
      ["gut feeling", "too old", "bossy"]
    );
    expect(evidenceFlags("Married with kids; strong accent.")).toEqual([
      "accent",
      "married",
      "kids",
    ]);
  });

  it("never flags what a candidate said or did", () => {
    for (const note of [
      "Told us how she split the story and checked it with a tester.",
      "Made a bold call to cut scope, and explained why.",
      "Rewrote the old code in small steps, with tests first.",
      "Moved older systems behind a feature flag before switching.",
      "Said he was kidding about skipping tests, then described the plan.",
      "",
    ]) {
      expect(evidenceFlags(note), note).toEqual([]);
    }
    expect(EVIDENCE_FLAG_TEXT).toBe(
      "This describes the person rather than what they said or did. Write down what you heard."
    );
  });
});
