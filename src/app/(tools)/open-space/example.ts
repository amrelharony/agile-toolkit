/**
 * Open Space's example: a platform guild's unconference, with three spaces
 * (Garden seats 30, Library 12, Kitchen 8) and three time slots, seven
 * sessions with how many are going (one not placed yet, and one convener
 * down for two sessions at once), and notes and an action on two of them.
 * Every id is an example id: Clear example removes it, and nothing from it
 * is ever sent or counted. Our own words throughout.
 */

import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const session = (
  key: string,
  text: string,
  owner: string,
  interest: number,
  col: string | null,
  row: string | null,
  order: number,
  more: Partial<OpenSpaceSession> = {}
): OpenSpaceSession => ({
  id: exampleId(`os-${key}`),
  text,
  owner,
  interest,
  col,
  row,
  order,
  ...more,
});

export function buildExample(now: Date = new Date()): OpenSpaceEvent {
  const at = now.toISOString();
  return {
    id: exampleId("os-event"),
    title: "Platform guild unconference",
    theme: "What would make our platform easier to build on?",
    date: todayLocalISO(now),
    spaces: [
      { id: "garden", name: "Garden", seats: 30 },
      { id: "library", name: "Library", seats: 12 },
      { id: "kitchen", name: "Kitchen", seats: 8 },
    ],
    slots: [
      { id: "slot-1", label: "10:00", start: "10:00", minutes: 45 },
      { id: "slot-2", label: "11:00", start: "11:00", minutes: 45 },
      { id: "slot-3", label: "13:30", start: "13:30", minutes: 45 },
    ],
    sessions: [
      session("s1", "Self-service test environments", "Priya", 18, "garden", "slot-1", 0, {
        note: "Today a team waits about two days for one.",
        notes: [
          "Most requests are for the same three stacks.",
          "A template per stack would cover nearly all of them.",
        ],
        actions: [
          {
            id: exampleId("os-a1"),
            text: "Draft templates for the three most common stacks",
            owner: "Priya",
          },
        ],
      }),
      session("s2", "Docs nobody can find", "Tom", 11, "library", "slot-1", 0, {
        notes: ["People search the wiki and the repository docs separately."],
        actions: [
          {
            id: exampleId("os-a2"),
            text: "Try one search box over the wiki and the repository docs",
            owner: "Tom",
          },
        ],
      }),
      session("s3", "Shared build caches", "Priya", 7, "kitchen", "slot-1", 0),
      session("s4", "A paved road for new services", "Lena", 14, "garden", "slot-2", 0),
      session("s5", "On call without burning out", "Omar", 8, "kitchen", "slot-2", 0),
      session("s6", "Feature flags we forgot about", "Jo", 10, "library", "slot-3", 0),
      session("s7", "What the platform team could stop doing", "Sam", 6, null, null, 0),
    ],
    status: "open",
    createdAt: at,
    updatedAt: at,
  };
}
