/**
 * Quiz's example: a team's own quiz on its Definition of Done (five
 * questions ready and one drafted question waiting to be checked), two
 * practice runs on The Scrum Guide set that show a weak topic, and one live
 * run with 12 players. Every id is an example id, so "Clear example"
 * removes exactly these rows, Amr never writes to them, and nothing in them
 * counts towards weak topics or next steps once real results exist.
 */

import type { QuizBank, QuizItem, QuizRun, QuizRunQuestion } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

/** The example quiz's id. */
export const EXAMPLE_QUIZ_ID = exampleId("quiz-dod");

const QUESTIONS: QuizItem[] = [
  {
    id: exampleId("dod-1"),
    kind: "single",
    prompt: "Before a story counts as done on our team, who reviews its code?",
    options: [
      "Someone who didn't write it",
      "Nobody, if the tests pass",
      "The whole team, every time",
      "Only the tech lead",
    ],
    answer: [0],
    explain: "Our list asks for one review by a developer who didn't write the change.",
    tags: ["Reviews"],
    source: "typed",
  },
  {
    id: exampleId("dod-2"),
    kind: "truefalse",
    prompt: "True or false: a story can be done while one of its automated tests still fails.",
    options: ["True", "False"],
    answer: [1],
    explain: "Every automated test passes before we call anything done.",
    tags: ["Quality"],
    source: "typed",
  },
  {
    id: exampleId("dod-3"),
    kind: "multi",
    prompt: "Which of these are on our Definition of Done? Pick every one that is.",
    options: [
      "Release notes updated",
      "Checked on a phone with a screen reader",
      "A manager's sign-off",
      "A demo video for every story",
    ],
    answer: [0, 1],
    explain: "Release notes and the phone check are on our list; sign-offs and videos aren't.",
    tags: ["Quality"],
    source: "typed",
  },
  {
    id: exampleId("dod-4"),
    kind: "order",
    prompt: "Put these steps of finishing a story in the order we do them.",
    options: ["Open a pull request", "Code review", "Merge to main", "Deploy to staging"],
    answer: [0, 1, 2, 3],
    explain: "The review happens on the pull request, and only merged work goes to staging.",
    tags: ["Process"],
    source: "typed",
  },
  {
    id: exampleId("dod-5"),
    kind: "single",
    prompt: "A story can't meet our Definition of Done by the end of the sprint. What happens?",
    options: [
      "We call it done and fix it next sprint",
      "It stays undone and goes back to the backlog",
      "We lower the bar for this sprint",
      "The tester signs it off anyway",
    ],
    answer: [1],
    explain: "Unfinished work is never shown as done: we order it again with the rest.",
    tags: ["Process"],
    source: "typed",
  },
  {
    id: exampleId("dod-6"),
    kind: "truefalse",
    prompt: "True or false: we can add a new line to our Definition of Done at a retrospective.",
    options: ["True", "False"],
    answer: [0],
    explain: "The team tightens its list whenever it learns something, a retro included.",
    tags: ["Process"],
    checked: false,
    source: "ai",
  },
];

const q = (prompt: string, topic: string, right: boolean): QuizRunQuestion => ({
  prompt,
  topic,
  answered: 1,
  right: right ? 1 : 0,
});

function dayBefore(now: Date, days: number): { day: string; at: string } {
  const d = new Date(now.getTime() - days * 86_400_000);
  d.setHours(12, 0, 0, 0);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { day, at: d.toISOString() };
}

/** The example rows, dated from `now`. */
export function buildQuizExample(now: Date = new Date()): { banks: QuizBank[]; runs: QuizRun[] } {
  const made = dayBefore(now, 9).at;
  const first = dayBefore(now, 6);
  const second = dayBefore(now, 2);
  const live = dayBefore(now, 3);
  const bank: QuizBank = {
    id: EXAMPLE_QUIZ_ID,
    toolId: "quiz",
    title: "Our Definition of Done",
    about: "What our team means by done, for new joiners and a quick refresher.",
    questions: QUESTIONS.map((x) => ({
      ...x,
      options: x.options.slice(),
      answer: x.answer.slice(),
    })),
    createdAt: made,
    updatedAt: made,
  };
  const practice = (
    key: string,
    when: { day: string; at: string },
    questions: QuizRunQuestion[]
  ): QuizRun => ({
    id: exampleId(key),
    source: { builtInId: "scrum-guide" },
    title: "The Scrum Guide",
    mode: "practice",
    day: when.day,
    finishedAt: when.at,
    questions,
    createdAt: when.at,
    updatedAt: when.at,
  });
  const runs: QuizRun[] = [
    practice("run-practice-1", first, [
      q("What does the Product Backlog hold?", "Artifacts", false),
      q("Which commitment belongs to the Increment?", "Artifacts", true),
      q("Who is accountable for ordering the backlog?", "Scrum Team", true),
      q("How long can a Sprint be at most?", "Events", true),
      q("Which commitment belongs to the Sprint Backlog?", "Artifacts", false),
      q("Which of these are Scrum values?", "Theory and values", true),
    ]),
    practice("run-practice-2", second, [
      q("When is an Increment born?", "Artifacts", false),
      q("What makes up the Sprint Backlog?", "Artifacts", true),
      q("What is the Daily Scrum for?", "Events", true),
      q("Who attends the Sprint Review?", "Events", false),
      q("What happens to undone work at the end of a Sprint?", "Artifacts", false),
      q("Which pillars does Scrum rest on?", "Theory and values", true),
    ]),
    {
      id: exampleId("run-live-1"),
      source: { quizId: EXAMPLE_QUIZ_ID },
      title: "Our Definition of Done",
      mode: "live",
      day: live.day,
      finishedAt: live.at,
      players: 12,
      questions: [
        { prompt: QUESTIONS[0].prompt, topic: "Reviews", answered: 12, right: 11 },
        { prompt: QUESTIONS[1].prompt, topic: "Quality", answered: 12, right: 10 },
        { prompt: QUESTIONS[2].prompt, topic: "Quality", answered: 11, right: 4 },
        { prompt: QUESTIONS[3].prompt, topic: "Process", answered: 12, right: 8 },
        { prompt: QUESTIONS[4].prompt, topic: "Process", answered: 12, right: 9 },
      ],
      createdAt: live.at,
      updatedAt: live.at,
    },
  ];
  return { banks: [bank], runs };
}
