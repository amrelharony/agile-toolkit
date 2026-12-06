"use client";

/**
 * The live room's kind-aware pieces, for the host's and the participant's
 * side alike: the answer form, the revealed results, a closed round's
 * results, its Markdown, and whether it has anything a tool could keep.
 * Each picks the scale, pair, allocation, choice, rank or number component
 * by the round's kind, so `HostVoteRoom` and `VoteJoinRoom` stay one flow
 * for every kind.
 *
 * A pair round is drawn by its layout (`pair-layout.ts`, read from the
 * sheet id): Kano's two questions per item, or, for Quick Vote's sheets
 * (`qv:xy`, `qv:pin:<picture>`), one spot on a grid per item
 * (`pair-grid-answer-form.tsx`, `pair-grid-results.tsx`). The grid views
 * and their pictures load on first use, so a page that never runs one
 * doesn't download them.
 */

import dynamic from "next/dynamic";
import { voteRoundMarkdown } from "@/lib/realtime/vote-room/aggregate";
import { allocationRoundMarkdown } from "@/lib/realtime/vote-room/allocation";
import { choiceRoundMarkdown } from "@/lib/realtime/vote-room/choice";
import { numberRoundMarkdown, numberSheetOf } from "@/lib/realtime/vote-room/number";
import { pairRoundMarkdown, type PairSheet } from "@/lib/realtime/vote-room/pair";
import { pairLayoutOf } from "@/lib/realtime/vote-room/pair-layout";
import { pairGridMarkdown } from "@/lib/quick-vote/grid";
import { VOTE_LIMITS, type VoteRoundKind } from "@/lib/realtime/vote-room/protocol";
import { pinnedOnLine } from "@/lib/quick-vote/backdrop-ids";
import { rankRoundMarkdown } from "@/lib/realtime/vote-room/rank";
import {
  isAllocationResult,
  isChoiceResult,
  isNumberResult,
  isPairResult,
  isRankResult,
  specTitle,
  type RoundDraft,
  type RoundResult,
} from "@/lib/realtime/vote-room/kinds";
import type { VoteRoom, VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { AllocationAnswerForm } from "./allocation-answer-form";
import { AllocationResults } from "./allocation-results";
import { ChoiceAnswerForm } from "./choice-answer-form";
import { ChoiceResults } from "./choice-results";
import { NumberAnswerForm } from "./number-answer-form";
import { NumberResults } from "./number-results";
import { PairAnswerForm } from "./pair-answer-form";
import { PairResults, type PairResultsProps } from "./pair-results";
import { RankAnswerForm } from "./rank-answer-form";
import { RankResults } from "./rank-results";
import type { PairGridAnswerFormProps } from "./pair-grid-answer-form";
import type { PairGridBoardProps } from "./pair-grid-board";
import type { PairGridResultsProps } from "./pair-grid-results";
import { VoteAnswerForm } from "./vote-answer-form";
import { VoteResults } from "./vote-results";

const loadingGrid = () => <p className="text-sm text-sub">Loading the grid…</p>;

/** A grid round's answer form: loads the first time a grid round asks. */
const PairGridAnswerForm = dynamic<PairGridAnswerFormProps>(
  () => import("./pair-grid-answer-form").then((m) => m.PairGridAnswerForm),
  { ssr: false, loading: loadingGrid }
);

/** A grid round's results: load the first time a grid round shows them. */
const PairGridResults = dynamic<PairGridResultsProps>(
  () => import("./pair-grid-results").then((m) => m.PairGridResults),
  { ssr: false, loading: loadingGrid }
);

/** A picture with its grid: loads the first time a pin round shows it. */
const PairGridBoard = dynamic<PairGridBoardProps>(
  () => import("./pair-grid-board").then((m) => m.PairGridBoard),
  { ssr: false, loading: () => null }
);

/** Whether a pair sheet is drawn as a grid (Quick Vote's) rather than as two questions. */
function onGrid(sheet: Pick<PairSheet, "id">): boolean {
  return pairLayoutOf(sheet).kind !== "questions";
}

/**
 * A pair round's results as its layout draws them: Kano's answer pairs, or
 * Quick Vote's grid. For a view that shows a pair round's results itself
 * (the kit's count entry), so it draws them as the live room does.
 */
export function PairRoundResults(props: PairResultsProps) {
  return onGrid(props.sheet) ? <PairGridResults {...props} /> : <PairResults {...props} />;
}

/**
 * What the room looks at while it answers, beside the live count: a pin
 * round's picture with its grid (the host's own picture on the host's
 * screen only), or nothing for any other round. For the host's big screen.
 */
export function RoundBoard({ room }: { room: VoteRoom }) {
  const spec = room.spec;
  if (!spec || spec.kind !== "pair") return null;
  const layout = pairLayoutOf(spec.sheet);
  if (layout.kind !== "picture") return null;
  return <PairGridBoard backdrop={layout.backdrop} points={spec.sheet.answers.length} />;
}

/**
 * An allocation round's second threshold, said to the host before Reveal
 * (the panel and the open room): Reveal closes the round, so revealing at 3
 * or 4 answers loses who backed what, and the spread, for good.
 */
export function spreadNote(spreadNeed: number): string {
  return `Who gave each item something, and how the amounts were spread, show only from ${spreadNeed} answers, and Reveal closes the round: wait for ${spreadNeed} if you want them.`;
}

/**
 * The second threshold of a round of `kind`, said to the host before
 * Reveal, or null for a kind without one. Dot rounds show who put a dot
 * where, and number rounds their spread, only from `spreadNeed` answers.
 */
export function kindSpreadNote(
  kind: VoteRoundKind | null,
  spreadNeed: number,
  dots = false
): string | null {
  if (kind === "allocation") return spreadNote(spreadNeed);
  if (kind === "choice" && dots) {
    return `How many people put a dot on each option shows only from ${spreadNeed} answers, and Reveal closes the round: wait for ${spreadNeed} if you want it.`;
  }
  if (kind === "number") {
    return `The lowest, the highest and the spread show only from ${spreadNeed} answers, and Reveal closes the round: wait for ${spreadNeed} if you want them.`;
  }
  return null;
}

/** The round's second threshold note for the room's current round, or null. */
export function roomSpreadNote(room: VoteRoom): string | null {
  const need = Math.max(room.minN, VOTE_LIMITS.minNSpread);
  if (room.ballots >= need) return null;
  const dots = room.spec?.kind === "choice" && room.spec.sheet.mode === "dots";
  return kindSpreadNote(room.kind, need, dots);
}

/** The open round's title, whatever its kind; null before the first state. */
export function roomTitle(room: VoteRoom): string | null {
  return room.spec ? specTitle(room.spec) : null;
}

/** Whether the room knows what this round asks (the host's first state has arrived). */
export function roomHasRound(room: VoteRoom): boolean {
  return room.spec !== null;
}

/** The revealed round's result, whatever its kind. */
export function roomResult(room: VoteRoom): RoundResult | null {
  return room.roundResult;
}

/**
 * Whether a closed round has totals a tool could keep: a scale or pair
 * round with every question or item withheld has none (each tool refuses
 * such a round); the other kinds always show their totals.
 */
export function resultKeepable(r: RoundResult | null): boolean {
  if (!r) return false;
  if (isPairResult(r)) return r.items.some((x) => x.joint !== null);
  if ("kind" in r) return true;
  return r.questions.some((q) => q.distribution !== null);
}

/** The round as Markdown, by its kind (a grid round's tables as its grid shows them). */
export function roundMarkdown(r: RoundResult): string {
  if (isAllocationResult(r)) return allocationRoundMarkdown(r);
  if (isPairResult(r)) {
    const layout = pairLayoutOf({ id: r.sheetId });
    if (layout.kind === "grid") return pairGridMarkdown(r, "grid");
    if (layout.kind === "picture") {
      const picture = pinnedOnLine(layout.backdrop);
      return pairGridMarkdown(r, "picture", picture ? { picture } : {});
    }
    return pairRoundMarkdown(r);
  }
  if (isChoiceResult(r)) return choiceRoundMarkdown(r);
  if (isRankResult(r)) return rankRoundMarkdown(r);
  if (isNumberResult(r)) return numberRoundMarkdown(r);
  return voteRoundMarkdown(r);
}

/** The open round's form, by its kind. Callers key it by round id. */
export function RoundAnswerForm({
  room,
  onSubmit,
  submitLabel,
}: {
  room: VoteRoom;
  onSubmit: (draft: RoundDraft) => Promise<VoteSubmitResult>;
  submitLabel?: string;
}) {
  const spec = room.spec;
  if (!spec) return null;
  switch (spec.kind) {
    case "allocation":
      return (
        <AllocationAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />
      );
    case "pair":
      return onGrid(spec.sheet) ? (
        <PairGridAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />
      ) : (
        <PairAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />
      );
    case "scale":
      return (
        <VoteAnswerForm
          questionnaire={spec.questionnaire}
          onSubmit={onSubmit}
          submitLabel={submitLabel}
        />
      );
    case "choice":
      return <ChoiceAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />;
    case "rank":
      return <RankAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />;
    case "number":
      return <NumberAnswerForm sheet={spec.sheet} onSubmit={onSubmit} submitLabel={submitLabel} />;
  }
}

/** The revealed round's results, by its kind; null while nothing is revealed. */
export function LiveRoundResults({
  room,
  focusHeading = false,
}: {
  room: VoteRoom;
  focusHeading?: boolean;
}) {
  const spec = room.spec;
  const revealed = room.revealedRound;
  if (!spec || !revealed) return null;
  if (spec.kind === "allocation" && revealed.kind === "allocation") {
    return (
      <AllocationResults
        sheet={spec.sheet}
        revealed={revealed.rows}
        minN={room.minN}
        ballots={room.ballots}
        focusHeading={focusHeading}
      />
    );
  }
  if (spec.kind === "pair" && revealed.kind === "pair") {
    return (
      <PairRoundResults
        sheet={spec.sheet}
        revealed={revealed.rows}
        minN={room.minN}
        ballots={room.ballots}
        focusHeading={focusHeading}
      />
    );
  }
  if (spec.kind === "scale" && revealed.kind === "scale") {
    return (
      <VoteResults
        questionnaire={spec.questionnaire}
        revealed={revealed.rows}
        minN={room.minN}
        ballots={room.ballots}
        focusHeading={focusHeading}
      />
    );
  }
  if (spec.kind === "choice" && revealed.kind === "choice") {
    return (
      <ChoiceResults
        sheet={spec.sheet}
        revealed={revealed.rows}
        minN={room.minN}
        ballots={room.ballots}
        focusHeading={focusHeading}
      />
    );
  }
  if (spec.kind === "rank" && revealed.kind === "rank") {
    return (
      <RankResults
        sheet={spec.sheet}
        revealed={revealed.rows}
        ballots={room.ballots}
        focusHeading={focusHeading}
      />
    );
  }
  if (spec.kind === "number" && revealed.kind === "number") {
    return (
      <NumberResults
        sheet={spec.sheet}
        revealed={revealed.value}
        minN={room.minN}
        focusHeading={focusHeading}
      />
    );
  }
  return null;
}

/** A closed round's results from its saved result alone (the room may be gone). */
export function SavedRoundResults({ result }: { result: RoundResult }) {
  if (isAllocationResult(result)) {
    return (
      <AllocationResults
        sheet={{
          id: result.sheetId,
          title: result.title,
          budget: result.budget,
          unit: result.unit,
          spendAll: result.spendAll,
          items: result.items.map((x) =>
            x.cap === undefined
              ? { id: x.id, text: x.text }
              : { id: x.id, text: x.text, cap: x.cap }
          ),
        }}
        revealed={result.items.map((x) => ({ total: x.total, backers: x.backers, bands: x.bands }))}
        minN={result.minN}
        ballots={result.ballots}
        spreadKnown={result.spreadKnown}
      />
    );
  }
  if (isPairResult(result)) {
    return (
      <PairRoundResults
        sheet={{
          id: result.sheetId,
          title: result.title,
          prompts: result.prompts,
          answers: result.answers,
          items: result.items.map((x) => ({ id: x.id, text: x.text })),
        }}
        revealed={result.items.map((x) => ({ responses: x.responses, joint: x.joint }))}
        minN={result.minN}
        ballots={result.ballots}
      />
    );
  }
  if (isChoiceResult(result)) {
    return (
      <ChoiceResults
        sheet={{
          id: result.sheetId,
          title: result.title,
          mode: result.mode,
          limit: result.limit,
          options: result.options.map((x) => ({ id: x.id, text: x.text })),
        }}
        revealed={result.options.map((x) => ({ total: x.total, backers: x.backers }))}
        minN={result.minN}
        ballots={result.ballots}
      />
    );
  }
  if (isRankResult(result)) {
    return (
      <RankResults
        sheet={{
          id: result.sheetId,
          title: result.title,
          options: result.options.map((x) => ({ id: x.id, text: x.text })),
        }}
        revealed={result.options.map((x) => ({ points: x.points }))}
        ballots={result.ballots}
      />
    );
  }
  if (isNumberResult(result)) {
    return (
      <NumberResults
        sheet={numberSheetOf(result)}
        revealed={{ count: result.ballots, median: result.median, spread: result.spread }}
        minN={result.minN}
      />
    );
  }
  return (
    <VoteResults
      questionnaire={{
        id: result.questionnaireId,
        title: result.title,
        scale: result.scale,
        questions: result.questions.map((q) => ({ id: q.id, text: q.text })),
      }}
      revealed={result.questions.map((q) => ({
        responses: q.responses,
        distribution: q.distribution,
      }))}
      minN={result.minN}
      ballots={result.ballots}
    />
  );
}
