import type { PromptDefinition } from "./types";

/**
 * Quiz's copyable prompts (the AI Prompts drawer): write practice questions
 * on a topic, and plan a short quiz round for a team. They carry no
 * workspace data at all (no quiz, no question, no result), only a
 * "[topic]" for the person to fill in before pasting, and they ask for the
 * same rules the draft task follows: own words, nothing copied from the
 * Scrum Guide or any exam, one right answer where there should be one.
 */
export function generateQuizPrompts(): PromptDefinition[] {
  const rules = [
    "Write every question in your own words. Don't copy sentences from the Scrum Guide or from any published exam, certification test or practice test.",
    "Give each question 3 or 4 short options, with exactly one right answer unless it says to pick several.",
    "Make the wrong options believable, and don't let the right one stand out by its length.",
    "After each question, give the right answer and one plain sentence saying why.",
    "Plain text, no trick wording.",
  ];
  return [
    {
      id: "quiz-practice-questions",
      title: "Write practice questions on a topic",
      description: "Ten questions with answers and a line on why, ready to type into a quiz.",
      prompt: `You are an experienced Scrum Master writing practice questions for a team.

## The topic

[topic, for example: our Definition of Done]

## What to do

1. Write 10 practice questions on the topic above: 6 with one right answer, 2 where several answers are right, and 2 true or false.
${rules.map((r, i) => `${i + 2}. ${r}`).join("\n")}
`,
    },
    {
      id: "quiz-team-round",
      title: "Plan a short quiz round for the team",
      description: "A 15-minute quiz after a training or a retro, with the talking points.",
      prompt: `You are an experienced Scrum Master planning a short quiz round for a team, after a training or as a warm-up.

## The topic

[topic, for example: the Sprint Review]

## What to do

1. Suggest 8 questions on the topic, from easy to harder.
${rules.map((r, i) => `${i + 2}. ${r}`).join("\n")}
${rules.length + 2}. For the two questions a team most often gets wrong, suggest one question to ask the team afterwards, to start a conversation.
`,
    },
  ];
}
