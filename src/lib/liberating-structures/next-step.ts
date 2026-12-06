/**
 * Liberating Structures & Workshops' next steps that need its catalog or its
 * workshop runs. lib/tools/next-steps.ts loads this with the tool's rule, so
 * the catalog stays out of the table every tool page fetches: the rule's own
 * steps take lsStructure from here, then add workshopRunSteps. Pure: no
 * store, no React, no "use client" module.
 *
 * The run steps (P3.8 a2), after the rule's ceremony step, for done runs
 * only (an open one is still being run), example runs never counted:
 *   1. a run with lines on a section that sends somewhere, never sent there:
 *      "Send the <structure> run's <section> on";
 *   2. How-Now-Wow's Wow ideas never sent to the Hypothesis Tracker: "Test
 *      the Wow ideas in the Hypothesis Tracker".
 * Each opens the run (`?run=<id>`). A line counts as sent once it has a
 * link on that route, even if its target was deleted since: checking the
 * target would load the hand-off registry into this chunk (Amr's
 * list_state reports live links instead).
 */

import { hasPlaceholder } from "@/lib/sectioned/model";
import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { lsStructure } from "./catalog";
import { HOW_NOW_WOW_ID, captureFormat, lineRoutes } from "./capture";
import { itemsOf, readWorkshopRuns, sentOn } from "./runs";

export { lsStructure } from "./catalog";

/** At most this many runs get a step, newest first. */
const RUNS_SHOWN = 3;

const runHref = (id: string) => `/liberating-structures?run=${encodeURIComponent(id)}`;

/** "1 line from “Releases” hasn't been sent anywhere yet." */
const linesNotSent = (n: number, title: string) =>
  `${n} ${n === 1 ? "line" : "lines"} from “${title}” ${n === 1 ? "hasn't" : "haven't"} been sent anywhere yet.`;

/** The next steps of the team's workshop runs, given today (YYYY-MM-DD). */
export function workshopRunSteps(runs: Workspace["workshopRuns"], today: string): NextStep[] {
  void today;
  const steps: NextStep[] = [];
  const done = readWorkshopRuns(runs).filter((r) => r.status === "done" && !isExampleId(r.id));
  for (const run of done) {
    if (steps.length >= RUNS_SHOWN) break;
    const format = captureFormat(run.structureId);
    const structure = lsStructure(run.structureId);
    if (!format || !structure) continue;
    const sendable = (text: string) => Boolean(text.trim()) && !hasPlaceholder(text);
    // 2: the Wow ideas, sent to the Hypothesis Tracker by their own step.
    if (run.structureId === HOW_NOW_WOW_ID) {
      const wow = itemsOf(run, "ideas").filter(
        (i) => i.colour === "wow" && sendable(i.text) && !sentOn(i.sentTo, "hypothesis")
      );
      if (wow.length > 0) {
        steps.push({
          id: `ls-run-test-wow-${run.id}`,
          label: "Test the Wow ideas in the Hypothesis Tracker",
          detail: `${wow.length} Wow ${wow.length === 1 ? "idea" : "ideas"} from “${run.title}” ${
            wow.length === 1 ? "isn't" : "aren't"
          } being tested yet.`,
          href: runHref(run.id),
        });
      }
    }
    // 1: the first section with lines never sent on their routes.
    for (const def of format.sections) {
      const unsent = itemsOf(run, def.id).filter((i) => {
        if (!sendable(i.text)) return false;
        const routes = lineRoutes(def, i).filter((r) => r !== "hypothesis" || !def.colourRoutes);
        return routes.length > 0 && !routes.some((r) => sentOn(i.sentTo, r));
      });
      if (unsent.length === 0) continue;
      steps.push({
        id: `ls-run-send-${run.id}`,
        label: `Send the ${structure.name} run's “${def.label}” on`,
        detail: linesNotSent(unsent.length, run.title),
        href: runHref(run.id),
      });
      break;
    }
  }
  return steps;
}
