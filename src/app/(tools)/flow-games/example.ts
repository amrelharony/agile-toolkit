import type { FlowGameRun } from "@/lib/flow-games/state";
import { exampleId } from "@/lib/utils/example-id";

/**
 * Finished example games: a penny game with two batch sizes played with
 * real coins, and five ball pass rounds with what the team changed. Example
 * games are read-only, never sent and never count towards the 12.
 */
export function buildExample(now: Date = new Date()): FlowGameRun[] {
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  return [
    {
      id: exampleId("fg-penny"),
      game: "penny",
      title: "Penny game (example)",
      players: ["Ana", "Ben", "Chloe", "Dev"],
      createdAt: at(90),
      updatedAt: at(70),
      finishedAt: at(70),
      play: {
        coins: 20,
        flipSeconds: [2, 2, 2, 2],
        batches: [20, 5, 1],
        real: [
          { batch: 20, firstOutSeconds: 74, allDoneSeconds: 74 },
          { batch: 1, firstOutSeconds: 9, allDoneSeconds: 41 },
        ],
        simulated: true,
      },
      debrief: [
        {
          id: exampleId("fd-penny-1"),
          text: "Where do we still wait for a whole sprint's work before anyone sees it?",
        },
      ],
    },
    {
      id: exampleId("fg-ball"),
      game: "ball-point",
      title: "Ball pass (example)",
      players: [],
      createdAt: at(60),
      updatedAt: at(30),
      finishedAt: at(30),
      play: {
        rounds: [
          {
            n: 1,
            estimate: 20,
            actual: 12,
            dropped: 6,
            change: "Stand in a circle instead of a line",
          },
          {
            n: 2,
            estimate: 25,
            actual: 22,
            dropped: 3,
            change: "Pass to the person opposite, not across",
          },
          { n: 3, estimate: 30, actual: 34, dropped: 2, change: "Two balls moving at once" },
          {
            n: 4,
            estimate: 40,
            actual: 41,
            dropped: 2,
            change: "Call out each name before passing",
          },
          {
            n: 5,
            estimate: 45,
            actual: 48,
            dropped: 1,
            change: "Hands ready before the ball comes",
          },
        ],
      },
      debrief: [
        {
          id: exampleId("fd-ball-1"),
          text: "We passed four times as many balls by round 5. Which change helped most?",
        },
        {
          id: exampleId("fd-ball-2"),
          text: "Try one small change to how we work each sprint, and check it at the retro.",
        },
      ],
    },
  ];
}
