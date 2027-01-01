"use client";

/**
 * A tool's entry point for an anonymous round (Health Check, Psych Safety,
 * Mood Tracker; Kano; Buy-a-Feature, the $100 Test):
 *
 *   <VoteRoundPanel tool="health-check" toolName="Health Check"
 *     questionnaire={q} minN={MIN_SAMPLE.anonymous} onSave={saveRound} />
 *   <VoteRoundPanel tool="kano-model" toolName="Kano survey"
 *     sheet={pairSheet} onSave={savePairRound} />
 *   <VoteRoundPanel tool="hundred-dollar-test" toolName="$100 Test"
 *     sheet={allocationSheet} onSave={saveAllocationRound} />
 *
 * The props are a union on the round's kind: `kind`, or the tool's usual
 * kind when unset (the only one for the six tools from before); a kind
 * that isn't the tool's usual one must be named (Quick Vote's pair,
 * choice, rank and number rounds). A scale
 * round gives a `questionnaire` and gets a `VoteRoundResult`, a pair round
 * a `PairSheet` and a `PairRoundResult`, an allocation round an
 * `AllocationSheet` and an `AllocationRoundResult`. Choice, rank and number
 * rounds (Quick Vote) name their `kind` and give a `ChoiceSheet`,
 * `RankSheet` or `NumberSheet`; they run live only (no count entry: the
 * tool may pass its own `oneScreen` way instead).
 *
 * With live rooms available, the panel offers the two named ways to run
 * the round (components/collab/run-modes). "Everyone on their own device":
 * "Run a live round" asks for a name and consent, then mounts
 * `HostVoteRoom`; no key or channel exists before that, and its code (the
 * room's timer, reactions, QR and big screen) loads only then, with
 * next/dynamic, so a tool page that never opens a room doesn't download it.
 * "One screen":
 * "Enter counts" shows the kind's count entry (`FacilitatorTally`,
 * `FacilitatorPair`, `FacilitatorAllocation`): counted hands or paper, same
 * totals, same minN rule, same `onSave`. When live rooms are off, the count
 * entry is the only option and shows on its own, with a one-line reason.
 * With `paperOnly` a scale round is counted from paper slips, never hands,
 * for a round where nobody's answer may be seen (Quick Vote's safety check).
 * A scale round may add its own one-screen way beside count entry
 * (`alsoOneScreen`), and may be asked only once (`askOnce`: no New round
 * after the reveal, no "Start over").
 *
 * Live rounds run for every host, the owner included (see
 * `vote-room/protocol.ts`); squad guests count by hand, and so does a
 * questionnaire or sheet the protocol can't carry (with the reason, before
 * any consent). An allocation sheet that can't even be counted by hand
 * (`allocationCountProblem`: a budget under 10, say) gets its reason and no
 * count entry. A tool can hold the round back with `blockedReason` (say,
 * Buy-a-Feature before its budgets are set): the reason shows instead of
 * the buttons. The panel writes nothing itself: `onSave` gets an
 * aggregates-only result when the host presses Save round. If it returns an
 * undo function, the kit shows "Saved the round" with Undo, and Undo makes
 * Save round available again; otherwise the tool says it saved. If it
 * returns false, it stored nothing (e.g. every question was withheld) and
 * says why itself: the kit shows nothing saved and keeps Save round.
 *
 * A tool that runs several kinds (Quick Vote) may change `kind`, `sheet`
 * and `onSave` while a room is open. A revealed round is still saved, and
 * previewed, with the `onSave` and `renderResults` the tool gave for that
 * round's own kind; New round runs the kind and sheet the tool gives now,
 * or, while the new kind has nothing to ask yet, the last kind and sheet
 * that went together.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Calculator, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signalGamification } from "@/lib/gamification/signal";
import { VisitorRoomConsent } from "@/components/collab/visitor-room-consent";
import { LiveRoomLimits, RunModeChoice, type RunModeOption } from "@/components/collab/run-modes";
import { liveOnlyReason } from "@/components/collab/live-room-reasons";
import { part } from "@/components/shared/page-part";
import {
  clearVisitorIdentity,
  newVisitorRoomCode,
  saveVisitorIdentity,
} from "@/lib/realtime/visitor-rooms";
import {
  VOTE_LIMITS,
  defaultRoundKind,
  questionnaireProblem,
  type AllocationRoomTool,
  type ChoiceRoomTool,
  type NumberRoomTool,
  type PairRoomTool,
  type Questionnaire,
  type RankRoomTool,
  type ScaleRoomTool,
  type VOTE_ROUND_KINDS,
  type VoteRoomTool,
  type VoteRoundKind,
} from "@/lib/realtime/vote-room/protocol";
import type { ChoiceRoundResult, ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import type { NumberRoundResult, NumberSheet } from "@/lib/realtime/vote-room/number";
import type { RankRoundResult, RankSheet } from "@/lib/realtime/vote-room/rank";
import { effectiveMinN, type VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import {
  allocationCountProblem,
  sheetProblem,
  type AllocationRoundResult,
  type AllocationSheet,
} from "@/lib/realtime/vote-room/allocation";
import {
  pairSheetProblem,
  type PairRoundResult,
  type PairSheet,
} from "@/lib/realtime/vote-room/pair";
import {
  resultKind,
  wireSpec,
  type RoundInput,
  type RoundResult,
} from "@/lib/realtime/vote-room/kinds";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import {
  useVoteRoomsAvailable,
  type VoteRoomsAvailability,
} from "@/lib/realtime/vote-room/use-vote-room";
import { toast } from "@/lib/utils/toast";
import { FacilitatorAllocation } from "./facilitator-allocation";
import { FacilitatorPair } from "./facilitator-pair";
import { FacilitatorTally } from "./facilitator-tally";
import type { EndLiveRoomRef, HostVoteSession } from "./host-vote-room";
import { kindSpreadNote } from "./round-views";
import type {
  SaveAllocationRound,
  SaveChoiceRound,
  SaveNumberRound,
  SavePairRound,
  SaveRankRound,
  SaveRound,
  SaveVoteRound,
} from "./save-round";

/** The live room loads once the host has agreed to open one (see above). */
const HostVoteRoom = dynamic(
  part(() => import("./host-vote-room").then((m) => m.HostVoteRoom)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Preparing the round…</p>,
  }
);

interface VoteRoundPanelBase {
  /** Shown in the consent title, e.g. "Health Check". */
  toolName: string;
  /**
   * Answers needed to show results. Never below the tool's floor
   * (`voteMinNFloor`: 5 for Psych Safety, 3 otherwise), which is also the default.
   */
  minN?: number;
  /**
   * Why the tool can't run a round right now, in one sentence (e.g. "Set
   * the players and their budget first."). Shown instead of the round's
   * buttons; null or absent when it can. A live room already open stays.
   */
  blockedReason?: string | null;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
  /**
   * Choice, rank and number rounds: the tool's own "One screen" way (they
   * have no count entry). Without it, the panel offers the live round on
   * its own.
   */
  oneScreen?: RunModeOption;
  /**
   * Told when this panel starts hosting a live room, with the answers that
   * room shows results from (fixed for its life, whatever `minN` does
   * later), and told null when the host closes it. A tool that changes its
   * round while a room is open (Quick Vote) uses it to keep a stricter
   * round out of a room that would show results sooner. `unsaved`: revealed
   * results the host hasn't saved, told again whenever it changes (also
   * after the room has ended, until the host closes it), so the tool can
   * ask before taking the room or its results away.
   *
   * So one room can bring several non-null calls (opened, results shown,
   * saved): only the first after null is the room opening. A tool that
   * does something once per room (logs that a round started, snapshots its
   * subject) keeps whether it was already open and acts only on that one.
   */
  onLiveChange?: (room: LiveVoteRoom | null) => void;
  /**
   * Told true once the room this panel hosts has ended (End room, 30
   * minutes idle, its time limit, or live rooms turned unavailable) while
   * its ended panel still shows, and false when the host closes that panel
   * or the panel goes. `onLiveChange` keeps reporting the room until Close,
   * so results not saved can still be asked about; a tool goes by this to
   * stop saying the round is still open, or that leaving ends it.
   */
  onRoomEndedChange?: (ended: boolean) => void;
  /**
   * Set while a live room this panel hosts is open to a function that ends
   * it for every phone and resolves once the end has gone out: for a tool
   * about to take the room away (`HostVoteRoomProps.endRoomRef`).
   */
  endRoomRef?: EndLiveRoomRef;
  /**
   * Scale rounds: counted from paper slips only, never a show of hands,
   * where nobody's answer may be seen even in the room (Quick Vote's
   * safety check). Changes only what the count entry and the reasons
   * around it say; the other kinds' count entries already ask for paper.
   */
  paperOnly?: boolean;
  /** Keep unsaved paper counts separate when the facilitator switches teams. */
  tallyDraftKey?: string;
}

/** See `onLiveChange`: the open room's minN and whether its results are unsaved. */
export interface LiveVoteRoom {
  minN: number;
  /** Revealed results not saved yet. */
  unsaved: boolean;
}

/**
 * `tool` and `kind`: the kind may be left out only where it is the tool's
 * usual one (its first in `VOTE_ROUND_KINDS`), so Quick Vote names every
 * kind but scale.
 */
type ToolAndKind<T extends VoteRoomTool, K extends VoteRoundKind> = T extends unknown
  ? (typeof VOTE_ROUND_KINDS)[T][0] extends K
    ? { tool: T; kind?: K }
    : { tool: T; kind: K }
  : never;

/** Health Check, Psych Safety, Mood Tracker (and Quick Vote): questions on one scale. */
export type ScaleVoteRoundPanelProps = VoteRoundPanelBase &
  ToolAndKind<ScaleRoomTool, "scale"> & {
    /** Null while the tool has nothing to ask (e.g. no dimensions yet). */
    questionnaire: Questionnaire | null;
    /**
     * The host pressed Save round: totals only, once per round. Return an
     * undo function to get the kit's "Saved the round" toast with Undo, or
     * false when nothing was stored, so Save round stays available.
     */
    onSave: SaveVoteRound;
    /** Shown under the results, before Save round. */
    renderResults?: (result: VoteRoundResult) => ReactNode;
    /**
     * Another "One screen" way beside count entry (an assessment's "pass
     * one device around"): its description joins the One screen card under
     * count entry's and its action sits in the same wrapping row; when
     * live rooms are off, or the questions can't be shared, both sit above
     * the count entry.
     */
    alsoOneScreen?: RunModeOption;
    /**
     * The round may be asked only once (a sensitive questionnaire): once
     * its results are revealed there is no New round, and never "Start
     * over with a new round", so nobody's answers can be singled out by
     * asking the same people twice. Count entry is unchanged.
     */
    askOnce?: boolean;
  };

/**
 * Kano (and Quick Vote's 2×2 polls): the same two questions about each
 * item, kept as joint counts. Quick Vote must name the kind.
 */
export type PairVoteRoundPanelProps = VoteRoundPanelBase &
  ToolAndKind<PairRoomTool, "pair"> & {
    /** Null while the tool has nothing to ask (no features yet). */
    sheet: PairSheet | null;
    /** As for scale rounds, with the pair round's joint totals. */
    onSave: SavePairRound;
    /** Shown under the results, before Save round (Kano: each feature's category). */
    renderResults?: (result: PairRoundResult) => ReactNode;
  };

/** Buy-a-Feature, the $100 Test: a budget split across items, kept as per-item totals. */
export type AllocationVoteRoundPanelProps = VoteRoundPanelBase &
  ToolAndKind<AllocationRoomTool, "allocation"> & {
    /** Null while the tool has nothing to split (fewer than two items, say). */
    sheet: AllocationSheet | null;
    /** As for scale rounds, with the allocation round's totals. */
    onSave: SaveAllocationRound;
    /** Shown under the results, before Save round (Buy-a-Feature: what gets funded). */
    renderResults?: (result: AllocationRoundResult) => ReactNode;
  };

/** Quick Vote's polls, multi-picks and dot voting: per-option totals. */
export interface ChoiceVoteRoundPanelProps extends VoteRoundPanelBase {
  tool: ChoiceRoomTool;
  kind: "choice";
  /** Null while the tool has nothing to ask (fewer than two options, say). */
  sheet: ChoiceSheet | null;
  onSave: SaveChoiceRound;
  renderResults?: (result: ChoiceRoundResult) => ReactNode;
}

/** Quick Vote's ranking: Borda points per option. */
export interface RankVoteRoundPanelProps extends VoteRoundPanelBase {
  tool: RankRoomTool;
  kind: "rank";
  sheet: RankSheet | null;
  onSave: SaveRankRound;
  renderResults?: (result: RankRoundResult) => ReactNode;
}

/** Quick Vote's "guess the number" and confidence: one number, median and spread. */
export interface NumberVoteRoundPanelProps extends VoteRoundPanelBase {
  tool: NumberRoomTool;
  kind: "number";
  sheet: NumberSheet | null;
  onSave: SaveNumberRound;
  renderResults?: (result: NumberRoundResult) => ReactNode;
}

export type VoteRoundPanelProps =
  | ScaleVoteRoundPanelProps
  | PairVoteRoundPanelProps
  | AllocationVoteRoundPanelProps
  | ChoiceVoteRoundPanelProps
  | RankVoteRoundPanelProps
  | NumberVoteRoundPanelProps;

/** The panel's round kind: the one it names, else its tool's usual one. */
function panelKind(p: VoteRoundPanelProps): VoteRoundKind | null {
  return p.kind ?? defaultRoundKind(p.tool);
}

function isScalePanel(p: VoteRoundPanelProps): p is ScaleVoteRoundPanelProps {
  return panelKind(p) === "scale";
}

function isPairPanel(p: VoteRoundPanelProps): p is PairVoteRoundPanelProps {
  return panelKind(p) === "pair";
}

function isAllocationPanel(p: VoteRoundPanelProps): p is AllocationVoteRoundPanelProps {
  return panelKind(p) === "allocation";
}

/** Kinds with a count entry ("Enter counts"): the six tools' kinds from before. */
function hasCountEntry(kind: VoteRoundKind | null): boolean {
  return kind === "scale" || kind === "pair" || kind === "allocation";
}

/** What the tool asks now, whatever its kind (null: nothing yet). */
function roundOf(p: VoteRoundPanelProps): RoundInput | null {
  return isScalePanel(p) ? p.questionnaire : (p as { sheet: RoundInput | null }).sheet;
}

/** Why the round can't be shared live, before any consent; null when it can. */
function roundProblem(p: VoteRoundPanelProps, round: RoundInput): string | null {
  if (isPairPanel(p)) return pairSheetProblem(round as PairSheet);
  if (isAllocationPanel(p)) return sheetProblem(round as AllocationSheet);
  if (isScalePanel(p)) return questionnaireProblem(round as Questionnaire);
  const kind = panelKind(p);
  if (!kind) return "This tool doesn't run live rounds.";
  const checked = wireSpec(kind, round);
  return checked.ok ? null : checked.problem;
}

export { liveOnlyReason };

/** Why live rounds are off here, in one line (`paperOnly`: never a show of hands). */
export function unavailableReason(
  reason: VoteRoomsAvailability["reason"],
  paperOnly = false
): string | null {
  switch (reason) {
    case "flag-off":
      return paperOnly
        ? "Live rounds are off on this site, so collect paper slips, count them and enter the totals here."
        : "Live rounds are off on this site, so count hands or collect paper answers and enter the totals here.";
    case "no-realtime":
      return paperOnly
        ? "Live rounds need the realtime service, which isn't set up here. Collect paper slips, count them and enter the totals here."
        : "Live rounds need the realtime service, which isn't set up here. Enter the totals instead.";
    case "no-crypto":
      return paperOnly
        ? "This browser can't encrypt answers (it needs HTTPS and a current browser). Collect paper slips, count them and enter the totals here."
        : "This browser can't encrypt answers (it needs HTTPS and a current browser). Enter the totals instead.";
    case "guest":
      return paperOnly
        ? "Guests can't host live rounds. Collect paper slips, count them and enter the totals here."
        : "Guests can't host live rounds. Count hands or collect paper answers and enter the totals here.";
    default:
      return null;
  }
}

/**
 * The kind's count entry: the same totals, minN rule and save as a live
 * round. `ledIn`: the line above it already says how to collect the answers.
 */
function CountEntry({
  props,
  round,
  need,
  ledIn = false,
}: {
  props: VoteRoundPanelProps;
  round: RoundInput;
  need: number;
  ledIn?: boolean;
}) {
  if (isPairPanel(props)) {
    return (
      <FacilitatorPair
        tool={props.tool}
        sheet={round as PairSheet}
        minN={need}
        onSave={props.onSave}
        renderResults={props.renderResults}
      />
    );
  }
  if (isAllocationPanel(props)) {
    return (
      <FacilitatorAllocation
        tool={props.tool}
        sheet={round as AllocationSheet}
        minN={need}
        onSave={props.onSave}
        renderResults={props.renderResults}
      />
    );
  }
  if (isScalePanel(props)) {
    return (
      <FacilitatorTally
        tool={props.tool}
        questionnaire={round as Questionnaire}
        minN={need}
        paperOnly={props.paperOnly}
        draftKey={props.tallyDraftKey}
        ledIn={ledIn}
        onSave={props.onSave}
        renderResults={props.renderResults}
      />
    );
  }
  // Choice, rank and number rounds have no count entry.
  return null;
}

/** One kind's save and preview, as the tool gave them. */
interface KindHandlers {
  save: SaveRound<RoundResult>;
  render?: (r: RoundResult) => ReactNode;
}

export function VoteRoundPanel(props: VoteRoundPanelProps) {
  const { tool, toolName, minN, crypto, blockedReason } = props;
  const availability = useVoteRoomsAvailable(crypto);
  const [consentOpen, setConsentOpen] = useState(false);
  const [live, setLive] = useState<HostVoteSession | null>(null);
  // Mount only after first use. Collapsing must not discard paper ballots.
  const [tally, setTally] = useState<boolean | null>(null);
  const runRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const need = effectiveMinN(minN, tool);
  const round = roundOf(props);
  const { onSave, renderResults } = props;
  const kind = panelKind(props);
  const counted = hasCountEntry(kind);
  // A live room keeps the last round it had, with the kind it was given
  // for, if the tool's goes away mid-round: a sheet never goes out under
  // another kind.
  const lastRound = useRef<{ kind: VoteRoundKind | null; round: RoundInput } | null>(null);
  if (round) lastRound.current = { kind, round };

  // The live room hands back any kind of result. Each kind's save and
  // preview are kept as the tool last gave them for that kind, so a round
  // is saved with its own kind's even after the tool moved on to another;
  // they are typed for that kind, which is what makes the casts sound.
  const byKind = useRef(new Map<VoteRoundKind, KindHandlers>());
  if (kind) {
    byKind.current.set(kind, {
      save: onSave as SaveRound<RoundResult>,
      render: renderResults as ((r: RoundResult) => ReactNode) | undefined,
    });
  }
  const saveAny = useCallback<SaveRound<RoundResult>>((r) => {
    const handlers = byKind.current.get(resultKind(r));
    // Keep a save that returns nothing (stored, and said so) apart from false.
    return handlers ? handlers.save(r) : false;
  }, []);
  const renderAny = useCallback(
    (r: RoundResult): ReactNode => byKind.current.get(resultKind(r))?.render?.(r) ?? null,
    []
  );

  // After the room closes, put focus back on "Run a live round".
  useEffect(() => {
    if (live || !refocus.current) return;
    refocus.current = false;
    runRef.current?.focus();
  }, [live]);

  // Tell the tool when its room opens, with the minN the room took when it
  // mounted (this render's), again whenever its results turn unsaved or
  // saved, and null when it closes or the panel goes.
  const [unsaved, setUnsaved] = useState(false);
  const hosting = live && lastRound.current ? live.code : null;
  const needRef = useRef(need);
  needRef.current = need;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const onLiveChangeRef = useRef(props.onLiveChange);
  onLiveChangeRef.current = props.onLiveChange;
  const reported = useRef<Required<LiveVoteRoom> | null>(null);
  useEffect(() => {
    if (hosting === null) return;
    const room = { minN: needRef.current, unsaved: unsavedRef.current };
    reported.current = room;
    onLiveChangeRef.current?.({ ...room });
    return () => {
      reported.current = null;
      onLiveChangeRef.current?.(null);
    };
  }, [hosting]);
  useEffect(() => {
    const room = reported.current;
    if (!room || room.unsaved === unsaved) return;
    room.unsaved = unsaved;
    onLiveChangeRef.current?.({ ...room });
  }, [unsaved]);

  // Tell the tool when the hosted room has ended, and when that's over.
  const [ended, setEnded] = useState(false);
  const onEndedRef = useRef(props.onRoomEndedChange);
  onEndedRef.current = props.onRoomEndedChange;
  const roomEnded = hosting !== null && ended;
  const endedReported = useRef(false);
  useEffect(() => {
    if (endedReported.current === roomEnded) return;
    endedReported.current = roomEnded;
    onEndedRef.current?.(roomEnded);
  }, [roomEnded]);
  useEffect(
    () => () => {
      if (!endedReported.current) return;
      endedReported.current = false;
      onEndedRef.current?.(false);
    },
    []
  );

  if (live && lastRound.current) {
    return (
      <HostVoteRoom
        key={live.code}
        tool={tool}
        toolName={toolName}
        session={live}
        round={lastRound.current.round}
        kind={lastRound.current.kind ?? undefined}
        minN={need}
        onSave={saveAny}
        renderResults={renderAny}
        crypto={crypto}
        endRoomRef={props.endRoomRef}
        askOnce={isScalePanel(props) ? props.askOnce : undefined}
        onUnsavedChange={setUnsaved}
        onEndedChange={setEnded}
        onClosed={() => {
          clearVisitorIdentity(live.code);
          refocus.current = true;
          setUnsaved(false);
          setEnded(false);
          setLive(null);
        }}
      />
    );
  }

  const reason = counted
    ? unavailableReason(availability.reason, props.paperOnly)
    : liveOnlyReason(availability.reason);
  const pending = availability.reason === "auth-pending";

  if (blockedReason) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
        {blockedReason}
      </p>
    );
  }

  if (!round) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
        {kind === "allocation"
          ? "Add at least two items to split between first, then run a round."
          : kind === "choice" || kind === "rank"
            ? "Add at least two options first, then run a round."
            : "Add something to ask first, then run a round."}
      </p>
    );
  }

  // A sheet the counting itself can't use: no live round and no count entry.
  const countProblem = isAllocationPanel(props)
    ? allocationCountProblem(round as AllocationSheet)
    : null;
  if (countProblem) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
        This round can&apos;t run, live or on paper: {countProblem}
      </p>
    );
  }

  // Checked before any consent: a round that can't start is never offered.
  const problem = roundProblem(props, round);
  // A scale panel's other one-screen way (an assessment's pass-the-device).
  const also = isScalePanel(props) ? (props.alsoOneScreen ?? null) : null;

  if ((!availability.available && !pending) || problem) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-sub">
          {problem
            ? !counted
              ? `This round can't be shared live: ${problem}`
              : kind === "scale"
                ? props.paperOnly
                  ? `These questions can't be shared live: ${problem} Collect paper slips, count them and enter the totals here.`
                  : `These questions can't be shared live: ${problem} Count hands or collect paper answers and enter the totals here.`
                : `This round can't be shared live: ${problem} Collect paper answers and enter them here.`
            : reason}
        </p>
        {also && (
          <div className="space-y-2">
            <div className="text-sm text-sub">{also.description}</div>
            <div className="flex flex-wrap items-center gap-2">{also.action}</div>
          </div>
        )}
        <CountEntry props={props} round={round} need={need} ledIn />
      </div>
    );
  }

  const spreadNeed = Math.max(need, VOTE_LIMITS.minNSpread);
  const dots = props.kind === "choice" && props.sheet?.mode === "dots";
  const spreadText = kindSpreadNote(kind, spreadNeed, dots);
  const ownDevice: RunModeOption = {
    description: (
      <>
        People answer on their own phones, anonymously. You see how many have answered, and the
        totals once {need} have.
        {spreadText && ` ${spreadText}`}
      </>
    ),
    action: (
      <Button
        ref={runRef}
        type="button"
        variant="toolkit"
        className="gap-1.5"
        disabled={pending}
        onClick={() => setConsentOpen(true)}
      >
        <Radio className="h-4 w-4" aria-hidden="true" />
        Run a live round
      </Button>
    ),
  };
  const countDescription =
    kind === "scale"
      ? props.paperOnly
        ? "Collect paper slips, so nobody's answer is seen, count them, then enter the totals here."
        : "Count hands or collect paper answers, then enter the totals here."
      : "Collect paper answers, then enter them here.";
  const countAction = (
    <Button
      type="button"
      variant="outline"
      className="gap-1.5"
      aria-expanded={!!tally}
      onClick={() => setTally((t) => !t)}
    >
      <Calculator className="h-4 w-4" aria-hidden="true" />
      {tally ? "Hide count entry" : "Enter counts"}
    </Button>
  );
  const oneScreen: RunModeOption | null = counted
    ? also
      ? {
          description: (
            <div className="space-y-1">
              <p>{countDescription}</p>
              <div>{also.description}</div>
            </div>
          ),
          action: (
            <>
              {countAction}
              {also.action}
            </>
          ),
        }
      : { description: countDescription, action: countAction }
    : (props.oneScreen ?? null);

  return (
    <div className="space-y-3">
      {oneScreen ? (
        <RunModeChoice oneScreen={oneScreen} ownDevice={ownDevice} />
      ) : (
        <div className="space-y-2 rounded-lg border border-border bg-surface-deep p-3">
          <div className="text-sm text-sub">{ownDevice.description}</div>
          <LiveRoomLimits />
          <div className="flex flex-wrap items-center gap-2 pt-1">{ownDevice.action}</div>
        </div>
      )}
      {pending && (
        <p role="status" className="text-xs text-sub">
          Checking whether live rounds work here…
        </p>
      )}
      {tally !== null && (
        <div hidden={!tally}>
          <CountEntry props={props} round={round} need={need} />
        </div>
      )}
      <VisitorRoomConsent
        open={consentOpen}
        onOpenChange={setConsentOpen}
        mode="start"
        variant="vote"
        toolName={toolName}
        onConfirm={(name) => {
          const code = newVisitorRoomCode();
          const identity = saveVisitorIdentity(code, name);
          if (!identity) {
            toast.error("Couldn't start the round. Try again.");
            return;
          }
          setConsentOpen(false);
          setTally(null);
          setLive({ code, identity, startedAt: Date.now() });
          signalGamification("invite-created", { toolId: tool });
        }}
      />
    </div>
  );
}
