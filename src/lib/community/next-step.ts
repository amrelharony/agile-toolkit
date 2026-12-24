/**
 * The Community of Practice Kit's data-aware next steps
 * (lib/tools/next-steps.ts calls `communitySteps` through a lazy rule).
 * Example communities, sessions and plans never count. In order:
 *   1. an active community with no session for twice its rhythm (or none
 *      30 days after its first meeting day): hold the next one;
 *   2. 3 or more sessions since the last pulse (or since it started, with
 *      none), and no pulse in 90 days: take its pulse;
 *   3. the top open topic with 3 or more votes, no session and no training
 *      plan made from it: plan a session on it in Training Planner.
 * One step of each kind at most, the first community that needs it.
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { plansFromTopic, readTrainingPlans, realPlans } from "@/lib/training/read";
import { readCommunities, realCommunities } from "./read";
import { CADENCE_DAYS } from "./cadence";
import {
  CADENCE_LABELS,
  dayLabel,
  daysBetween,
  openTopics,
  plural,
  readSessions,
  shortText,
} from "./model";
import { orderedPulses } from "./pulse";
import { isExampleId } from "@/lib/utils/example-id";
import { savedDay } from "@/lib/utils/formatters";

/** What the rule reads from the workspace. */
export interface CommunityStepsInput {
  communities: Workspace["practiceCommunities"];
  sessions: Workspace["communitySessions"];
  plans: Workspace["trainingPlans"];
}

/** A community with no rhythm counts as meeting monthly. */
const NO_RHYTHM_DAYS = 30;
/** Days after its first meeting day a new community should have met. */
const FIRST_SESSION_DAYS = 30;
/** Sessions since the last pulse before another is due. */
const PULSE_AFTER_SESSIONS = 3;
/** Days since the last pulse before another is due. */
const PULSE_AFTER_DAYS = 90;
/** Votes the top topic needs before it's worth planning. */
const TOPIC_VOTES = 3;

const communityHref = (id: string) => `/community-of-practice?community=${encodeURIComponent(id)}`;

/** Its next steps, given today (YYYY-MM-DD). */
export function communitySteps(s: CommunityStepsInput, today: string): NextStep[] {
  const communities = realCommunities(readCommunities(s.communities));
  if (communities.length === 0 || !today) return [];
  const sessions = readSessions(s.sessions).filter(
    (x) => !isExampleId(x.id) && !isExampleId(x.communityId)
  );
  const plans = realPlans(readTrainingPlans(s.plans));
  const steps: NextStep[] = [];

  // 1. Hold the next session.
  for (const c of communities) {
    if (c.status !== "active") continue;
    const own = sessions
      .filter((x) => x.communityId === c.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const last = own[0];
    const meets = c.cadence ? CADENCE_LABELS[c.cadence.every] : null;
    if (last) {
      const due = 2 * (c.cadence ? CADENCE_DAYS[c.cadence.every] : NO_RHYTHM_DAYS);
      if (!(daysBetween(last.date, today) > due)) continue;
      steps.push({
        id: "community-session",
        label: `Hold the next ${shortText(c.name)} session`,
        detail: meets
          ? `The last one was on ${dayLabel(last.date)}, and it meets ${meets}.`
          : `The last one was on ${dayLabel(last.date)}.`,
        href: communityHref(c.id),
      });
      break;
    }
    const started = c.cadence?.from ?? savedDay(c.createdAt);
    if (daysBetween(started, today) > FIRST_SESSION_DAYS) {
      steps.push({
        id: "community-session",
        label: `Hold the next ${shortText(c.name)} session`,
        detail: `It started on ${dayLabel(started)} and hasn't met yet.`,
        href: communityHref(c.id),
      });
      break;
    }
  }

  // 2. Take the pulse.
  for (const c of communities) {
    const [last] = orderedPulses(c);
    if (last && !(daysBetween(last.at, today) > PULSE_AFTER_DAYS)) continue;
    const since = sessions.filter(
      (x) => x.communityId === c.id && (!last || x.date > last.at)
    ).length;
    if (since < PULSE_AFTER_SESSIONS) continue;
    steps.push({
      id: "community-pulse",
      label: `Take ${shortText(c.name)}'s pulse`,
      detail: last
        ? `${plural(since, "session")} since the last pulse.`
        : `${plural(since, "session")} and no pulse yet.`,
      href: communityHref(c.id),
    });
    break;
  }

  // 3. Plan a session on the top topic.
  for (const c of communities) {
    const covered = new Set(
      sessions.filter((x) => x.communityId === c.id).flatMap((x) => x.topicIds ?? [])
    );
    const top = openTopics(c)[0];
    if (!top || top.votes < TOPIC_VOTES || covered.has(top.id)) continue;
    if (plansFromTopic(plans, top.id).length > 0) continue;
    steps.push({
      id: "community-topic",
      label: `Plan a session on “${shortText(top.title, 60)}”`,
      detail: `${plural(top.votes, "vote")}, and no session or training plan yet.`,
      href: `/training-planner?topic=${encodeURIComponent(top.id)}`,
    });
    break;
  }

  return steps;
}
