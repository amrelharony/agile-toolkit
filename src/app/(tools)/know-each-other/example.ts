/**
 * Know Each Other's example: Kickoff's example team (Maya, Omar, Lena and
 * Ravi), so the site's examples read as one team. Every id is an example
 * id: Clear example removes exactly these, they are never sent on, never
 * counted in next steps, history or Amr's totals, and no example person is
 * added to the Team page.
 *
 * - Maya: a full user manual, a five-branch map and 2 facts;
 * - Omar: a manual of 6 answers, 2 facts, and a "With other people" window
 *   with his own 4 words and the totals from 5 people (a word in each pane);
 * - Lena: a map and 2 facts;
 * - Ravi: 3 manual answers and 2 facts.
 */

import type { KnowProfile, SectionItem } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { MANUAL_PROMPTS, MAP_BRANCHES } from "@/lib/know-each-other/prompts";

const manualHead = (id: string) => {
  const p = MANUAL_PROMPTS.find((x) => x.id === id)!;
  return { id: p.id, label: p.label };
};
const mapHead = (id: string) => {
  const p = MAP_BRANCHES.find((x) => x.id === id)!;
  return { id: p.id, label: p.label };
};

/** One person's manual: prompt id → answer. */
function manual(key: string, answers: readonly (readonly [string, string])[]) {
  return {
    heads: answers.map(([id]) => manualHead(id)),
    answers: Object.fromEntries(
      answers.map(([id, text]) => [id, [{ id: exampleId(`${key}-m-${id}`), text }]])
    ) as Record<string, SectionItem[]>,
  };
}

/** One person's map: branch id → its items. */
function map(key: string, branches: readonly (readonly [string, readonly string[]])[]) {
  return {
    heads: branches.map(([id]) => mapHead(id)),
    items: Object.fromEntries(
      branches.map(([id, items]) => [
        id,
        items.map((text, i) => ({ id: exampleId(`${key}-b-${id}-${i}`), text })),
      ])
    ) as Record<string, SectionItem[]>,
  };
}

const facts = (key: string, texts: readonly string[]) =>
  texts.map((text, i) => ({ id: exampleId(`${key}-f-${i}`), text }));

/** The example people, stamped a few days before `now`. */
export function buildExample(now: Date = new Date()): KnowProfile[] {
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
  return [
    {
      id: exampleId("know-maya"),
      name: "Maya",
      manual: manual("maya", [
        ["reach-me", "A message in the team channel. I check email twice a day."],
        ["best-work", "Mornings, with headphones on, before the first meeting."],
        ["feedback", "Written first, so I can think it over, then a quick chat."],
        ["need", "A clear goal for the sprint, and a heads-up when plans change."],
        ["slows", "Meetings with no agenda, and work handed over without notes."],
        ["stuck", "I go quiet. Ask me what I'm on, and offer to pair for half an hour."],
        ["help-with", "Test plans, accessibility checks and tidy pull requests."],
        ["good-to-know", "I'd rather hear bad news early than good news late."],
      ]),
      map: map("maya", [
        ["fun", ["Hiking", "Board games", "Baking bread"]],
        ["learning", ["Spanish", "Accessibility audits"]],
        ["before", ["Support desk lead", "Tester at a bank"]],
        ["care", ["Products anyone can use"]],
        ["joys", ["A quiet first coffee", "Green builds"]],
      ]),
      facts: facts("maya", [
        "I once won a pie-baking contest with a pie I'd never baked before.",
        "I can name every station on my city's metro in order.",
      ]),
      createdAt: at(6),
      updatedAt: at(2),
    },
    {
      id: exampleId("know-omar"),
      name: "Omar",
      manual: manual("omar", [
        ["reach-me", "Call me if it's urgent; otherwise a message is fine."],
        ["best-work", "Late afternoons, once the meetings are done."],
        ["feedback", "Straight away and face to face. I don't mind it blunt."],
        ["need", "Room to try an idea before we decide on it."],
        ["stuck", "I'll say so at the Daily Scrum. Pull me into a quick call."],
        ["help-with", "Database questions and anything about the payments API."],
      ]),
      facts: facts("omar", [
        "I've run a half marathon dressed as a banana.",
        "I taught myself to juggle from a library book.",
      ]),
      windows: [
        {
          setId: "with-people",
          self: ["listener", "plain-spoken", "funny", "fair"],
          peers: {
            counts: {
              listener: 4,
              "plain-spoken": 2,
              encouraging: 3,
              "settles-the-room": 2,
              "says-thanks": 1,
            },
            people: 5,
            how: "paper",
            at: at(3),
          },
        },
      ],
      createdAt: at(6),
      updatedAt: at(3),
    },
    {
      id: exampleId("know-lena"),
      name: "Lena",
      map: map("lena", [
        ["place", ["The coast where I learned to swim"]],
        ["fun", ["Hiking with my dog", "Sketching"]],
        ["learning", ["Product discovery"]],
        ["heading", ["Running more user interviews"]],
      ]),
      facts: facts("lena", [
        "I've seen the northern lights three times.",
        "I keep a notebook of every board game I've played.",
      ]),
      createdAt: at(5),
      updatedAt: at(4),
    },
    {
      id: exampleId("know-ravi"),
      name: "Ravi",
      manual: manual("ravi", [
        ["reach-me", "A message is best. I mute notifications in focus time."],
        ["feedback", "One to one, and with an example I can look at."],
        ["help-with", "Mobile builds and release notes."],
      ]),
      facts: facts("ravi", [
        "I built a working radio from a kit when I was twelve.",
        "I can solve a puzzle cube in under two minutes.",
      ]),
      createdAt: at(4),
      updatedAt: at(4),
    },
  ];
}
