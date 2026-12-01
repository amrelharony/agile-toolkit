/**
 * The Management Kit's Markdown, one export per tab's open item. A
 * delegation board: its title, what it's for, the leader and the team, a
 * table of the decision areas with each one's level, when it was agreed
 * and its check-again day (an overdue one marked "(due)"), each area's last
 * round, and a key of the seven levels. A motivator sort: the cards most
 * important first, each with how the change moves it (↑, ↓ or –), the
 * change, and for a team view its ballots and points. A values sort: the
 * top five and the piles; a team value set: the agreed values, each with
 * its meaning and lines, then the shortlist with its points or counts.
 * Merit Money's totals are in lib/management-kit/merit.ts (`meritMarkdown`).
 * Each Management 3.0 export ends with its practice's credit line; the
 * values name no practice.
 */

import {
  DELEGATION_LEVELS,
  levelDef,
  levelKeyLine,
  motivatorDef,
} from "@/lib/management-kit/decks";
import { PRACTICE_NAMES, practiceCredit } from "@/lib/management-kit/credit";
import { dayLabel, isOverdue, roundCounts } from "@/lib/management-kit/model";
import {
  allValueIds,
  rankedShortlist,
  teamOrder,
  valueMeaning,
  valueName,
} from "@/lib/management-kit/sorts";
import {
  MOTIVATOR_IDS,
  type DelegationBoard,
  type MotivatorSort,
  type TeamValueSet,
  type ValuesSort,
} from "@/lib/stores/workspace-types";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");

/** A practice's credit as one Markdown line: its words, then its link (as the Celebration Grid's). */
export function creditLine(name: string): string {
  const c = practiceCredit(name);
  const url = c.url?.trim();
  return url ? `${oneLine(c.text)} · ${url}` : oneLine(c.text);
}

/** A file name's slug: "delegation-checkout-squad". */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "board"
  );
}

/** A delegation board as Markdown; `today` (YYYY-MM-DD, "" for none) marks overdue checks. */
export function delegationMarkdown(b: DelegationBoard, { today }: { today: string }): string {
  const lines = [`# ${oneLine(b.title) || "Delegation board"}`, ""];
  if (b.note?.trim()) lines.push(oneLine(b.note), "");
  lines.push(`Leader: ${oneLine(b.leader)} · Team: ${oneLine(b.team)}`, "");
  if (b.areas.length === 0) {
    lines.push("No decision areas yet.", "");
  } else {
    lines.push("| Decision area | Level | Agreed | Check again by |", "|---|---|---|---|");
    for (const a of b.areas) {
      const level = a.level ? levelDef(a.level).short : "Not agreed";
      const due = isOverdue(a, today) ? " (due)" : "";
      lines.push(
        `| ${cell(a.text)} | ${cell(level)} | ${cell(dayLabel(a.agreedAt) || "–")} | ${cell(
          a.reviewBy ? `${dayLabel(a.reviewBy)}${due}` : "–"
        )} |`
      );
    }
    lines.push("");
    const rounds = b.areas.filter((a) => a.lastRound);
    if (rounds.length > 0) {
      lines.push("## Last round", "");
      for (const a of rounds) {
        const r = a.lastRound!;
        lines.push(
          `- ${oneLine(a.text)}: ${roundCounts(r)} (${r.responses} answered, ${dayLabel(r.at)})`
        );
      }
      lines.push("");
    }
    const notes = b.areas.filter((a) => a.situation?.trim() || a.note?.trim());
    if (notes.length > 0) {
      lines.push("## Notes", "");
      for (const a of notes) {
        const parts = [a.situation?.trim(), a.note?.trim()].filter(Boolean).map((t) => oneLine(t!));
        lines.push(`- ${oneLine(a.text)}: ${parts.join(" ")}`);
      }
      lines.push("");
    }
  }
  lines.push("## The seven levels", "");
  for (const l of DELEGATION_LEVELS) lines.push(levelKeyLine(l));
  lines.push("", creditLine(PRACTICE_NAMES.delegation), "");
  return lines.join("\n");
}

const MOVE_MARK: Record<string, string> = { "-1": "↓", "0": "–", "1": "↑" };

/**
 * A motivator sort as Markdown: a person's (no name when there is none) or
 * the team's, the cards most important first, how the change moves each
 * (↑ more, ↓ less, – the same), and for a team view the ballots, points and
 * the change round's counts.
 */
export function motivatorsMarkdown(s: MotivatorSort): string {
  const team = s.kind === "team";
  const who = team ? "The team's view" : oneLine(s.person ?? "") || "A motivator sort";
  const lines = [`# ${who}`, "", `Sorted on ${dayLabel(s.date)}.`, ""];
  if (team && s.ballots) {
    const from =
      s.source === "sorts"
        ? `Made from ${s.ballots} saved sorts, without names.`
        : `From a round of ${s.ballots} ${s.ballots === 1 ? "person" : "people"}.`;
    lines.push(from, "");
  }
  if (s.change) lines.push(`> ${oneLine(s.change)}`, "");
  const counts = s.changeCounts ?? {};
  const hasCounts = Object.keys(counts).length > 0;
  if (team) {
    lines.push(
      hasCounts
        ? "| Place | Card | Average place | Less | Same | More |"
        : "| Place | Card | Average place |",
      hasCounts ? "|---|---|---:|---:|---:|---:|" : "|---|---|---:|"
    );
    teamOrder(s).forEach((x, i) => {
      const row = `| ${i + 1} | ${cell(motivatorDef(x.id).title)} | ${x.averagePlace ?? "–"} |`;
      const c = counts[x.id];
      lines.push(hasCounts ? `${row} ${c ? `${c[0]} | ${c[1]} | ${c[2]}` : "– | – | –"} |` : row);
    });
  } else {
    s.order.forEach((id, i) => {
      const move = s.change ? ` ${MOVE_MARK[String(s.moves?.[id] ?? 0)]}` : "";
      lines.push(`${i + 1}. ${motivatorDef(id).title}${move}`);
    });
  }
  if (team && s.points) {
    lines.push(
      "",
      `Points: ${MOTIVATOR_IDS.map((id, i) => `${motivatorDef(id).title} ${s.points?.[i] ?? 0}`).join(", ")}.`
    );
  }
  lines.push("", creditLine(PRACTICE_NAMES.motivators), "");
  return lines.join("\n");
}

const PILE_TITLES = { most: "Matters most", some: "Matters some", less: "Matters less" } as const;

/** A person's values sort as Markdown: the top five, then the three piles. */
export function valuesSortMarkdown(s: ValuesSort): string {
  const name = (id: string) => valueName(id, s.custom);
  const lines = [
    `# ${oneLine(s.person ?? "") || "A values sort"}`,
    "",
    `Sorted on ${dayLabel(s.date)}.`,
    "",
  ];
  lines.push("## My top five", "");
  if (s.top.length === 0) lines.push("Not picked yet.");
  else s.top.forEach((id, i) => lines.push(`${i + 1}. ${name(id)}`));
  for (const pile of ["most", "some", "less"] as const) {
    const ids = allValueIds(s.custom).filter((id) => s.piles[id] === pile);
    lines.push("", `## ${PILE_TITLES[pile]}`, "");
    lines.push(ids.length > 0 ? ids.map(name).join(", ") : "None.");
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * A team value set as Markdown: what it's for, the agreed values with
 * their meanings and lines, then the shortlist with its points or counts.
 */
export function valueSetMarkdown(s: TeamValueSet): string {
  const name = (id: string) => valueName(id, s.custom);
  const lines = [`# ${oneLine(s.title) || "Team values"}`, ""];
  if (s.note?.trim()) lines.push(oneLine(s.note), "");
  if (s.agreed.length > 0) {
    lines.push(`## Our values (agreed ${dayLabel(s.agreedAt) || dayLabel(s.date)})`, "");
    for (const id of s.agreed) {
      const meaning = valueMeaning(id, s.custom);
      lines.push(`### ${name(id)}`, "");
      if (meaning) lines.push(oneLine(meaning), "");
      for (const l of (s.lines ?? []).filter((x) => x.valueId === id)) {
        lines.push(`- ${oneLine(l.text)}`);
      }
      lines.push("");
    }
  } else {
    lines.push("No values agreed yet.", "");
  }
  const what = s.points ? "Points" : s.counts ? (s.source === "sorts" ? "Top fives" : "Hands") : "";
  lines.push("## The shortlist", "");
  if (what) {
    lines.push(`| Value | ${what} |`, "|---|---:|");
    for (const x of rankedShortlist(s)) lines.push(`| ${cell(name(x.id))} | ${x.score ?? 0} |`);
    if (s.ballots)
      lines.push("", `${s.ballots} ${s.ballots === 1 ? "person" : "people"} took part.`);
  } else {
    for (const id of s.shortlist) lines.push(`- ${name(id)}`);
  }
  lines.push("");
  return lines.join("\n");
}
