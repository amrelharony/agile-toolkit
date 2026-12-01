import type { ToolGuide } from "./types";

/**
 * Guides for the Library's tools: Scrum Guide & Patterns and Quiz. The
 * Library's reading (the comic and the book) has none. Loaded on demand (see
 * ./index.ts).
 */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "scrum-guide",
    summary:
      "Scrum Guide & Patterns has the 2020 Scrum Guide to read on any screen, shown unchanged with its credit, and notes from the toolkit that link each part to the tools that help. Its Patterns tab finds known Scrum patterns for what your team is stuck on, in short summaries of our own.",
    whenToUse: [
      "Settling what the Scrum Guide really says.",
      "Bringing someone new up to speed on Scrum.",
      "A problem that keeps coming back sprint after sprint.",
    ],
    steps: [
      "Read the Guide: pick a part from Contents, or Find in the Guide. Copy link shares a part, and Mark this part read keeps your place.",
      "The toolkit's notes say what changed in 2020 and which tool helps. Turn off Show the toolkit's notes to read the Guide alone.",
      "In Patterns, pick what the team is stuck on, or describe it: Ask Amr suggests patterns, and Find without AI matches your words. Mark as trying keeps one, with Undo.",
      "Mark a pattern Using, Trying or Not now, and add a note. Look back when a trial has run a few sprints.",
      "On a marked pattern, Send to… then Try it at the next retro adds it to Retro Actions, with Undo.",
      "Export saves your marked patterns as Markdown, and Copy this part copies a part of the Guide with its credit.",
    ],
    tips: [
      "The Guide's text is as published. The notes are ours.",
      "Read the whole pattern through its link.",
    ],
    timebox: "10 minutes a part; 15 to pick a pattern",
  },
  {
    toolId: "quiz",
    summary:
      "Quiz helps a team learn Scrum together: practise alone with ready-made questions or your own, run a live quiz on everyone's phone with a leaderboard, or play on one screen. Built-in questions say why.",
    whenToUse: [
      "A lunch-and-learn or a new team's first week.",
      "After a training, to check what stuck.",
      "Practising on your own.",
    ],
    steps: [
      "Practise: pick a built-in set or one of your quizzes, a topic, how many questions and a timer, then Start practice.",
      "My quizzes: write your own questions, copy from a built-in set, or press Draft questions and Ask Amr to draft some (or Draft without AI), then Add the ones you want. Drafts can't be played until you mark them as checked.",
      "Live quiz: start a room. People join by link or QR code with a name they choose.",
      "After each question, Reveal shows how many picked each answer. The leaderboard shows at the end unless you choose otherwise.",
      "Save results keeps how many got each question right, never names.",
      "Results shows weak topics to practise again.",
    ],
    tips: [
      "Speed points are off unless you turn them on.",
      "Without live rooms, play on one screen.",
    ],
    timebox: "About 15 minutes for 10 questions",
  },
];
