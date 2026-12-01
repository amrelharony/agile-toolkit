/**
 * A Flow Games run as Markdown: its title, the game and its players, the
 * rounds as a table (columns by game), what changed, the debrief lines and
 * the game's credit line when the owner cleared one. Pure.
 */

import { fmt } from "@/lib/charts/chart-text";
import { dotRuleText } from "./dots";
import { FLOW_GAME_CARDS, FLOW_GAME_NAMES, GAME_CREDIT } from "./games";
import { pennyResults } from "./penny";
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
        ...table(
          [
            "Batch size",
            "First coins out (s)",
            "All done (s)",
            "Yours: first coins out (s)",
            "Yours: all done (s)",
          ],
          results.map((r) => [
            r.batch,
            r.firstOutSeconds,
            r.allDoneSeconds,
            r.real?.firstOutSeconds,
            r.real?.allDoneSeconds,
          ])
        ),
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
        ["Round", "Estimate", "Passed", "Dropped", "What we changed"],
        run.play.rounds.map((r) => [r.n, r.estimate, r.actual, r.dropped, r.change])
      );
    default:
      return [];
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
