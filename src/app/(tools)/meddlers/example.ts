/**
 * The Team Structure Game's example: "Next year's teams", with twelve
 * placeholder people ("Person 1" … "Person 12", so no role names anyone),
 * two structures (today by layer, and by customer journey) and two drawn
 * challenges, both rated. The game's id is an example id, so it's never
 * planned, put on the map or counted, and Clear example removes exactly it.
 */

import { CHALLENGE_DECK } from "@/lib/meddlers/deck";
import type { MeddlersGame } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const person = (n: number) => `person-${n}`;
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => person(from + i));

/** The example game, stamped at `today` (YYYY-MM-DD). */
export function buildExample(today: string): MeddlersGame[] {
  const at = `${today}T09:00:00.000Z`;
  const [leaves, rival] = [CHALLENGE_DECK[1], CHALLENGE_DECK[2]];
  return [
    {
      id: exampleId("meddlers-game"),
      title: "Next year's teams",
      context:
        "Two more products launch next year. Work waits between the layer teams, and nobody owns a customer's whole journey.",
      peopleFrom: "placeholders",
      people: Array.from({ length: 12 }, (_, i) => ({
        id: person(i + 1),
        label: `Person ${i + 1}`,
      })),
      structures: [
        {
          id: "structure-1",
          name: "Today",
          today: true,
          teams: [
            { id: "team-1", name: "Frontend", people: range(1, 4) },
            { id: "team-2", name: "Backend", people: range(5, 8) },
            { id: "team-3", name: "Testing", people: range(9, 12) },
          ],
        },
        {
          id: "structure-2",
          name: "By customer journey",
          teams: [
            {
              id: "team-1",
              name: "Browse",
              type: "stream-aligned",
              people: [person(1), person(5), person(6), person(9)],
            },
            {
              id: "team-2",
              name: "Buy",
              type: "stream-aligned",
              people: [person(2), person(3), person(7), person(10)],
            },
            {
              id: "team-3",
              name: "After the sale",
              type: "stream-aligned",
              people: [person(4), person(8), person(11), person(12)],
            },
          ],
          note: "Each team builds, tests and runs its part of the journey.",
        },
      ],
      challenges: [
        { id: "challenge-1", text: leaves.text, deckId: leaves.id },
        { id: "challenge-2", text: rival.text, deckId: rival.id },
      ],
      ratings: [
        { structureId: "structure-1", challengeId: "challenge-1", score: 2, source: "typed" },
        { structureId: "structure-2", challengeId: "challenge-1", score: 3, source: "typed" },
        { structureId: "structure-1", challengeId: "challenge-2", score: 2, source: "typed" },
        {
          structureId: "structure-2",
          challengeId: "challenge-2",
          score: 4.2,
          source: "room",
          answers: 9,
        },
      ],
      createdAt: at,
      updatedAt: at,
    },
  ];
}
