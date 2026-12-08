/**
 * Coaching Studio as Markdown: a session (its steps, OSKAR's scale, Clean
 * Language's words, actions with their day, the model's credit), an
 * agreement (who's in it, its sections, reviews), a practice plan (the
 * setup and the takeaways, never the talk), the stance readings, and the
 * whole studio for the toolbar's export. Lines are collapsed and table
 * cells escaped.
 */

import { AGREEMENT_FORMAT, PARTY_LABEL } from "@/lib/coaching/agreement";
import { COACH_FORMATS, modelName } from "@/lib/coaching/models";
import { dayLabel, localStampDay, sessionWho } from "@/lib/coaching/model";
import { PRACTICE_STANCE_INFO, PUSH_INFO, sceneName } from "@/lib/coaching/scenes";
import {
  STANCES,
  STANCES_CREDIT,
  changeSince,
  comparedReadings,
  latestReading,
  readingBefore,
  sharesOf,
} from "@/lib/coaching/stances";
import { sectionsMarkdown } from "@/lib/sectioned/model";
import {
  TAKEAWAY_KINDS,
  type CoachingAgreement,
  type CoachingItem,
  type CoachingSession,
  type PracticePlan,
  type StanceReading,
  type TakeawayKind,
} from "@/lib/stores/workspace-types";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");

/** One coaching session. */
export function sessionToMarkdown(s: CoachingSession): string {
  const format = COACH_FORMATS[s.model];
  const blocks = [
    `# ${oneLine(s.title) || `${modelName(s.model)} session`}`,
    [modelName(s.model), dayLabel(s.date), s.status === "done" ? "Done" : "Open", sessionWho(s)]
      .filter(Boolean)
      .join(" · "),
  ];
  if (s.self && s.about?.trim()) blocks.push(`**What's going on:** ${oneLine(s.about)}`);
  if (
    s.model === "oskar" &&
    s.scale &&
    (s.scale.now !== undefined || s.scale.wanted !== undefined)
  ) {
    const parts = [
      s.scale.now !== undefined ? `today ${s.scale.now}/10` : "",
      s.scale.wanted !== undefined ? `happy at ${s.scale.wanted}/10` : "",
    ].filter(Boolean);
    blocks.push(`Scale: ${parts.join(", ")}`);
  }
  if (s.model === "clean" && s.words && s.words.length > 0) {
    blocks.push("## Their words", s.words.map((w) => `- “${oneLine(w)}”`).join("\n"));
  }
  const body = sectionsMarkdown<CoachingItem>(format, s.sections, {
    itemLine: (item) => {
      const text = oneLine(item.text);
      return item.due ? `${text} (by ${dayLabel(item.due)})` : text;
    },
  });
  if (body) blocks.push(body);
  return blocks.join("\n\n");
}

/** One coaching agreement. */
export function agreementToMarkdown(a: CoachingAgreement): string {
  const status =
    a.status === "agreed"
      ? `Agreed${a.agreedAt ? ` on ${dayLabel(localStampDay(a.agreedAt))}` : ""}`
      : a.status === "ended"
        ? `Ended${a.endedAt ? ` on ${dayLabel(localStampDay(a.endedAt))}` : ""}`
        : "Draft";
  const blocks = [
    `# ${oneLine(a.title) || AGREEMENT_FORMAT.name}`,
    [AGREEMENT_FORMAT.name, status].join(" · "),
    [
      "| Role | Name | Agreed |",
      "| --- | --- | --- |",
      ...a.parties.map(
        (p) =>
          `| ${cell(PARTY_LABEL[p.role])} | ${cell(p.name ?? "")} | ${p.agreedAt ? "Yes" : "Not yet"} |`
      ),
    ].join("\n"),
  ];
  const body = sectionsMarkdown(AGREEMENT_FORMAT, a.sections);
  if (body) blocks.push(body);
  if (a.reviews.length > 0 || a.reviewOn) {
    const lines = a.reviews.map(
      (r) => `- ${dayLabel(localStampDay(r.at))}${r.note ? `: ${oneLine(r.note)}` : ""}`
    );
    if (a.reviewOn) lines.push(`- Next review: ${dayLabel(a.reviewOn)}`);
    blocks.push("## Reviews", lines.join("\n"));
  }
  return blocks.join("\n\n");
}

const TAKEAWAY_HEADING: Record<TakeawayKind, string> = {
  "went-well": "Went well",
  "try-next": "Try next",
  opener: "An opener",
  ask: "A question to ask",
  note: "Notes",
};

/** One practice plan: the setup and the takeaways. Never the talk itself. */
export function practiceToMarkdown(p: PracticePlan): string {
  const blocks = [
    `# Practice: ${sceneName(p.scene)}`,
    [
      `- **Who:** ${oneLine(p.who)}`,
      `- **What it's about:** ${oneLine(p.about)}`,
      `- **What you want:** ${oneLine(p.want)}`,
      ...(p.worry ? [`- **What you're worried about:** ${oneLine(p.worry)}`] : []),
      `- **How they may react:** ${PRACTICE_STANCE_INFO[p.stance].label}`,
      `- **How hard they push:** ${PUSH_INFO[p.push].label}`,
    ].join("\n"),
  ];
  if (p.takeaways.length > 0) {
    const groups = TAKEAWAY_KINDS.flatMap((kind) => {
      const items = p.takeaways.filter((t) => t.kind === kind);
      return items.length > 0
        ? [`### ${TAKEAWAY_HEADING[kind]}\n${items.map((t) => `- ${oneLine(t.text)}`).join("\n")}`]
        : [];
    });
    blocks.push("## Takeaways", groups.join("\n\n"));
  }
  return blocks.join("\n\n");
}

const pct = (share: number) => `${Math.round(share * 100)}%`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Your stance readings and the team's: the latest of each side by side, then every reading, then the credit. */
export function stancesToMarkdown(readings: readonly StanceReading[]): string {
  if (readings.length === 0) return "";
  // The table compares as the page does: once a reading is the person's own,
  // example readings stay out of it. The list below keeps every reading.
  const compared = comparedReadings(readings);
  const self = latestReading(compared, "self");
  const team = latestReading(compared, "team");
  const previous = self ? readingBefore(compared, self) : null;
  const you = self ? sharesOf(self.points) : null;
  const them = team ? sharesOf(team.points) : null;
  const change = self && previous ? changeSince(self, previous) : null;
  const rows = STANCES.map(
    (s) =>
      `| ${cell(s.misread ? `${s.name} (easy to slip into)` : s.name)} | ${you ? pct(you[s.id]) : "–"} | ${them ? pct(them[s.id]) : "–"} | ${change ? `${signed(change[s.id])}%` : "–"} |`
  );
  const list = [...readings]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => {
      const who =
        r.source === "self"
          ? "You"
          : `Team, ${r.answers ?? 0} ${r.answers === 1 ? "answer" : "answers"}`;
      return `- ${dayLabel(r.date)}: ${who}${r.note ? ` (${oneLine(r.note)})` : ""}`;
    });
  return [
    "# Scrum Master stances",
    [
      "| Stance | You (latest) | Team (latest) | Change |",
      "| --- | --- | --- | --- |",
      ...rows,
    ].join("\n"),
    "## Readings",
    list.join("\n"),
    `${STANCES_CREDIT.text} · ${STANCES_CREDIT.url}`,
  ].join("\n\n");
}

/** Everything in the studio, for the toolbar's export. */
export function coachingStudioToMarkdown(state: {
  sessions: readonly CoachingSession[];
  agreements: readonly CoachingAgreement[];
  readings: readonly StanceReading[];
  plans: readonly PracticePlan[];
}): string {
  const parts = [
    ...state.sessions.map(sessionToMarkdown),
    ...state.agreements.map(agreementToMarkdown),
    ...state.plans.map(practiceToMarkdown),
    stancesToMarkdown(state.readings),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n---\n\n") : "# Coaching Studio\n\nNothing here yet.";
}
