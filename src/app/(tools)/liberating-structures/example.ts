import { exampleId } from "@/components/tool-frame/example-data";
import type { LsFavorite, WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";
import type { CeremonyKind } from "@/lib/sprints/cadence";
import { EXAMPLE_CEREMONY } from "./example-ids";
import { localDayFrom } from "@/lib/utils/local-day";

export { EXAMPLE_CEREMONY } from "./example-ids";

/**
 * A retro built from three structures: Impromptu Networking to open,
 * 1-2-4-All to gather ideas from everyone, then 25/10 Crowd Sourcing to
 * pick the boldest. The favourites carry `example-` ids, so Clear example
 * removes exactly them, and the ceremony filter is set to Retro to show
 * what else fits.
 */
const FAVORITES: [key: string, structureId: string][] = [
  ["fav-1", "ls-impromptu"],
  ["fav-2", "ls-1-2-4-all"],
  ["fav-3", "ls-25-10"],
];

export function buildExample(now: Date = new Date()): {
  favorites: LsFavorite[];
  ceremony: CeremonyKind;
} {
  return {
    favorites: FAVORITES.map(([key, structureId], i) => ({
      id: exampleId(key),
      structureId,
      // A minute apart, in the order they run.
      ts: new Date(now.getTime() + i * 60_000).toISOString(),
    })),
    ceremony: EXAMPLE_CEREMONY,
  };
}

const DAY_MS = 86_400_000;

/** A line: its id and words, with whatever else it carries. */
const line = (id: string, text: string, more: Partial<WorkshopRunItem> = {}): WorkshopRunItem => ({
  id,
  text,
  ...more,
});

/**
 * Three workshop runs a team kept (P3.8 a2), with `example-` ids so they are
 * never sent, counted or offered to the team, and Clear example removes
 * exactly them. No line holds a [placeholder]:
 * - a Lightning Decision Jam on releases that slip, done, with its votes,
 *   two "How might we" questions, effort and impact on the ideas, and
 *   three first steps with owners;
 * - a Force Field on moving to trunk-based development, still open, four
 *   forces a side, two of the forces holding it back weakened by a step;
 * - a How-Now-Wow on the team's next experiments, done, with eight ideas
 *   coloured (four of them from a room vote's counts).
 */
export function buildRunsExample(now: Date = new Date()): WorkshopRun[] {
  const at = (daysAgo: number, minutes = 0) =>
    new Date(now.getTime() - daysAgo * DAY_MS + minutes * 60_000).toISOString();
  const day = (daysAgo: number) => localDayFrom(now, -daysAgo);
  const ldj: WorkshopRun = {
    id: exampleId("run-ldj"),
    structureId: "ws-lightning-decision-jam",
    title: "Releases slip every sprint",
    invite: "What's getting in the way of shipping on the last day of the sprint right now?",
    date: day(6),
    people: 7,
    status: "done",
    doneAt: at(6, 60),
    createdAt: at(6),
    updatedAt: at(6, 60),
    sections: {
      well: [
        line("ex-ldj-w1", "Pairing on the tricky stories"),
        line("ex-ldj-w2", "The new test environment is quick"),
        line("ex-ldj-w3", "Reviews come back within a day"),
      ],
      problems: [
        line("ex-ldj-p1", "Release sign-off waits for one person", { votes: 6 }),
        line("ex-ldj-p2", "Stories are too big to finish in a sprint", { votes: 5 }),
        line("ex-ldj-p3", "Flaky tests block the pipeline", { votes: 3 }),
        line("ex-ldj-p4", "We find out about changes late", { votes: 1 }),
        line("ex-ldj-p5", "Too many meetings on release day", { votes: 0 }),
      ],
      hmw: [
        line("ex-ldj-h1", "How might we sign off a release without waiting for one person?", {
          covers: "ex-ldj-p1",
        }),
        line("ex-ldj-h2", "How might we split stories so each fits in a sprint?", {
          covers: "ex-ldj-p2",
        }),
      ],
      ideas: [
        line("ex-ldj-i1", "Two people can sign off, not one", { votes: 6, effort: 1, impact: 5 }),
        line("ex-ldj-i2", "A story-splitting session in refinement", {
          votes: 5,
          effort: 2,
          impact: 4,
        }),
        line("ex-ldj-i3", "Release automatically once the checks pass", {
          votes: 4,
          effort: 5,
          impact: 5,
        }),
        line("ex-ldj-i4", "A release-day checklist", { votes: 1, effort: 1, impact: 2 }),
      ],
      steps: [
        line("ex-ldj-s1", "Name a second person who can sign off", {
          owner: "Maya",
          covers: "ex-ldj-i1",
        }),
        line("ex-ldj-s2", "Book 30 minutes of story splitting in the next refinement", {
          owner: "Omar",
          covers: "ex-ldj-i2",
        }),
        line("ex-ldj-s3", "Draft what checks a release would need to go out by itself", {
          owner: "Ravi",
          covers: "ex-ldj-i3",
        }),
      ],
    },
  };
  const forceField: WorkshopRun = {
    id: exampleId("run-force"),
    structureId: "ws-force-field",
    title: "Move to trunk-based development",
    date: day(2),
    people: 6,
    status: "open",
    createdAt: at(2),
    updatedAt: at(2, 30),
    sections: {
      change: [line("ex-ff-c1", "Everyone merges to the main branch at least once a day")],
      push: [
        line("ex-ff-p1", "Fewer painful merges at the end of the sprint", { strength: 5 }),
        line("ex-ff-p2", "Faster feedback from the pipeline", { strength: 4 }),
        line("ex-ff-p3", "Two people on the team have done it before", { strength: 3 }),
        line("ex-ff-p4", "Feature flags are already set up", { strength: 2 }),
      ],
      hold: [
        line("ex-ff-h1", "Worry that half-done work reaches customers", { strength: 5 }),
        line("ex-ff-h2", "The pipeline takes 40 minutes", { strength: 4 }),
        line("ex-ff-h3", "Long-lived branches are a habit", { strength: 4 }),
        line("ex-ff-h4", "Reviews happen in big batches", { strength: 2 }),
      ],
      do: [
        line("ex-ff-d1", "Put every unfinished change behind a flag", {
          owner: "Lena",
          covers: "ex-ff-h1",
        }),
        line("ex-ff-d2", "Split the slowest test suite so the pipeline runs in parallel", {
          owner: "Ravi",
          covers: "ex-ff-h2",
        }),
      ],
    },
  };
  const howNowWow: WorkshopRun = {
    id: exampleId("run-hnw"),
    structureId: "ws-how-now-wow",
    title: "Experiments for next quarter",
    date: day(13),
    people: 8,
    status: "done",
    doneAt: at(13, 25),
    createdAt: at(13),
    updatedAt: at(13, 25),
    sections: {
      ideas: [
        line("ex-hnw-1", "Show the onboarding checklist to new users", {
          colour: "now",
          colourVotes: [6, 1, 1],
        }),
        line("ex-hnw-2", "A weekly changelog email", { colour: "now" }),
        line("ex-hnw-3", "Let users undo a deleted project", {
          colour: "wow",
          colourVotes: [2, 1, 5],
        }),
        line("ex-hnw-4", "A voice assistant for the whole app", {
          colour: "how",
          colourVotes: [0, 7, 1],
        }),
        line("ex-hnw-5", "Offer a trial of the paid plan from inside the app", { colour: "wow" }),
        line("ex-hnw-6", "Rewrite the app for watches", { colour: "how" }),
        line("ex-hnw-7", "Tidy the settings page", { colour: "now" }),
        line("ex-hnw-8", "Suggest a template from the first thing a user types", {
          colour: "wow",
          colourVotes: [2, 2, 4],
        }),
      ],
    },
  };
  return [ldj, forceField, howNowWow];
}
