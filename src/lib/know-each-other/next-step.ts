/**
 * Know Each Other's data-aware next steps (lib/tools/next-steps.ts calls
 * `knowEachOtherNextSteps` through a lazy rule). It reads rows only through
 * `readKnowProfiles`, takes no clock, and leaves out example rows and
 * example team members. In order:
 *   1. people with entries here who are no longer on the Team page: remove
 *      their entries (nothing is removed on its own, owner pick KE-5);
 *   2. someone has a manual, the team has at least 3 people, and 2 or more
 *      of them have no entries yet: ask them for theirs;
 *   3. windows with a person's own words and no team totals yet;
 *   4. at least 3 people with facts not in a game yet: play.
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { unitAfter } from "@/lib/utils/unit-after";
import { KNOW_GAME_NAME } from "./credit";
import { notStarted, partsHeld, peopleWhoLeft, readKnowProfiles, realMembers } from "./model";

/** What the rule reads from the workspace. */
export interface KnowEachOtherStepsInput {
  profiles: Workspace["knowProfiles"];
  members: Workspace["teamMembers"];
}

const HREF = "/know-each-other";

/** Its next steps. */
export function knowEachOtherNextSteps(s: KnowEachOtherStepsInput): NextStep[] {
  const profiles = readKnowProfiles(s.profiles).filter((p) => !isExampleId(p.id));
  if (profiles.length === 0) return [];
  const members = realMembers(s.members);
  const steps: NextStep[] = [];

  // 1. Entries of people no longer on the Team page.
  const left = peopleWhoLeft(profiles, members).length;
  if (left > 0) {
    steps.push({
      id: "know-each-other-left",
      label: "Remove the entries of people who left",
      detail: `${left} ${unitAfter(left, "people")} with entries here ${left === 1 ? "is" : "are"} no longer on the Team page.`,
      href: HREF,
    });
  }

  // 2. Teammates with no entries yet, once the manuals have started.
  const missing = notStarted(profiles, members).length;
  if (profiles.some((p) => partsHeld(p).manual) && members.length >= 3 && missing >= 2) {
    steps.push({
      id: "know-each-other-manuals",
      label: `Ask ${missing} more ${unitAfter(missing, "people")} for their user manual`,
      detail: "Copy the fill-in link and send it to them.",
      href: HREF,
    });
  }

  // 3. Windows with the person's own words, waiting for the team's.
  const waiting = profiles.filter((p) =>
    (p.windows ?? []).some((w) => (w.self ?? []).length > 0 && !w.peers)
  ).length;
  if (waiting > 0) {
    steps.push({
      id: "know-each-other-windows",
      label: `Collect the team's words for ${waiting} ${unitAfter(waiting, "people")}`,
      detail: "Pass the phone, or enter counts from paper, then show the window.",
      href: `${HREF}?tab=johari`,
    });
  }

  // 4. Facts nobody has played yet.
  const toPlay = profiles.filter((p) => (p.facts ?? []).some((f) => !f.playedAt)).length;
  if (toPlay >= 3) {
    steps.push({
      id: "know-each-other-game",
      label: `Play ${KNOW_GAME_NAME}`,
      detail: `${toPlay} people have facts not in a game yet.`,
      href: `${HREF}?tab=game`,
    });
  }

  return steps;
}
