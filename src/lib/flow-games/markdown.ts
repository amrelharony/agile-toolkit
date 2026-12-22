/**
 * A Flow Games run as Markdown: its title, the game and its players, the
 * rounds as a table (columns by game), what changed, the debrief lines and
 * the game's credit line when the owner cleared one. Pure.
 */

import { fmt } from "@/lib/charts/chart-text";
import { baselineFor, teamValue } from "./dice-of-debt";
import { dotRuleText } from "./dots";
import { limitsText, roundMetrics } from "./featureban";
import { FLOW_GAME_CARDS, FLOW_GAME_NAMES, GAME_CREDIT } from "./games";
import { PENNY_QUEUE_NOTE, pennyResults } from "./penny";
import type { FlowGameRun } from "./state";
import { runTakeaway } from "./model";

/** A table cell: one line, pipes escaped. */
const cell = (s: string | number | undefined | null) =>
  s === undefined || s === null || s === ""
    ? "–"
    : String(typeof s === "number" ? fmt(s) : s)
        .replace(/\s+/g, " ")
        .replace(/\|/g, "\\|");

function table(head: string[], rows: (string | number | undefined | null)[][]): string[] {
  return [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ];
}

/** "Penny game · 4 stations · 1 Dec 2026" */
function subtitle(run: FlowGameRun): string {
  const word = FLOW_GAME_CARDS[run.game].playerWord;
  const n = run.players.length;
  const d = new Date(run.createdAt);
  const day = Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return [
    FLOW_GAME_NAMES[run.game],
    word && n > 0 ? `${n} ${n === 1 ? word : `${word}s`}` : "",
    day,
  ]
    .filter(Boolean)
    .join(" · ");
}

function rounds(run: FlowGameRun): string[] {
  switch (run.game) {
    case "penny": {
      const results = pennyResults(run.play);
      return [
        `${run.play.coins} coins; seconds a flip: ${run.players
          .map((p, i) => `${p} ${fmt(run.play.flipSeconds[i] ?? 0)}`)
          .join(", ")}.`,
        "",
        // Each figure says where it came from: worked out by the page, or timed with real coins.
        ...table(
          [
            "Batch size",
            "First coins out, simulated (s)",
            "All done, simulated (s)",
            "First coins out, yours (s)",
            "All done, yours (s)",
          ],
          results.map((r) => [
            r.batch,
            r.firstOutSeconds,
            r.allDoneSeconds,
            r.real?.firstOutSeconds,
            r.real?.allDoneSeconds,
          ])
        ),
        "",
        PENNY_QUEUE_NOTE,
      ];
    }
    case "dots":
      return table(
        ["Round", "Rule", "Minutes", "Done", "In progress", "Rejected", "Note"],
        run.play.rounds.map((r) => [
          r.n,
          dotRuleText(r),
          r.minutes,
          r.done,
          r.inProgress,
          r.rejected,
          r.note,
        ])
      );
    case "ball-point":
      return table(
        ["Round", "Estimate", "Passed", "Dropped", "Round note"],
        run.play.rounds.map((r) => [r.n, r.estimate, r.actual, r.dropped, r.change])
      );
    case "featureban": {
      const played = run.play.rounds.filter((r) => r.day > 0);
      if (played.length === 0) return [];
      return table(
        [
          "Round",
          "Limits",
          "Days played",
          "Cards finished",
          "Average WIP",
          "Lead time (Little's Law), days",
          "Unfinished",
          "Their mean age, days",
          "Median cycle, finished cards only",
        ],
        played.map((r) => {
          const m = roundMetrics(r);
          return [
            r.n,
            limitsText(r.limits),
            `${r.day} of ${r.days}`,
            m.throughput,
            m.avgWip,
            m.lead,
            m.unfinished,
            m.unfinishedAge,
            m.finishedCycle.median,
          ];
        })
      );
    }
    case "dice-of-debt": {
      const teams = run.play.teams
        .map((t, i) => ({ t, name: run.players[i] ?? `Team ${i + 1}` }))
        .filter((x) => x.t.played.length > 0);
      if (teams.length === 0) return [];
      return [
        `${run.play.sprints} sprints a team.`,
        "",
        ...table(
          [
            "Team",
            "Sprints played",
            "Value",
            "Never invests",
            "Debt now",
            "Tidied up",
            "Automated in sprint",
            "Rushed",
          ],
          teams.map(({ t, name }) => {
            const base = baselineFor(t);
            return [
              name,
              t.played.length,
              teamValue(t),
              base.expected ? `${fmt(base.total)} (expected)` : base.total,
              t.played[t.played.length - 1]?.debtAfter,
              t.played.filter((s) => s.tidy).length,
              t.played.find((s) => s.automate)?.n,
              t.played.filter((s) => s.rush).length,
            ];
          })
        ),
      ];
    }
  }
}

export function runMarkdown(run: FlowGameRun): string {
  const lines = [`# Flow game: ${run.title}`, "", subtitle(run)];
  const body = rounds(run);
  if (body.length > 0) lines.push("", "## Rounds", "", ...body);
  const takeaway = runTakeaway(run);
  if (takeaway) lines.push("", "## What changed", "", takeaway);
  if (run.debrief?.length) {
    lines.push("", "## Debrief", "", ...run.debrief.map((l) => `- ${l.text}`));
  }
  const credit = GAME_CREDIT[run.game];
  if (credit) lines.push("", `_${credit.text}${credit.url ? ` (${credit.url})` : ""}_`);
  return `${lines.join("\n")}\n`;
}
