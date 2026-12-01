/**
 * Scrum Guide & Patterns' example: three pattern marks of a made-up team,
 * with example ids, so they are never counted or sent and "Clear example"
 * takes them away. A real mark of the same pattern replaces its example.
 */

import { exampleId } from "@/lib/utils/example-id";
import type { ScrumPatternMark } from "@/lib/stores/workspace-types";

const DAY_MS = 86_400_000;

/** A day `days` before `now`, as YYYY-MM-DD (UTC, as the marks keep days). */
const daysAgo = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS).toISOString().slice(0, 10);

/** The example's marks, dated back from `now`. */
export function buildExample(now: Date = new Date()): ScrumPatternMark[] {
  const at = now.toISOString();
  return [
    {
      id: exampleId("scrum-pattern-yesterdays-weather"),
      patternId: "yesterdays-weather",
      status: "using",
      since: daysAgo(now, 12 * 7),
      note: "We plan to last sprint's finished points.",
      updatedAt: at,
    },
    {
      id: exampleId("scrum-pattern-kaizen-pulse"),
      patternId: "kaizen-pulse",
      status: "trying",
      since: daysAgo(now, 5 * 7),
      updatedAt: at,
    },
    {
      id: exampleId("scrum-pattern-whack-the-mole"),
      patternId: "whack-the-mole",
      status: "not-now",
      since: daysAgo(now, 3 * 7),
      updatedAt: at,
    },
  ];
}
