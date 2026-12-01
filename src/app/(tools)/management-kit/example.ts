/**
 * The Management Kit's example, from Load example: a delegation board for a
 * squad and its manager, with six decision areas at different stages (agreed
 * with a check-again day, agreed after a round, agreed once before, and one
 * still open with a wide round to talk about). Every id is an example id:
 * never sent, counted, linked to a teammate or offered for the team, and
 * Clear example removes it with Undo.
 */

import type { DelegationBoard } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

export interface ManagementKitExample {
  delegationBoards: DelegationBoard[];
}

const DAY_MS = 86_400_000;

/** The example, dated around `now`. */
export function buildExample(now: Date = new Date()): ManagementKitExample {
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();
  const dayIn = (days: number) =>
    new Date(now.getTime() + days * DAY_MS).toISOString().slice(0, 10);
  const roundAt = ago(14);
  const board: DelegationBoard = {
    id: exampleId("dlg-checkout"),
    title: "Checkout squad and its manager",
    note: "Who decides what, now the squad owns checkout end to end",
    leader: "Manager",
    team: "Checkout squad",
    areas: [
      {
        id: exampleId("area-tools"),
        text: "Choosing the tools we use",
        level: 6,
        agreedAt: ago(13),
        reviewBy: dayIn(77),
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 0, 0, 0, 1, 3, 1],
        },
      },
      {
        id: exampleId("area-joins"),
        text: "Who joins the team",
        level: 4,
        agreedAt: ago(13),
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 0, 1, 3, 1, 0, 0],
        },
      },
      {
        id: exampleId("area-hours"),
        text: "Working hours and home days",
        level: 7,
        agreedAt: ago(13),
      },
      {
        id: exampleId("area-sprints"),
        text: "How long our sprints are",
        level: 5,
        agreedAt: ago(13),
      },
      {
        id: exampleId("area-release"),
        text: "The release date",
        level: 3,
        agreedAt: ago(13),
        history: [{ at: ago(120), level: 2 }],
        note: "Marketing books the launch slot, so dates still go through the manager.",
      },
      {
        id: exampleId("area-training"),
        text: "How we spend the training budget",
        situation: "Two people want the same conference, and the budget covers one.",
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 1, 1, 0, 2, 1, 0],
        },
      },
    ],
    createdAt: ago(20),
    updatedAt: ago(13),
  };
  return { delegationBoards: [board] };
}
