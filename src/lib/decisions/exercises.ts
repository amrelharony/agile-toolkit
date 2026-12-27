import { comicHref, isWeeklyEp, parseEp } from "@/lib/comics/entry";
import { TEAM_EXERCISE_URL } from "@/lib/site/owner";

/** Original facilitation prompts, separate from the comic and its field note. */
const prompts = new Map<string, [question: string, example: string]>([
  [
    "T01",
    [
      "Which word could two people have understood differently?",
      "Define “ready” with one example before taking the next request.",
    ],
  ],
  [
    "T02",
    [
      "Whose contribution was easy to miss?",
      "Name the people who unblocked the work in Friday’s demo.",
    ],
  ],
  [
    "T03",
    [
      "Which assumption could change the forecast?",
      "Check supplier lead time before promising a delivery date.",
    ],
  ],
  [
    "T04",
    [
      "Whose role changed, and what did the team still need from them?",
      "Ask the previous owner to review the first handover.",
    ],
  ],
  [
    "T05",
    [
      "Who kept the work moving behind the scenes?",
      "Rotate the job of chasing unanswered requests each week.",
    ],
  ],
  [
    "T06",
    [
      "What would a person need to check before relying on the AI output?",
      "Have the meeting chair verify every decision in the AI summary.",
    ],
  ],
  [
    "T07",
    [
      "Who could make the call, and who was waiting for permission?",
      "Let the support lead approve routine account corrections.",
    ],
  ],
  [
    "T08",
    [
      "What would a new teammate have to ask someone to explain?",
      "Pair a new starter with a colleague on the next support request.",
    ],
  ],
  [
    "T09",
    [
      "What evidence could make you change your mind?",
      "Compare two weeks of support requests before changing the form.",
    ],
  ],
  [
    "T10",
    [
      "What was proposed, and what did people actually agree to?",
      "Read back each decision before the meeting ends.",
    ],
  ],
  [
    "T11",
    [
      "Which part of the process helped here, and which part got in the way?",
      "Try a five-minute conversation before scheduling a workshop.",
    ],
  ],
  [
    "T12",
    [
      "What would tell you that the work was good enough?",
      "Ask a first-time user to try the instructions before publication.",
    ],
  ],
]);

export function weeklyPrompt(ep: number, themes: readonly string[]) {
  if (ep === 36)
    return {
      question: "The team printed 40 quiet signs. Did anyone get more uninterrupted time?",
      example: "Try a 20-minute quiet period and count interruptions before and after.",
    };
  const [question, example] = themes.map((code) => prompts.get(code)).find(Boolean) ?? [
    "What would you have done differently in that moment?",
    "End the next meeting by agreeing who will follow up.",
  ];
  return { question, example };
}

// Only public episode numbers and known themes travel between pages.
export function weeklyLogHref(ep: number, themes: readonly string[]) {
  const theme = themes.find((code) => prompts.has(code));
  return `/decision-log?exercise=weekly&ep=${ep}${theme ? `&theme=${theme}` : ""}`;
}

export function readExercise(search: URLSearchParams) {
  if (search.getAll("exercise").length !== 1) return null;
  const exercise = search.get("exercise");
  if (exercise === "standup") {
    const fromVolume = search.get("from") === "volume";
    return {
      heading: "Who Invited AI to the Standup?",
      question:
        "The AI summary says Friday’s release was agreed. Half the room remembers a suggestion. Who can confirm the date?",
      example: "Ask the release owner to confirm the date before sharing the AI summary.",
      href: fromVolume ? "/book#next-volume" : TEAM_EXERCISE_URL,
      label: fromVolume ? "Back to Volume 2" : "Back to the team exercise",
    };
  }
  const ep = parseEp(search.getAll("ep"));
  if (exercise !== "weekly" || !isWeeklyEp(ep)) return null;
  return {
    heading: ep === 36 ? "Forty Quiet Signs" : `Agile at Work · Episode ${ep}`,
    ...weeklyPrompt(ep, search.getAll("theme")),
    href: `${comicHref(ep)}#team-exercise`,
    label: `Back to episode ${ep}`,
  };
}

export type Exercise = NonNullable<ReturnType<typeof readExercise>>;
