import { newRound, playRound } from "@/lib/flow-games/featureban";
import type { FbRound, FlowGameRun } from "@/lib/flow-games/state";
import { exampleId } from "@/lib/utils/example-id";

const KANBAN_PLAYERS = ["Ana", "Ben", "Chloe", "Dev"];
/** The example coin-flip kanban game's seed: its two rounds replay from it. */
export const EXAMPLE_KANBAN_SEED = 7;

/**
 * The example coin-flip kanban rounds, replayed from seed 7: a week with no
 * limits, then a fresh week with limits of 3 and 2. Only the latest round
 * keeps its cards.
 */
export function exampleKanbanRounds(): FbRound[] {
  const free = playRound(
    newRound(1, { days: 7, limits: { doing: 0, checking: 0 } }),
    EXAMPLE_KANBAN_SEED,
    KANBAN_PLAYERS
  );
  const limited = playRound(
    newRound(2, { days: 7, limits: { doing: 3, checking: 2 } }),
    EXAMPLE_KANBAN_SEED,
    KANBAN_PLAYERS
  );
  const first = { ...free };
  delete first.cards;
  return [first, limited];
}

/**
 * Finished example games: a penny game with two batch sizes played with
 * real coins, a coin-flip kanban game of two rounds, and five ball pass
 * rounds with what the team changed. Example games are read-only, never
 * sent and never count towards the 12.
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
      id: exampleId("fg-kanban"),
      game: "featureban",
      title: "Coin-flip kanban (example)",
      players: KANBAN_PLAYERS,
      createdAt: at(80),
      updatedAt: at(45),
      finishedAt: at(45),
      play: { seed: EXAMPLE_KANBAN_SEED, rounds: exampleKanbanRounds() },
      debrief: [
        {
          id: exampleId("fd-kanban-1"),
          text: "With limits we finished twice as many cards. Which of our own columns needs a limit?",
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
