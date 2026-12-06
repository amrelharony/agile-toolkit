/**
 * Reteaming's example: two changes, every id an example id, so they are
 * never sent, counted or put on the team map, and Clear example removes
 * exactly them.
 *
 * - "Split Payments into Cards and Refunds": grow-and-split, planned three
 *   weeks from today; six people start in Payments, four are placed in the
 *   new teams and two are still in Payments; half the checklist is done.
 * - "Ana joins Checkout": one by one, done 40 days ago and applied, so its
 *   card shows "Check-in due" (the next steps leave examples out, so the
 *   page shows it itself).
 */

import { addDays, CHECK_IN_DAYS } from "@/lib/reteaming/model";
import { patternOf } from "@/lib/reteaming/patterns";
import type { Reteaming, ReteamingCheck } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const checklistOf = (key: string, pattern: Reteaming["pattern"], done: number): ReteamingCheck[] =>
  patternOf(pattern).lines.map((line, i) => ({
    id: exampleId(`${key}-check-${i + 1}`),
    text: line.text,
    when: line.when,
    ...(i < done ? { done: true as const } : {}),
  }));

/** The example changes, dated from `today` (YYYY-MM-DD). */
export function buildExample(today: string): Reteaming[] {
  const at = `${today}T09:00:00.000Z`;
  const split = patternOf("grow-and-split");
  const person = (key: string, n: number, label: string, to?: string, role?: string) => ({
    id: exampleId(`${key}-person-${n}`),
    label,
    from: "Payments",
    ...(to ? { to } : {}),
    ...(role ? { role } : {}),
  });
  const joined = addDays(today, -40);
  return [
    {
      id: exampleId("reteaming-split"),
      title: "Split Payments into Cards and Refunds",
      pattern: "grow-and-split",
      status: "planned",
      why: "Payments has grown to six people working on two kinds of work that rarely meet, and its stand-up runs long.",
      date: addDays(today, 21),
      teams: ["Payments", "Cards", "Refunds"],
      people: [
        person("split", 1, "Priya", "Cards", "Developer"),
        person("split", 2, "Tom", "Cards", "Tester"),
        person("split", 3, "Lea", "Refunds", "Developer"),
        person("split", 4, "Omar", "Refunds", "Designer"),
        person("split", 5, "Kim", "Payments", "Developer"),
        person("split", 6, "Jo", "Payments", "Developer"),
      ],
      checklist: checklistOf("split", "grow-and-split", Math.floor(split.lines.length / 2)),
      createdAt: at,
      updatedAt: at,
    },
    {
      id: exampleId("reteaming-join"),
      title: "Ana joins Checkout",
      pattern: "one-by-one",
      status: "done",
      why: "Checkout needs a second tester before the holiday sales.",
      date: joined,
      teams: ["Checkout"],
      people: [{ id: exampleId("join-person-1"), label: "Ana", to: "Checkout", role: "Tester" }],
      checklist: checklistOf("join", "one-by-one", patternOf("one-by-one").lines.length),
      appliedAt: `${joined}T17:00:00.000Z`,
      checkInOn: addDays(joined, CHECK_IN_DAYS),
      createdAt: `${addDays(today, -50)}T09:00:00.000Z`,
      updatedAt: `${addDays(today, -1)}T09:00:00.000Z`,
    },
  ];
}
