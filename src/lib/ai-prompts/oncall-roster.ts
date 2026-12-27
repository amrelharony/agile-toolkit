import {
  MIN_PAGES_TO_JUDGE,
  RATE_WEEKS,
  teamWeeksText,
  unclearText,
  type PersonLoad,
  type RecentLoad,
  type TeamWeeks,
} from "@/lib/oncall/load";
import { plural } from "@/lib/charts/chart-text";
import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";

interface ShiftLite {
  person: string;
  startDate: string;
  endDate: string;
  pageCount: number;
  /** False for a shift still to come: it has no pages to judge yet. */
  started: boolean;
  description?: string;
}

/** The most shifts the prompt lists. */
const SHIFT_ROWS = 20;

/**
 * The latest shifts that have started, then the next planned ones while
 * there is room, and what that leaves out. It used to list the first 20:
 * after a year, the oldest ones.
 */
function latestShifts(shifts: readonly ShiftLite[]): { rows: ShiftLite[]; leftOut: string } {
  const byStart = [...shifts].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const started = byStart.filter((s) => s.started);
  const planned = byStart.filter((s) => !s.started);
  const latest = started.slice(-SHIFT_ROWS);
  const next = planned.slice(0, SHIFT_ROWS - latest.length);
  const older = started.length - latest.length;
  const later = planned.length - next.length;
  const leftOut = [
    older > 0 ? plural(older, "older shift") : "",
    later > 0 ? plural(later, "later planned shift") : "",
  ].filter(Boolean);
  return { rows: [...latest, ...next], leftOut: leftOut.join(" and ") };
}

/** A person's rate as the page shows it, or why there is none. */
function rate(p: PersonLoad): string {
  if (p.per7Days === null) return p.shifts > 0 ? `no shift in the last ${RATE_WEEKS} weeks` : "—";
  return p.band === "unclear" ? "too few pages to judge" : p.per7Days.toFixed(1);
}

/** What a person on call gets, in a sentence, or why it can't be told. */
function teamRate(team: RecentLoad): string {
  if (team.days === 0) return "No shift has started yet, so there is no load to judge.";
  if (team.per7Days === null)
    return `Nobody has been on call in the last ${RATE_WEEKS} weeks, so there is no rate to judge.`;
  return team.band === "unclear"
    ? `In the last ${RATE_WEEKS} weeks: ${unclearText({ pages: team.recentPages, days: team.recentDays })}.`
    : `In the last ${RATE_WEEKS} weeks each person on call got ${team.per7Days.toFixed(1)} pages per 7 days on average.`;
}

/** The shift table's rows at most, and how many of them may be shifts still to come. */
const MAX_SHIFTS = 20;
const MAX_AHEAD = 5;

/**
 * The shifts the table lists, by start date: the latest ones up to today and
 * the next few. A roster planned months ahead leaves most of the table to
 * the shifts that have pages.
 */
function shiftsAround(shifts: readonly ShiftLite[], today: string): ShiftLite[] {
  const byStart = [...shifts].sort((a, b) =>
    a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0
  );
  const started = byStart.filter((s) => s.startDate <= today);
  const ahead = byStart
    .slice(started.length)
    .slice(0, Math.max(MAX_AHEAD, MAX_SHIFTS - started.length));
  return [...started, ...ahead].slice(-MAX_SHIFTS);
}

export function generateOncallRosterPrompts(data: {
  shifts: ShiftLite[];
  /** By person, most pages first; planned shifts are in no rate. */
  people: PersonLoad[];
  /** What a person on call gets on average, and what the team got a week lately. */
  team: RecentLoad;
  weekly: TeamWeeks | null;
  expectedPagesPerWeek?: number;
  totalPagesThisMonth: number;
  topPagedPerson: string | null;
}): PromptDefinition[] {
  if (data.shifts.length === 0) return [];

  const { rows, leftOut } = latestShifts(data.shifts);
  const shiftTable =
    (leftOut ? `Not listed: ${leftOut}.\n\n` : "") +
    formatTable(
      ["Person", "Start", "End", "Pages", "Description"],
      rows.map((s) => [
        s.person,
        s.startDate,
        s.endDate,
        s.started ? s.pageCount : "planned",
        (s.description ?? "—").slice(0, 60),
      ])
    );

  const personTable = formatTable(
    [
      "Person",
      "Shifts so far",
      "Planned",
      "Days on call",
      "Pages",
      `Pages per 7 days on call, last ${RATE_WEEKS} weeks`,
    ],
    data.people.map((p) => [p.person, p.shifts, p.planned, p.days, p.pages, rate(p)])
  );

  const expected =
    data.expectedPagesPerWeek === undefined
      ? ""
      : ` and expected ${data.expectedPagesPerWeek} a week`;
  const teamLine = [
    teamRate(data.team),
    data.weekly === null ? "" : `The team got ${teamWeeksText(data.weekly)}${expected}.`,
    `Rates count only shifts that have started; planned ones have no load yet. Days on call and pages are since each person's first shift. The team reads 3 to 5 pages per 7 days as heavy and more as a burnout risk, from ${MIN_PAGES_TO_JUDGE} pages.`,
  ]
    .filter(Boolean)
    .join(" ");

  return [
    {
      id: "burnout-signals",
      title: "Burnout signals",
      description:
        "Spot rotation members at burnout risk based on paging frequency and rotation density.",
      prompt:
        buildPreamble(
          "On-Call Roster",
          `${data.totalPagesThisMonth} pages logged in the last 30 days. Top-paged person: ${data.topPagedPerson ?? "—"}. ${teamLine}`
        ) +
        `## Shifts\n\n${shiftTable}\n\n## Per-person stats\n\n${personTable}\n\n## Questions\n\n1. Does anyone's paging rate suggest burnout risk? Name them and explain why, or say that nobody's does.\n2. Are pages clustering in a few shifts (system fragility) or evenly distributed (chronic noise)?\n3. Recommend three immediate interventions and one structural change.\n4. Draft a one-paragraph "healthy oncall" charter for the team to align on.`,
    },
    {
      id: "rotation-rebalancing",
      title: "Rotation rebalancing",
      description:
        "Recommend changes to shift assignment to balance load and recover oncall hygiene.",
      prompt:
        buildPreamble(
          "On-Call Roster",
          `Rotation balance affects both response quality and morale. ${teamLine}`
        ) +
        `## Per-person stats\n\n${personTable}\n\n## Questions\n\n1. Is the rotation cadence sustainable, or does any one person carry a disproportionate load?\n2. Recommend a ceiling for pages per 7 days on call and how to reach it.\n3. Identify reasons pages might cluster (recent launches, missing alert tuning, single-team domain).\n4. Suggest a quarterly oncall retro agenda.`,
    },
  ];
}
