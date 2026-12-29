"use client";

import { FolderOpen, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FLOW_GAME_CARDS, FLOW_GAME_NAMES } from "@/lib/flow-games/games";
import { roundCount } from "@/lib/flow-games/model";
import type { FlowGameRun } from "@/lib/flow-games/state";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { GAME_ART } from "./pictures";

const short = (t: string, max = 50) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** "Penny game · 4 stations · 2 rounds · 1 Dec 2026"; a debt dice game counts sprints. */
export function runLine(run: FlowGameRun): string {
  const word = FLOW_GAME_CARDS[run.game].playerWord;
  const n = run.players.length;
  const rounds = roundCount(run);
  // Debt dice is played in sprints everywhere else on the page, so here too.
  const unit = run.game === "dice-of-debt" ? "sprint" : "round";
  const d = new Date(run.createdAt);
  return [
    FLOW_GAME_NAMES[run.game],
    word && n > 0 ? `${n} ${n === 1 ? word : `${word}s`}` : "",
    run.game === "penny" && run.play.simulated && rounds === 0
      ? "simulated"
      : `${rounds} ${rounds === 1 ? unit : `${unit}s`}`,
    Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * What each row's Open and Delete are named after: the title in quotes,
 * cut at 50 characters. Where that repeats (a game played again, typed
 * twice, or two long titles that begin alike), the row's own line follows
 * it, and where even that repeats, a number in the list's order, so every
 * button's name is unique.
 */
export function savedGameNames(runs: readonly FlowGameRun[]): Map<string, string> {
  const named = (list: readonly { id: string; name: string }[]) => {
    const seen = new Map<string, number>();
    for (const { name } of list) seen.set(name, (seen.get(name) ?? 0) + 1);
    return seen;
  };
  let rows = runs.map((run) => ({ id: run.id, name: `“${short(run.title)}”` }));
  let counts = named(rows);
  rows = rows.map((row, i) =>
    (counts.get(row.name) ?? 0) > 1 ? { ...row, name: `${row.name}, ${runLine(runs[i])}` } : row
  );
  counts = named(rows);
  const nth = new Map<string, number>();
  return new Map(
    rows.map((row) => {
      if ((counts.get(row.name) ?? 0) <= 1) return [row.id, row.name];
      const k = (nth.get(row.name) ?? 0) + 1;
      nth.set(row.name, k);
      return [row.id, `${row.name} (${k})`];
    })
  );
}

/**
 * The games saved here, newest first: each opens, and the team's own can
 * be deleted with Undo (Clear example removes the examples).
 */
export function SavedGames({
  runs,
  openId,
  onOpen,
  onDelete,
}: {
  runs: readonly FlowGameRun[];
  openId: string | null;
  onOpen: (run: FlowGameRun) => void;
  onDelete: (run: FlowGameRun) => void;
}) {
  const names = savedGameNames(runs);
  return (
    <section aria-labelledby="fg-saved" className="space-y-2">
      <h2 id="fg-saved" className="font-display text-base text-text">
        Saved games
      </h2>
      <ul className="space-y-2">
        {runs.map((run) => {
          const open = run.id === openId;
          return (
            <li
              key={run.id}
              data-run-row={run.id}
              className={cn(
                "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2",
                open ? "ink-box" : "rounded-lg border border-border bg-card"
              )}
            >
              <InkArt drawing={GAME_ART[run.game]} still rich className="h-11 w-11 shrink-0" />
              <div className="min-w-0 flex-1 basis-44 sm:basis-56">
                <p className="flex flex-wrap items-baseline gap-x-2 break-words text-sm font-medium text-text">
                  {run.title}
                  {/* Each badge moves to the next line whole, never split mid-word. */}
                  {run.finishedAt && (
                    <span className="inline-block whitespace-nowrap text-xs font-normal text-success">
                      Finished
                    </span>
                  )}
                  {/* The example's title already says "(example)". */}
                  {isExampleId(run.id) && !/\(example\)$/i.test(run.title.trim()) && (
                    <span className="inline-block whitespace-nowrap text-xs font-normal text-info">
                      Example
                    </span>
                  )}
                  {open && (
                    <span className="inline-block whitespace-nowrap text-xs font-normal text-sub">
                      Showing
                    </span>
                  )}
                </p>
                <p className="text-xs text-sub">{runLine(run)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Open ${names.get(run.id)}`}
                  aria-current={open ? "true" : undefined}
                  data-open-run=""
                  onClick={() => onOpen(run)}
                >
                  <FolderOpen aria-hidden="true" />
                  Open
                </Button>
                {!isExampleId(run.id) && (
                  <IconButton
                    label={`Delete ${names.get(run.id)}`}
                    icon={<Trash2 aria-hidden="true" />}
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(run)}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
