import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";

interface ShiftLite {
  person: string;
  startDate: string;
  endDate: string;
  pageCount: number;
  description?: string;
}

interface PersonStat {
  person: string;
  totalPages: number;
  shifts: number;
  pagesPerShift: number;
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
  /** "YYYY-MM-DD": the page's today. */
  today: string;
  personStats: PersonStat[];
  totalPagesThisMonth: number;
  topPagedPerson: string | null;
}): PromptDefinition[] {
  if (data.shifts.length === 0) return [];

  const listed = shiftsAround(data.shifts, data.today);
  const shiftNote =
    data.shifts.length > listed.length
      ? `\n(Showing ${listed.length} of ${data.shifts.length} shifts: the latest ones and the next few)`
      : "";
  const shiftTable = `${formatTable(
    ["Person", "Start", "End", "Pages", "Description"],
    listed.map((s) => [
      s.person,
      s.startDate,
      s.endDate,
      s.pageCount,
      (s.description ?? "—").slice(0, 60),
    ])
  )}${shiftNote}`;

  const personTable = formatTable(
    ["Person", "Shifts", "Total pages", "Pages / shift"],
    data.personStats.map((p) => [p.person, p.shifts, p.totalPages, p.pagesPerShift.toFixed(2)])
  );

  return [
    {
      id: "burnout-signals",
      title: "Burnout signals",
      description:
        "Spot rotation members at burnout risk based on paging frequency and rotation density.",
      prompt:
        buildPreamble(
          "On-Call Roster",
          `${data.totalPagesThisMonth} pages logged this month. Top-paged person: ${data.topPagedPerson ?? "—"}.`
        ) +
        `## Shifts\n\n${shiftTable}\n\n## Per-person stats\n\n${personTable}\n\n## Questions\n\n1. Identify 1-3 people whose paging frequency suggests burnout risk and explain why.\n2. Are pages clustering in a few shifts (system fragility) or evenly distributed (chronic noise)?\n3. Recommend three immediate interventions and one structural change.\n4. Draft a one-paragraph "healthy oncall" charter for the team to align on.`,
    },
    {
      id: "rotation-rebalancing",
      title: "Rotation rebalancing",
      description:
        "Recommend changes to shift assignment to balance load and recover oncall hygiene.",
      prompt:
        buildPreamble(
          "On-Call Roster",
          "Rotation balance affects both response quality and morale."
        ) +
        `## Per-person stats\n\n${personTable}\n\n## Questions\n\n1. Is the rotation cadence sustainable, or does any one person carry a disproportionate load?\n2. Recommend a target pages-per-shift ceiling and how to reach it.\n3. Identify reasons pages might cluster (recent launches, missing alert tuning, single-team domain).\n4. Suggest a quarterly oncall retro agenda.`,
    },
  ];
}
