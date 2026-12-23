/**
 * What a retro can open with, read from the rest of the toolkit instead of
 * from memory: whether the sprint goal was met, say/do, the burndown's
 * shape, the impediments the sprint ran into, the team's mood, how the last
 * retro's actions turned out, and the kudos given (seeds for the
 * appreciations column). Shared by the Retro page and tool.retro.list_state.
 * Pure: the caller passes the workspace slices and today.
 */

import type {
  HandoffLink,
  Impediment,
  Kudos,
  MoodEntry,
  MoodPulse,
  RetroBoard,
  Sprint,
  SprintGoal,
  SprintGoalOutcome,
  Story,
} from "@/lib/stores/workspace-types";
import { plural } from "@/lib/charts/chart-text";
import { isExampleId } from "@/lib/utils/example-id";
import { doneOn } from "@/lib/flow";
import { dayOf, impedimentStatus } from "@/lib/impediments/model";
import { storyPoints } from "@/lib/sprints/plan";
import { reviewFacts } from "@/lib/sprints/review-doc";
import { hasSyntheticDates } from "@/lib/sprints/series";
import type { SayDo } from "@/lib/sprints/metrics";
import { moodDuring } from "@/lib/team/mood";
import { followThroughByRetro, type RetroFollowThrough } from "./actions";
import { isArchivedRetroOf, localDay, retroWindow } from "./board";
import { isOverallRetro } from "./overall-format";
import { sprintOver } from "./suggest";

export type BurndownShape = "none" | "steady" | "late";

export interface RetroFacts {
  sprintId: string;
  sprintName: string;
  /** False for a sprint without real dates: the dated facts are left empty. */
  dated: boolean;
  goal: string | null;
  /** The answer to "Did we meet the sprint goal?", from Sprint Goal. */
  goalOutcome: SprintGoalOutcome | null;
  /**
   * The commitment recorded on the sprint (Sprint Planning's, the Cockpit's
   * Committed), else, for a sprint still open, its stories' points.
   */
  committed: number;
  /** Points of the sprint's stories now; differs from `committed` when scope changed. */
  scope: number;
  completed: number;
  /** Whether the points done come from the sprint's stories (else the sprint's typed points). */
  fromStories: boolean;
  /** Whether the sprint is over (`sprintOver`): closed, or on or past its last day. */
  ended: boolean;
  /** Say/do, graded only once the sprint is over (`ended`); null before. */
  sayDo: SayDo | null;
  /**
   * How the done points spread over the sprint; null without pointed stories.
   * `shape` and `lateShare` stay null until the sprint is over (`ended`): a
   * running sprint's last third hasn't happened yet.
   */
  burndown: {
    shape: BurndownShape | null;
    lateShare: number | null;
    sentence: string;
  } | null;
  impediments: {
    /** Raised during the sprint. */
    raised: number;
    /** Of those, resolved by its last day. */
    resolvedInSprint: number;
    /** Still in the way today, of those raised during the sprint. */
    stillOpen: number;
    escalated: number;
  };
  mood: {
    /** Mean score (1–5), quoted from MIN_SAMPLE.average check-ins; else null. */
    average: number | null;
    /** Named check-ins plus anonymous pulse answers. */
    checkIns: number;
    /** People who checked in by name. */
    people: number;
    /** Of `checkIns`, the anonymous pulse answers; present only when there are some. */
    anonymous?: number;
  };
  /** How the previous retro's actions turned out; null when there is none. */
  followThrough: RetroFollowThrough | null;
  /** Kudos given during the sprint, oldest first (replies and example kudos left out). */
  kudos: Pick<Kudos, "id" | "toName" | "fromName" | "message" | "sentAt">[];
}

export interface RetroFactsInput {
  sprint: Sprint;
  sprints: readonly Sprint[];
  stories: readonly Story[];
  goals?: readonly SprintGoal[];
  impediments?: readonly Impediment[];
  moodEntries?: readonly MoodEntry[];
  /** Anonymous mood pulses: their answers count as check-ins. */
  moodPulses?: readonly MoodPulse[];
  retroBoards?: readonly RetroBoard[];
  kudos?: readonly Kudos[];
  /** "YYYY-MM-DD", local. */
  today: string;
  targetDone?: (link: HandoffLink) => boolean;
}

/** A done share at or above this, in the sprint's last third, reads as a late finish. */
export const LATE_SHARE = 0.6;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The burndown's shape from when the sprint's stories were done: "late"
 * when most done points landed in the sprint's last third (a hockey stick),
 * "steady" otherwise, "none" when nothing was done. Stories done after the
 * last day count on it; a story with no done date counts as late.
 *
 * `ended: false` (a sprint still running, as retroFacts passes it) reads no
 * shape: before the last third every done point would count as "steady",
 * and in it the share is still moving. The sentence says what's done so far.
 */
export function burndownShape(
  sprint: Pick<Sprint, "id" | "startDate" | "endDate">,
  stories: readonly Story[],
  { ended = true }: { ended?: boolean } = {}
): RetroFacts["burndown"] {
  const planned = stories.filter((s) => s.sprintId === sprint.id);
  if (!planned.some((s) => storyPoints(s) > 0)) return null;
  const start = dayOf(sprint.startDate);
  const end = dayOf(sprint.endDate);
  const done = planned.filter((s) => s.status === "done" && storyPoints(s) > 0);
  const total = done.reduce((sum, s) => sum + storyPoints(s), 0);
  if (!ended) {
    const sofar =
      total === 0 ? "No pointed story is finished yet" : `${plural(total, "point")} done so far`;
    return {
      shape: null,
      lateShare: null,
      sentence: `${sofar}; the burndown's shape is read once the sprint ends.`,
    };
  }
  if (total === 0) {
    return { shape: "none", lateShare: null, sentence: "No pointed story was finished." };
  }
  if (!start || !end || end < start) return null;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  const lastThird = startMs + ((endMs - startMs) * 2) / 3;
  let late = 0;
  for (const s of done) {
    // The one day-a-story-was-done rule: `doneAt`, else its last move into done.
    const day = doneOn(s);
    const t = day ? Date.parse(`${day}T00:00:00Z`) : NaN;
    if (!Number.isFinite(t) || t >= lastThird) late += storyPoints(s);
  }
  const lateShare = late / total;
  return lateShare >= LATE_SHARE
    ? {
        shape: "late",
        lateShare,
        sentence: `Most of the done points (${pct(lateShare)}) landed in the sprint's last third.`,
      }
    : {
        shape: "steady",
        lateShare,
        sentence: `Points were finished through the sprint (${pct(lateShare)} in its last third).`,
      };
}

const inWindow = (day: string | null, start: string, end: string) =>
  Boolean(day && day >= start && day <= end);

/**
 * A kudos that recognises someone: not a reply in a kudos thread (a reply
 * copies its parent's recipient, so it would read as a second kudos for
 * them and seed a second appreciation card) and not example data.
 */
const isRecognition = (k: Pick<Kudos, "id" | "replyTo">) => !k.replyTo && !isExampleId(k.id);

export function retroFacts(input: RetroFactsInput): RetroFacts {
  const { sprint, today } = input;
  const review = reviewFacts(sprint, input.stories, input.goals);
  // A running sprint's open work isn't unfinished yet (lib/retro/suggest):
  // its say/do is graded once it is over, never on day 5.
  const ended = sprintOver(sprint, today);
  const dated = !hasSyntheticDates(sprint);
  const start = dayOf(sprint.startDate) ?? "";
  const end = dayOf(sprint.endDate) ?? "";

  const impediments = { raised: 0, resolvedInSprint: 0, stillOpen: 0, escalated: 0 };
  const mood = { average: null as number | null, checkIns: 0, people: 0 };
  let kudos: RetroFacts["kudos"] = [];

  if (dated) {
    for (const i of input.impediments ?? []) {
      if (isExampleId(i.id) || !inWindow(dayOf(i.raisedAt), start, end)) continue;
      impediments.raised++;
      const resolved = dayOf(i.resolvedAt);
      if (resolved && resolved <= end) impediments.resolvedInSprint++;
      const status = impedimentStatus(i);
      if (status !== "resolved") impediments.stillOpen++;
      if (i.escalatedAt) impediments.escalated++;
    }
    Object.assign(mood, moodDuring(input.moodEntries, start, end, input.moodPulses));
    kudos = (input.kudos ?? [])
      .filter((k) => isRecognition(k) && inWindow(localDay(k.sentAt), start, end))
      .sort((a, b) => a.sentAt.localeCompare(b.sentAt))
      .map(({ id, toName, fromName, message, sentAt }) => ({
        id,
        toName,
        fromName,
        message,
        sentAt,
      }));
  }

  // The previous retro: the newest archived one that isn't this sprint's,
  // archived before this sprint's retro window closes (or today). Overall
  // retros are several teams', never this team's last retro.
  const boards = (input.retroBoards ?? []).filter((b) => !isOverallRetro(b));
  const window = retroWindow(sprint);
  const limit = window?.end ?? today;
  const mine = new Set(
    boards
      .filter((b) => b.archivedAt && isArchivedRetroOf(b, sprint, input.sprints))
      .map((b) => b.id)
  );
  const previous = followThroughByRetro(boards, { targetDone: input.targetDone })
    .filter((f) => !mine.has(f.boardId) && (localDay(f.archivedAt) ?? "") <= limit)
    .at(-1);

  return {
    sprintId: sprint.id,
    sprintName: sprint.name,
    dated,
    goal: review.goal,
    goalOutcome: review.goalOutcome,
    committed: review.committed,
    scope: review.scope,
    completed: review.completed,
    fromStories: review.fromStories,
    ended,
    sayDo: ended ? review.sayDo : null,
    burndown: burndownShape(sprint, input.stories, { ended }),
    impediments,
    mood,
    followThrough: previous ?? null,
    kudos,
  };
}
