/**
 * Topic ideas a community can start from, in our own words: what "Ideas
 * without AI" offers (lib/ai/tasks/community-of-practice.lite), minus the
 * topics the community already has. Each fits any community, whatever its
 * craft, and each title stays under the AI task's 120-character cap.
 *
 * Pure: no imports.
 */

export interface StarterTopic {
  title: string;
  /** Why it makes a good session, one short line. */
  why: string;
}

export const STARTER_TOPICS: readonly StarterTopic[] = [
  {
    title: "Show and tell: one thing each of us tried this month",
    why: "Short turns get everyone talking, and you hear what's working elsewhere.",
  },
  {
    title: "Problem clinic: bring one stuck problem, leave with two ideas",
    why: "Real problems keep the community useful to the teams.",
  },
  {
    title: "What we'd tell a new joiner on day one",
    why: "It turns what people know into a page others can use.",
  },
  {
    title: "Our three biggest mistakes, and what they taught us",
    why: "Saying it out loud makes it safer for others to share theirs.",
  },
  {
    title: "Walk through a piece of real work, start to finish",
    why: "Seeing the work itself shows the small habits nobody writes down.",
  },
  {
    title: "Which of our shared guides is out of date?",
    why: "A short tidy-up keeps what the community made worth trusting.",
  },
  {
    title: "Read and discuss: one article or chapter we all read first",
    why: "A shared starting point makes the talk deeper.",
  },
  {
    title: "Try it together: a hands-on exercise in pairs",
    why: "Practising in the session sticks better than slides.",
  },
  {
    title: "What the teams asked us this month",
    why: "It shows where the teams need help, and what to work on next.",
  },
  {
    title: "A tool or habit we should stop using",
    why: "Letting go of things frees time for what helps.",
  },
  {
    title: "Ask a guest from another team how they do it",
    why: "An outside view brings ideas the community wouldn't find alone.",
  },
  {
    title: "Plan our next quarter: what should we build or share?",
    why: "Agreeing a few aims keeps the sessions pointing somewhere.",
  },
];
