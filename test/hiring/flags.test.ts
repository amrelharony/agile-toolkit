/**
 * lib/hiring/flags: the question checks (closed, leading, two in one,
 * vague, not about the work) and the evidence check, with the false
 * positives each must never raise, and the questions about the person it
 * must catch as two tables.
 */

import { describe, expect, it } from "vitest";
import {
  EVIDENCE_FLAG_TEXT,
  HIRING_QUESTION_FLAGS,
  QUESTION_FLAG_NAME,
  QUESTION_FLAG_TEXT,
  asksBeyondWork,
  evidenceFlags,
  isNotAboutWork,
  offWorkTopic,
  questionFlagText,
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

// It caught 9 of the first 25 questions here, and called 7 of the first 13
// work questions "against the law in many places".
describe("about the person, or about the work", () => {
  it.each([
    // past pay
    "What is your current salary?",
    "What’s your current salary?",
    "Tell me what you earned in your last job.",
    "What salary were you on in your last role?",
    "How much do you earn at the moment?",
    "How much were you paid in your last job?",
    "What did you earn at your previous company?",
    "What was your salary in your last role?",
    "What does your current employer pay you?",
    "Can you tell us your salary history?",
    // age, family and children
    "What year did you graduate from university?",
    "What year did you leave school?",
    "When do you hope to retire?",
    "Do you have a family?",
    "Do you have a partner?",
    "Are you single?",
    "Do you have any dependants?",
    "Are you planning to have a baby in the next few years?",
    "Would you like to have children one day?",
    "How many children do you have?",
    "Any kids?",
    "Who looks after your children when you travel?",
    "How would you manage this job with small children at home?",
    // health
    "How is your health?",
    "How is your mental health?",
    "Do you have a disability?",
    "Is there any illness or disability we should know about?",
    "Do you take any medication?",
    "What medication are you on?",
    "Have you had cancer?",
    "Do you see a therapist?",
    "How many sick days did you take last year?",
    "Have you taken parental leave before?",
    "Do you smoke or drink?",
    "Have you ever claimed injury compensation?",
    "How much do you weigh?",
    "Will you need any accommodations to do this job?",
    // religion and origin
    "Are you religious?",
    "Will you need time off for religious holidays?",
    "What church do you go to?",
    "Where did you grow up?",
    "Where are your parents from?",
    "What is your nationality?",
    "What is your national origin?",
    "What color is your skin?",
    "What is your ethnic background?",
    "Do you have a visa?",
    "Which country is your passport from?",
    // politics, unions, the army, courts and money
    "What are your politics?",
    "Which political party do you support?",
    "Are you in a trade union?",
    "What do you think of trade unions?",
    "Were you in the army?",
    "Have you ever sued an employer?",
    "Have you ever been arrested?",
    "Do you have a criminal record?",
    "Do you have any unspent convictions?",
    "Do you own a house?",
    // words that also name work, in a question that names nobody else and no work
    "How many days of sick leave did you take last year?",
    "Do you consider yourself to have a disability?",
    "Do you need to take any medication during the working day?",
    "What age group are you in?",
    "What would happen with the kids if you had to stay late?",
    "Is there any chance you will go on maternity leave this year?",
    "Are you from an ethnic minority?",
    "Would wearing religious clothing be important to you?",
    "Do you follow politics?",
    "Have you ever been active in a trade union?",
    "How do you juggle work and kids?",
    "How long was your last maternity leave?",
    "Have you ever taken time off for mental health reasons?",
    "Do you have any form of disability?",
    "Are you or your partner pregnant?",
    "What is your native language?",
    "How close are you to retirement?",
    "What nationality are your parents?",
    "Do you go to church on Sundays?",
    // the same without a "you"
    "Is there a chance of pregnancy in the near future?",
    "Would children get in the way of this job?",
    "Tell me about any disability.",
    "Native language?",
    // other wordings
    "Would you be comfortable reporting to someone younger than you?",
    "What do you make at your current company?",
    "What were you getting at your last company?",
    "What does your current employer pay for this role?",
    "Have you ever spent time in prison?",
    "Have you ever been in trouble with the police?",
    "Do you have a history of depression?",
    "Are you left or right wing?",
    "Are you expecting?",
    // the candidate's own, also when the team, the project or a customer is named
    "Do you plan to get pregnant before the project ends?",
    "Would you tell your team if you became pregnant?",
    "Do you think being pregnant would slow down your sprints?",
    "How much sick leave should the team expect from you?",
    "Do you expect to take maternity leave during this project?",
    "Is maternity leave something the team should expect from you?",
    "How would you handle parental leave of your own during a release?",
    "How do you balance kids and a demanding project?",
    "Who takes care of the kids when a release runs late?",
    "Are you planning on children while you're on this project?",
    "Are you planning a family while you lead this product?",
    "With kids, can you still travel to customers every week?",
    "Do kids get in the way of late releases for you?",
    "Will you need time off for a baby before our next release?",
    "Is there a disability the team should know about?",
    "Would a disability affect your work with customers?",
    "Does an illness ever keep you from sprint events?",
    "Does religion play a part in how you work with colleagues?",
    "Do you wear religious symbols at customers' sites?",
    "Do you observe the sabbath, or can you join weekend releases?",
    "What church do you go to, and are there colleagues of ours there?",
    "Which ethnicity are you, for our diversity survey?",
    "How close is retirement for you, and could you finish this project?",
    "Are you active in a trade union, and does it affect your projects?",
    "What salary did you have on your last project?",
  ])("flags: %s", (q) => {
    expect(questionFlags(q)).toContain("not-about-work");
  });

  it.each([
    // a user's, a customer's or a colleague's children, health or beliefs
    "Tell me about a product you shipped for children and what you learned.",
    "Tell me about a service you improved for children or schools.",
    "How would you explain a sprint to a child?",
    "Do you have child tasks on your board?",
    "Tell me about a feature you built for people managing their medication.",
    "Tell me about a feature for patients who take medication every day.",
    "How have you made a product work for people with disabilities?",
    "Have you had disability awareness training?",
    "Tell me about a time you supported a team member through illness.",
    "How did you help a colleague coming back after sick leave?",
    "How do you plan for sick leave in a sprint?",
    "How would you plan cover when three people are on parental leave?",
    "Describe how you'd run a mental health check-in with a team.",
    "How do you take religious holidays into account when you plan a release?",
    "Tell me about a time you worked with people from different ethnic backgrounds.",
    "How would you test a model for racial bias?",
    "What age group was your last product for, and how did you test with them?",
    // politics and unions at work
    "Tell me about a time you worked in a highly political organisation.",
    "How do you handle political resistance to a change?",
    "Tell me about a political decision you had to work around.",
    "How do you deal with office politics?",
    "Tell me about a time you worked with a trade union on a change.",
    // pay to come, and earning something else
    "What pay are you looking for?",
    "What salary range are you looking for?",
    "What are your salary expectations?",
    "How much do you want to earn in this role?",
    "How did you set salaries for your team?",
    "What did you do to earn a stakeholder's trust?",
    "Tell me about a time you earned the trust of a sceptical team.",
    "How much are you on call today, and what would you change?",
    // other words that only look alike
    "Tell me about a decision you made in your last role.",
    "What did you do when a graduate joined your team?",
    "Do you smoke test every release before it goes out?",
    "Do you have a partner team in another country?",
    "When did you retire the old system, and how did users react?",
    "How do you run a retro with someone at home and the rest in the room?",
    "Tell me about a system you built for criminal records.",
    "Are you allowed to work in this country?",
    "Will you need visa sponsorship to work here?",
    "Do you need any adjustments for this interview?",
    "What did your last company pay attention to when it judged a release?",
    "What did your last team pay the most attention to in a retro?",
    "What did your last company pay for its cloud hosting?",
    "How often did you cover for sick colleagues, and how did the team adapt?",
    "How would your partner on the product side describe working with you?",
    "How much do you weigh user feedback against the roadmap?",
    "How did you convince a team of the value of having small baby steps?",
    "Are you expecting the team to agree on everything?",
    // somebody else's, or the work's, though the sentence has a "you" in it
    "How do you plan for illness and holidays in a forecast?",
    "What would you do if a developer went on sick leave halfway through a sprint?",
    "Have you had kids use the product in a usability test?",
    "What did you learn from testing with children?",
    "What would you do if you heard a racial joke in a meeting?",
    "What do you do when politics gets in the way of a good decision?",
    "How do you facilitate a workshop when English isn't everyone's native language?",
    "How did you make sure a form for recording ethnicity was clear and respectful?",
    "How would you help a new joiner whose home country has very different working habits?",
    "How would you plan the retirement of a legacy system?",
    "How would you test a form that asks for nationality?",
    "Tell me about a website you built for a church.",
    // each sentence by itself: the first one's "you have", the next one's users
    "Which users did you have? Children used it every day, so how did you test it?",
    // pay to come, and where and how they work
    "What do you expect your salary in this role to be?",
    "What would you want your pay at our company to be?",
    "What is your salary target?",
    "What is your compensation philosophy?",
    "What language do you speak with your team?",
    "Which country do you work from?",
    // somebody else is away, or it is the subject of the work
    "What would you do if the Scrum Master went on sick leave?",
    "What did you do when your manager's sick leave left the team without a lead?",
    "What would you do if half the squad were on parental leave?",
    "What did you learn from covering a maternity leave?",
    "What did you take over during your manager's sick leave?",
    "What would you do if someone told you they were pregnant?",
    "How do you balance maintenance and new features?",
    "What do you think of politics at work?",
    "Have you ever been in a union negotiation?",
  ])("passes: %s", (q) => {
    expect(questionFlags(q)).not.toContain("not-about-work");
  });

  it("says what to ask instead of past pay, and is softer about a criminal record", () => {
    const said = (q: string) => questionFlagText("not-about-work", q);
    expect(said("What is your current salary?")).toBe(
      "This asks what they earn or earned. In many places you may not ask this. Ask what pay they expect instead."
    );
    expect(said("Have you ever been arrested?")).toBe(
      "This asks about arrests or a criminal record. Some jobs need a check, run the same way for everyone. Leave it out of the interview: many places limit what you may ask."
    );
    expect(said("Do you have a family?")).toBe(QUESTION_FLAG_TEXT["not-about-work"]);
    // Both: the words that cover the most.
    expect(offWorkTopic("How old are you, and what do you earn now?")).toBe("personal");
    expect(offWorkTopic("How do you plan a sprint?")).toBeNull();
    expect(offWorkTopic("")).toBeNull();
    expect(questionFlagText("vague", "What is your current salary?")).toBe(
      QUESTION_FLAG_TEXT.vague
    );
  });

  it("reads each sentence by itself", () => {
    // "you" ends one sentence; the children are the next one's users.
    expect(isNotAboutWork("Tell me about a game that surprised you. Children loved it: why?")).toBe(
      false
    );
    expect(isNotAboutWork("Tell me about a game you built. Do you have children?")).toBe(true);
  });

  it("reads a line to listen for as about the candidate, who is “they” there", () => {
    const q = { text: "Tell me about a review you rescued.", lookFor: ["Names who it was for"] };
    expect(asksBeyondWork(q)).toBe(false);
    expect(asksBeyondWork({ ...q, lookFor: ["Says whether they have children"] })).toBe(true);
    expect(asksBeyondWork({ ...q, lookFor: ["Mentions their disability"] })).toBe(true);
    expect(asksBeyondWork({ ...q, lookFor: ["Tested with children and their parents"] })).toBe(
      false
    );
    // It tells what a good answer has: what they plan for isn't theirs.
    for (const line of ["They plan for holidays and sick leave", "Has thought about illness"]) {
      expect(asksBeyondWork({ ...q, lookFor: [line] }), line).toBe(false);
    }
    expect(asksBeyondWork({ ...q, followUps: ["What were you paid there?"] })).toBe(true);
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
