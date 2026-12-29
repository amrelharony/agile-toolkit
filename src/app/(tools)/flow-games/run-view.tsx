"use client";

import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { Flag, RotateCcw, X } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { AmrBeside } from "@/components/shared/amr-still";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { Button } from "@/components/ui/button";
import { FLOW_GAME_CARDS } from "@/lib/flow-games/games";
import { debriefInputFor, hasRound } from "@/lib/flow-games/model";
import type { FlowGameRun } from "@/lib/flow-games/state";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { isExampleId } from "@/lib/utils/example-id";
import type { BallActions } from "./ball-view";
import type { DebriefActions } from "./debrief-panel";
import type { DebtActions } from "./debt-view";
import type { DotsActions } from "./dots-view";
import type { FbActions } from "./featureban-view";
import { LineUp } from "./line-up";
import type { PennyActions } from "./penny-view";
import { GAME_ART } from "./pictures";
import { runLine } from "./saved-games";

// Each game's view, and the debrief with its AI kit and Send to menu, load
// on first use: a page that never opens a game never downloads them.
const loading = () => <WorkspaceLoading>Loading the game…</WorkspaceLoading>;
const PennyView = dynamic(
  part(() => import("./penny-view").then((m) => m.PennyView)),
  { loading }
);
const DotsView = dynamic(
  part(() => import("./dots-view").then((m) => m.DotsView)),
  { loading }
);
const FeaturebanView = dynamic(
  part(() => import("./featureban-view").then((m) => m.FeaturebanView)),
  {
    loading,
  }
);
const DebtView = dynamic(
  part(() => import("./debt-view").then((m) => m.DebtView)),
  { loading }
);
const BallView = dynamic(
  part(() => import("./ball-view").then((m) => m.BallView)),
  { loading }
);
const DebriefPanel = dynamic(part(() => import("./debrief-panel").then((m) => m.DebriefPanel)));

export interface RunActions {
  penny: PennyActions;
  dots: DotsActions;
  featureban: FbActions;
  debt: DebtActions;
  ball: BallActions;
  debrief: DebriefActions;
  finish: () => void;
  playAgain: () => void;
  close: () => void;
}

/**
 * One game: its title, what it is and who plays, then the game itself,
 * Finish game once it has a round (Play again once it's finished), and the
 * debrief. An example or finished game is read-only, its debrief aside.
 */
export function RunView({ run, actions }: { run: FlowGameRun; actions: RunActions }) {
  const example = isExampleId(run.id);
  const readOnly = example || Boolean(run.finishedAt);
  const word = FLOW_GAME_CARDS[run.game].playerWord;
  const played = hasRound(run);

  return (
    <section aria-labelledby="fg-run-title" className="space-y-4">
      <div className="flex flex-wrap items-start gap-2 rounded-lg border border-border bg-card p-4">
        <InkArt
          drawing={GAME_ART[run.game]}
          still
          rich
          className="mr-1 h-14 w-14 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]"
        />
        <div className="min-w-0 flex-1 basis-44 sm:basis-64">
          <h2
            id="fg-run-title"
            tabIndex={-1}
            data-run-heading=""
            className="break-words font-display text-lg text-text focus:outline-none"
          >
            {run.title}
          </h2>
          {/* Clear of the title's focus ring, which high contrast always draws. */}
          <p className="mt-1.5 text-xs text-sub">{runLine(run)}</p>
          {word && run.players.length > 0 && (
            <p className="mt-1 break-words text-sm text-text">
              {word.charAt(0).toUpperCase()}
              {word.slice(1)}s: {run.players.join(", ")}
            </p>
          )}
          <LineUp run={run} className="mt-2" />
          {run.finishedAt && !example && (
            <AmrBeside picture={AMR_WELL_PLAYED} className="mt-2">
              <p className="text-sm text-sub">Finished. Only the debrief changes now.</p>
            </AmrBeside>
          )}
          {example && (
            <p className="mt-1 text-sm text-sub">
              Example games are read-only. Start a game of your own to play.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && played && (
            <Button type="button" onClick={actions.finish}>
              <Flag aria-hidden="true" />
              Finish game
            </Button>
          )}
          {run.finishedAt && !example && (
            <Button type="button" variant="outline" onClick={actions.playAgain}>
              <RotateCcw aria-hidden="true" />
              Play again
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={actions.close}>
            <X aria-hidden="true" />
            Close game
          </Button>
        </div>
      </div>

      {run.game === "penny" && <PennyView run={run} readOnly={readOnly} actions={actions.penny} />}
      {run.game === "dots" && <DotsView run={run} readOnly={readOnly} actions={actions.dots} />}
      {run.game === "ball-point" && (
        <BallView run={run} readOnly={readOnly} actions={actions.ball} />
      )}
      {run.game === "featureban" && (
        <FeaturebanView run={run} readOnly={readOnly} actions={actions.featureban} />
      )}
      {run.game === "dice-of-debt" && (
        <DebtView run={run} readOnly={readOnly} actions={actions.debt} />
      )}

      {(played || (run.debrief?.length ?? 0) > 0) && (
        <DebriefPanel run={run} input={debriefInputFor(run)} actions={actions.debrief} />
      )}
    </section>
  );
}
