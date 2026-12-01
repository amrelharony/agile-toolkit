"use client";

import { FolderOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FLOW_GAME_CARDS, FLOW_GAME_NAMES } from "@/lib/flow-games/games";
import { roundCount } from "@/lib/flow-games/model";
import type { FlowGameRun } from "@/lib/flow-games/state";
import { isExampleId } from "@/lib/utils/example-id";

const short = (t: string, max = 50) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** "Penny game · 4 stations · 2 rounds · 1 Dec 2026" */
export function runLine(run: FlowGameRun): string {
  const word = FLOW_GAME_CARDS[run.game].playerWord;
  const n = run.players.length;
  const rounds = roundCount(run);
  const d = new Date(run.createdAt);
  return [
    FLOW_GAME_NAMES[run.game],
    word && n > 0 ? `${n} ${n === 1 ? word : `${word}s`}` : "",
    run.game === "penny" && run.play.simulated && rounds === 0
      ? "simulated"
      : `${rounds} ${rounds === 1 ? "round" : "rounds"}`,
    Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
  ]
    .filter(Boolean)
    .join(" · ");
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
              className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words text-sm font-medium text-text">
                  {run.title}
                  {run.finishedAt && (
                    <span className="ml-2 text-xs font-normal text-success">Finished</span>
                  )}
                  {isExampleId(run.id) && (
                    <span className="ml-2 text-xs font-normal text-info">Example</span>
                  )}
                  {open && <span className="ml-2 text-xs font-normal text-sub">Showing</span>}
                </p>
                <p className="text-xs text-sub">{runLine(run)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Open “${short(run.title)}”`}
                  aria-current={open ? "true" : undefined}
                  data-open-run=""
                  onClick={() => onOpen(run)}
                >
                  <FolderOpen aria-hidden="true" />
                  Open
                </Button>
                {!isExampleId(run.id) && (
                  <IconButton
                    label={`Delete “${short(run.title)}”`}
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
